import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { access, lstat, open, readFile, realpath, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { wrapperPath } from './maven.js';
import { atomicWrite, findProject, renderPom, validateManifest, type AnyManifest, type JavaDependency, type ProjectManifest } from './project.js';

export interface InitResult {
  mode: 'managed' | 'manual';
  manifest: AnyManifest;
  /** Why the POM stays hand-maintained. */
  reason?: string;
  /** Copy of a POM whose comments the generated POM does not keep. */
  backup?: string;
  /** Module directories of a multi-module build. */
  modules?: string[];
}

const parser = new XMLParser({ parseTagValue: false, ignoreAttributes: true });
const records = (value: unknown) => [value].flat().filter(isRecord);
const field = (value: unknown, key: string) => isRecord(value) ? value[key] : undefined;

// Compare Maven models without formatting or empty placeholders such as Initializr's <url/>.
// List order is kept because dependency order is classpath order. An empty <relativePath/>
// differs from an omitted one, so it is kept too.
function normalize(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) {
    const items = value.map(item => normalize(item, key)).filter(item => item !== undefined);
    return items.length < 2 ? items[0] : items;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).map(([name, item]) => [name, normalize(item, name)] as const).filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))) : undefined;
  }
  const text = String(value ?? '').trim();
  return text === '' && key !== 'relativePath' ? undefined : text;
}

/** Whether the POM's own dependencies (not dependencyManagement, plugins or profiles) include the coordinate. */
export function declaresDependency(xml: string, groupId: string, artifactId: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) return false;
  const dependencies = field(field(field(parser.parse(xml), 'project'), 'dependencies'), 'dependency');
  return records(dependencies).some(dependency => dependency.groupId === groupId && dependency.artifactId === artifactId);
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
  xml: string;
  project: Record<string, unknown>;
  /** Properties inherited from the aggregating POMs, overridden by its own. */
  properties: Record<string, unknown>;
}

/** The modules of the Maven build rooted at root, depth-first; empty for a single-module project. */
export async function readModules(root: string, project?: Record<string, unknown>): Promise<MavenModule[]> {
  project ??= parsePom(await readFile(path.join(root, 'pom.xml'), 'utf8'), 'pom.xml');
  const found: MavenModule[] = [];
  const visit = async (directory: string, parent: Record<string, unknown>, properties: Record<string, unknown>, depth: number) => {
    for (const name of [field(parent.modules, 'module')].flat()) {
      if (typeof name !== 'string' || !name.trim()) continue;
      const file = path.resolve(directory, name.trim().endsWith('.xml') ? name.trim() : path.join(name.trim(), 'pom.xml'));
      const relative = path.relative(root, path.dirname(file)).split(path.sep).join('/');
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Module ${name.trim()} is outside the project directory, which jpm does not support.`);
      if (found.some(module => module.path === relative)) continue;
      if (depth > 8) throw new Error(`Modules are nested too deeply at ${relative}.`);
      let xml;
      try { xml = await readFile(file, 'utf8'); }
      catch (error) {
        if (errorCode(error) === 'ENOENT') throw new Error(`Module ${relative} has no ${path.basename(file)}.`);
        throw error;
      }
      const module = parsePom(xml, `${relative}/${path.basename(file)}`);
      const merged = { ...properties, ...(isRecord(module.properties) ? module.properties : {}) };
      found.push({ path: relative, boot: plugins(module).some(plugin => plugin.artifactId === 'spring-boot-maven-plugin'), xml, project: module, properties: merged });
      await visit(path.dirname(file), module, merged, depth + 1);
    }
  };
  await visit(root, project, isRecord(project.properties) ? project.properties : {}, 0);
  return found;
}

/** The Java targets a POM sets, with ${...} resolved from its properties; label prefixes each setting. */
function javaTargets(project: Record<string, unknown>, properties: Record<string, unknown>, label: string) {
  const compilers = [...plugins(project), ...records(field(field(field(project.build, 'pluginManagement'), 'plugins'), 'plugin'))]
    .filter(plugin => plugin.artifactId === 'maven-compiler-plugin').map(plugin => plugin.configuration);
  const targets = [
    ...['maven.compiler.release', 'java.version', 'maven.compiler.target'].map(key => [key, field(properties, key)] as const),
    ...compilers.flatMap(configuration => ['release', 'target'].map(key => [`maven-compiler-plugin ${key}`, field(configuration, key)] as const)),
  ].filter((entry): entry is readonly [string, string] => typeof entry[1] === 'string').map(([key, value]) => {
    // Resolve ${...} from the POM's properties; anything else could compile for an unknown target.
    let resolved = value;
    for (let depth = 0; depth < 10 && resolved.includes('${'); depth++) {
      resolved = resolved.replace(/\$\{([^}]+)\}/g, (expression, name: string) => {
        const property = field(properties, name);
        return typeof property === 'string' ? property : expression;
      });
    }
    if (resolved.includes('${')) throw new Error(`${label} sets ${key} to ${value}, which jpm cannot resolve from the POM's properties. Set it to a literal Java version or a property defined in pom.xml, then run jpm init again.`);
    return [key, resolved.trim()] as const;
  });
  // package.json must name the target Maven compiles for, so conflicting or overridden targets are refused.
  const declared = new Set(targets.map(([, value]) => value));
  if (declared.size > 1) throw new Error(`${label} sets different Java targets (${targets.map(([key, value]) => `${key} ${value}`).join(', ')}). Make them agree, then run jpm init again.`);
  return [...declared];
}

const major = (version: string) => Number(version.replace(/^1\./, ''));

/** The manifest that regenerates the same Maven model, or why there is none. */
function adopt(project: Record<string, unknown>, version: string, existing?: Record<string, unknown>): ProjectManifest | string {
  if (field(project.parent, 'artifactId') !== 'spring-boot-starter-parent') return 'it does not use spring-boot-starter-parent as its parent';
  const dependencies: Record<string, JavaDependency> = {};
  for (const dependency of records(field(project.dependencies, 'dependency'))) {
    const value: Record<string, unknown> = {};
    for (const key of ['version', 'scope']) if (dependency[key] !== undefined) value[key] = dependency[key];
    if (dependency.optional !== undefined) value.optional = dependency.optional === 'true' ? true : dependency.optional === 'false' ? false : dependency.optional;
    dependencies[`${dependency.groupId}:${dependency.artifactId}`] = value as JavaDependency;
  }
  const base = existing ?? {
    name: project.artifactId, version: project.version, description: project.description, private: true,
    scripts: { dev: 'jpm dev', build: 'jpm build', test: 'jpm test' },
  };
  const manifest = { ...base, java: {
    version, springBoot: field(project.parent, 'version'), groupId: project.groupId, artifactId: project.artifactId, dependencies,
  } } as ProjectManifest;
  let rendered;
  try {
    validateManifest(manifest);
    rendered = normalize(field(parser.parse(renderPom(manifest)), 'project'));
  } catch (error) {
    return `package.json cannot describe it: ${errorMessage(error)}`;
  }
  const original = normalize(project);
  if (isDeepStrictEqual(original, rendered)) return manifest;
  const keys = [...new Set([original, rendered].flatMap(model => isRecord(model) ? Object.keys(model) : []))];
  const differences = keys.filter(key => !isDeepStrictEqual(field(original, key), field(rendered, key)));
  const identity = existing ? differences.filter(key => ['name', 'version', 'description'].includes(key)) : [];
  const settings = differences.filter(key => !identity.includes(key)).map(key => `<${key}>`);
  return [
    ...(settings.length ? [`package.json cannot describe its ${settings.join(', ')}`] : []),
    ...(identity.length ? [`the ${identity.join(', ')} in pom.xml differ from package.json`] : []),
  ].join(' and ');
}

/** Adopt the Spring Boot Maven project in cwd by adding a java configuration to package.json. */
export async function initProject(cwd: string, options: { java?: string } = {}): Promise<InitResult> {
  // In a module of an adopted build, commands already use the build root's package.json.
  if (!await lstat(path.join(cwd, '.git')).then(() => true, () => false)) {
    const outer = await findProject(path.dirname(await realpath(cwd))).catch(() => undefined);
    if (outer) throw new Error(`This directory is inside the jpm project at ${outer.root}; run jpm commands here, or jpm init there.`);
  }
  const packageFile = path.join(cwd, 'package.json');
  let existing: Record<string, unknown> | undefined;
  let originalText: string | undefined;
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
    originalText = text;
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

  // A multi-module build needs a JDK for its highest target.
  const declared = [
    ...javaTargets(project, isRecord(project.properties) ? project.properties : {}, 'pom.xml'),
    ...modules.flatMap(module => javaTargets(module.project, module.properties, `${module.path}/pom.xml`)),
  ].toSorted((a, b) => major(b) - major(a));
  const [pomVersion] = declared;
  if (options.java !== undefined && pomVersion !== undefined && options.java !== pomVersion) throw new Error(`pom.xml targets Java ${pomVersion}, so --java ${options.java} would not change what Maven compiles for. Change the target in pom.xml, or omit --java.`);
  const version = options.java ?? pomVersion;
  if (!isJavaMajor(version)) {
    if (options.java !== undefined) throw new Error('Use a Java major version from 17 to 99, for example jpm init --java 21.');
    if (pomVersion !== undefined && /^[\d.]+$/.test(pomVersion)) throw new Error(`pom.xml targets Java ${pomVersion}; jpm supports Java 17 or newer.`);
    throw new Error('Could not read the Java version from pom.xml. Pass it explicitly, for example jpm init --java 21.');
  }

  // jpm can only take over a POM it is able to replace.
  const writable = !(await lstat(pomFile)).isSymbolicLink() && await access(pomFile, constants.W_OK).then(() => true, () => false);
  const adopted = modules.length ? `it builds ${modules.length} modules (${modules.map(module => module.path).join(', ')}) and jpm generates single-module POMs only`
    : writable ? adopt(project, String(version), existing) : 'pom.xml is a symlink or not writable';
  if (typeof adopted !== 'string') {
    // The generated POM has the same Maven model; only comments would be lost, so keep a copy when there are some.
    let backup: string | undefined;
    if (xml.replaceAll('<!-- lookup parent from repository -->', '').includes('<!--')) {
      const backupFile = path.join(cwd, 'pom.xml.bak');
      const handle = await open(backupFile, 'wx').catch(error => {
        if (errorCode(error) === 'EEXIST') throw new Error('pom.xml.bak already exists. Move it aside, then run jpm init again.');
        throw error;
      });
      // The exclusive open succeeded, so a partial copy is this attempt's to remove.
      try {
        await handle.writeFile(xml);
        await handle.close();
      } catch (error) {
        await handle.close().catch(() => {});
        if (await rm(backupFile, { force: true }).then(() => false, () => true)) throw new Error(`${errorMessage(error)} Delete pom.xml.bak before running jpm init again.`);
        throw error;
      }
      backup = 'pom.xml.bak';
    }
    let savedManifest = false;
    try {
      await atomicWrite(packageFile, `${JSON.stringify(adopted, null, indent)}\n`);
      savedManifest = true;
      await atomicWrite(pomFile, renderPom(adopted));
    } catch (error) {
      // Undo every step so jpm init can be retried, and say what could not be undone.
      const leftovers = [];
      if (savedManifest) {
        try {
          if (originalText === undefined) await rm(packageFile, { force: true });
          else await atomicWrite(packageFile, originalText);
        } catch { leftovers.push('remove the java configuration from package.json'); }
      }
      if (backup) await rm(path.join(cwd, backup), { force: true }).catch(() => leftovers.push(`delete ${backup}`));
      if (leftovers.length) throw new Error(`${errorMessage(error)} Before running jpm init again, ${leftovers.join(' and ')}.`);
      throw error;
    }
    return { mode: 'managed', manifest: adopted, backup };
  }
  const manifest = { ...(existing ?? { name: path.basename(path.resolve(cwd)), private: true, scripts: { dev: 'jpm dev', build: 'jpm build', test: 'jpm test' } }), java: { version: String(version), pom: 'manual' as const } };
  await atomicWrite(packageFile, `${JSON.stringify(manifest, null, indent)}\n`);
  return { mode: 'manual', manifest, reason: adopted, ...(modules.length ? { modules: modules.map(module => module.path) } : {}) };
}
