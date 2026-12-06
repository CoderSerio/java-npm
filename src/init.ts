import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { lstat, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { runMaven, wrapperPath } from './maven.js';
import { atomicWrite, findProject, within } from './project.js';

const parser = new XMLParser({ parseTagValue: false, ignoreAttributes: true });
const records = (value: unknown) => [value].flat().filter(isRecord);
const field = (value: unknown, key: string) => isRecord(value) ? value[key] : undefined;

/** Whether the POM's own dependencies (not dependencyManagement, plugins or profiles) include the coordinate. */
export function declaresDependency(xml: string, groupId: string, artifactId: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) return false;
  return modelDeclaresDependency(field(parser.parse(xml), 'project'), groupId, artifactId);
}

export function modelDeclaresDependency(project: unknown, groupId: string, artifactId: string) {
  const dependencies = field(field(project, 'dependencies'), 'dependency');
  // spring-boot:run leaves test-scoped dependencies off the classpath.
  return records(dependencies).some(dependency => dependency.groupId === groupId && dependency.artifactId === artifactId && dependency.scope !== 'test');
}

const plugins = (project: Record<string, unknown>) => records(field(field(project.build, 'plugins'), 'plugin'));

function parsePom(xml: string, name: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error(`${name} is not valid XML.`);
  const project = field(parser.parse(xml), 'project');
  if (!isRecord(project)) throw new Error(`${name} has no <project> element.`);
  return project;
}

export interface MavenModule {
  /** Directory relative to the build root, with / separators, as Maven's -pl accepts it. */
  path: string;
  /** Builds a Spring Boot application (declares spring-boot-maven-plugin). */
  boot: boolean;
  /** Absolute path of its POM. */
  file: string;
  xml: string;
  project: Record<string, unknown>;
  /** Properties inherited from the aggregating POMs, overridden by its own. */
  properties: Record<string, unknown>;
}

/** The modules of the Maven build rooted at root, depth-first; empty for a single-module project. */
export async function readModules(root: string, project?: Record<string, unknown>): Promise<MavenModule[]> {
  project ??= parsePom(await readFile(path.join(root, 'pom.xml'), 'utf8'), 'pom.xml');
  const real = await realpath(root);
  const found: MavenModule[] = [];
  const visit = async (directory: string, parent: Record<string, unknown>, properties: Record<string, unknown>, depth: number) => {
    for (const name of [field(parent.modules, 'module')].flat()) {
      if (typeof name !== 'string' || !name.trim()) continue;
      const file = path.resolve(directory, name.trim().endsWith('.xml') ? name.trim() : path.join(name.trim(), 'pom.xml'));
      const relative = path.relative(root, path.dirname(file)).split(path.sep).join('/');
      const outside = new Error(`Module ${name.trim()} is outside the project directory or reached through a symlink, which jpm does not support.`);
      if (!relative || !within(root, path.dirname(file))) throw outside;
      if (found.some(module => module.path === relative)) continue;
      if (depth > 8) throw new Error(`Modules are nested too deeply at ${relative}.`);
      let xml;
      try {
        // A symlinked module directory could lead jpm init to replace a POM elsewhere, or one POM twice.
        if (await realpath(path.dirname(file)) !== path.join(real, relative)) throw outside;
        xml = await readFile(file, 'utf8');
      } catch (error) {
        if (errorCode(error) === 'ENOENT') throw new Error(`Module ${relative} has no ${path.basename(file)}.`);
        throw error;
      }
      const module = parsePom(xml, `${relative}/${path.basename(file)}`);
      // Listing a module does not make it a child: only a module whose parent is this POM inherits its properties.
      const coordinates = (model: Record<string, unknown>) => [model.groupId ?? field(model.parent, 'groupId'), model.artifactId, model.version ?? field(model.parent, 'version')];
      const child = isDeepStrictEqual(isRecord(module.parent) ? [module.parent.groupId, module.parent.artifactId, module.parent.version] : [], coordinates(parent));
      const merged = { ...(child ? properties : {}), ...(isRecord(module.properties) ? module.properties : {}) };
      found.push({ path: relative, file, boot: plugins(module).some(plugin => plugin.artifactId === 'spring-boot-maven-plugin'), xml, project: module, properties: merged });
      await visit(path.dirname(file), module, merged, depth + 1);
    }
  };
  await visit(root, project, isRecord(project.properties) ? project.properties : {}, 0);
  return found;
}

// Maven resolves plugin inheritance and active profiles. Query once for the whole reactor.
export async function applicationModels(root: string, modules: MavenModule[], env: NodeJS.ProcessEnv, args: string[]) {
  const directory = await mkdtemp(path.join(root, '.jpm-effective-'));
  const output = path.join(directory, 'model.xml');
  try {
    const code = await runMaven(root, [...args, '-q', 'help:effective-pom', `-Doutput=${path.relative(root, output)}`], { env });
    if (code !== 0) throw new Error('Maven could not determine the application modules. Check the Maven output above.');
    const xml = await readFile(output, 'utf8');
    if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('Maven returned an invalid effective POM.');
    const document = parser.parse(xml);
    const models = records(field(document, 'project') ?? field(field(document, 'projects'), 'project'));
    const applications = new Map<MavenModule, Record<string, unknown>>();
    for (const module of modules) {
      const group = module.project.groupId ?? field(module.project.parent, 'groupId');
      const matches = models.filter(model => model.artifactId === module.project.artifactId);
      const model = matches.length === 1 ? matches[0] : matches.find(model => model.groupId === group);
      if (!model) throw new Error(`Cannot identify ${module.path} in Maven’s effective POM. Check the selected Maven profiles and modules.`);
      if (model.packaging !== 'pom' && plugins(model).some(plugin =>
        plugin.groupId === 'org.springframework.boot' && plugin.artifactId === 'spring-boot-maven-plugin')) {
        applications.set(module, model);
      }
    }
    return applications;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

// Use the highest declared compiler requirement as the build JDK. Maven owns the actual targets.
function compilerTargets(project: Record<string, unknown>, properties: Record<string, unknown>, label: string) {
  const buildPlugins = records(field(field(project.build, 'plugins'), 'plugin'));
  const managedPlugins = records(field(field(field(project.build, 'pluginManagement'), 'plugins'), 'plugin'));
  const targets: Array<[string, unknown]> = ['java.version', 'maven.compiler.release', 'maven.compiler.target',
    'maven.compiler.testRelease', 'maven.compiler.testTarget'].map(key => [key, properties[key]]);
  for (const plugin of [...buildPlugins, ...managedPlugins]) {
    if (plugin.artifactId !== 'maven-compiler-plugin' || (plugin.groupId && plugin.groupId !== 'org.apache.maven.plugins')) continue;
    const executions = records(field(plugin.executions, 'execution'));
    for (const entry of [plugin, ...executions]) {
      for (const key of ['release', 'target', 'testRelease', 'testTarget']) {
        targets.push([`maven-compiler-plugin ` + (entry.id ? `${entry.id} ` : '') + key, field(entry.configuration, key)]);
      }
    }
  }
  return targets.flatMap(([key, value]) => {
    if (value === undefined) return [];
    let resolved = String(value).trim();
    for (let depth = 0; depth < 10 && resolved.includes('${'); depth++) {
      resolved = resolved.replace(/\$\{([^}]+)\}/g, (expression, name: string) =>
        typeof properties[name] === 'string' ? properties[name] : expression);
    }
    return [{ setting: `${label} ${key}=${value}`, test: /test(?:Release|Target)$/.test(key), major: /^(?:1\.)?\d{1,2}$/.test(resolved) ? Number(resolved.replace(/^1\./, '')) : undefined }];
  });
}

function buildJdk(targets: ReturnType<typeof compilerTargets>, explicit?: string) {
  if (explicit !== undefined && !isJavaMajor(explicit)) throw new Error('Use a Java major version from 17 to 99, for example jpm init --java 21.');
  const unknown = targets.find(target => target.major === undefined);
  if (unknown && !explicit) throw new Error(`Cannot resolve ${unknown.setting}. Specify the JDK used by this build with jpm init --java <major>.`);
  const highest = Math.max(0, ...targets.map(target => target.major ?? 0));
  // The highest target selects the JDK, but every main compilation target must still be supported.
  const lowest = Math.min(...targets.filter(target => !target.test && target.major !== undefined).map(target => target.major as number));
  if (lowest < 17) throw new Error(`pom.xml targets Java ${lowest}; jpm supports Java 17 or newer.`);
  if (explicit && Number(explicit) < highest) throw new Error(`The build declares Java ${highest}, so --java ${explicit} is too old. Select JDK ${highest} or newer.`);
  if (!highest && !explicit) throw new Error('Could not read the Java version from pom.xml. Pass the build JDK explicitly, for example jpm init --java 21.');
  return explicit ?? String(highest);
}

/** Adopt the Spring Boot Maven project in cwd by adding a java configuration to package.json. */
export async function initProject(cwd: string, options: { java?: string } = {}) {
  // In a module of an adopted build, commands already use the build root's package.json.
  if (!await lstat(path.join(cwd, '.git')).then(() => true, () => false)) {
    const outer = await findProject(path.dirname(await realpath(cwd))).catch(() => undefined);
    if (outer) throw new Error(`This directory is inside the jpm project at ${outer.root}; run jpm commands here, or jpm init there.`);
  }
  const packageFile = path.join(cwd, 'package.json');
  let existing: Record<string, unknown> | undefined;
  let indent: string | number = 2;
  try {
    if ((await lstat(packageFile)).isSymbolicLink()) throw new Error('Refusing to change a symlinked package.json.');
    const text = await readFile(packageFile, 'utf8');
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch (error) { throw new Error(`Invalid package.json: ${errorMessage(error)}`); }
    if (!isRecord(parsed)) throw new Error('package.json must contain a JSON object.');
    if (parsed.java !== undefined) throw new Error('This is already a jpm project: package.json has a java configuration.');
    existing = parsed;
    indent = /^\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? 2;
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
  }

  const pomFile = path.join(cwd, 'pom.xml');
  let xml;
  try { xml = await readFile(pomFile, 'utf8'); }
  catch (error) {
    if (errorCode(error) === 'ENOENT') throw new Error('No pom.xml here. jpm init adopts an existing Maven project; to start a new one, run jpm create <name>.');
    throw error;
  }
  const project = parsePom(xml, 'pom.xml');
  if (records(field(project.profiles, 'profile')).some(profile => profile.modules !== undefined)) throw new Error('pom.xml declares modules in a profile. jpm init supports modules listed directly under <modules>.');
  const modules = await readModules(cwd, project);
  if (field(project.parent, 'artifactId') !== 'spring-boot-starter-parent' && !plugins(project).some(plugin => plugin.artifactId === 'spring-boot-maven-plugin') && !modules.some(module => module.boot)) {
    throw new Error(`jpm init supports Spring Boot projects built with Maven, but ${modules.length ? 'neither pom.xml nor its modules use' : 'pom.xml has neither'} the Spring Boot parent ${modules.length ? 'or' : 'nor'} spring-boot-maven-plugin.`);
  }
  try { await wrapperPath(cwd); }
  catch {
    throw new Error(`jpm runs Maven through the Maven Wrapper, but ./${process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw'} is missing or not executable. Add it with mvn wrapper:wrapper, then run jpm init again.`);
  }

  const targets = compilerTargets(project, isRecord(project.properties) ? project.properties : {}, 'pom.xml');
  for (const module of modules) targets.push(...compilerTargets(module.project, module.properties, module.file));
  const version = buildJdk(targets, options.java);
  const manifest = { ...(existing ?? { name: path.basename(path.resolve(cwd)), private: true, scripts: { dev: 'jpm dev', build: 'jpm build', test: 'jpm test' } }), java: { version, pom: 'manual' as const } };
  await atomicWrite(packageFile, `${JSON.stringify(manifest, null, indent)}\n`);
  return { version, modules: modules.map(module => module.path) };
}
