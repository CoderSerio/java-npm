import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { wrapperPath } from './maven.js';
import { atomicWrite, findProject } from './project.js';
import { parsePom, plugins, readModules, type MavenModule } from './pom.js';
import { effectiveModels, modelOf } from './repository.js';
import { mirrorConfiguration, readBuild } from './build.js';

const records = (value: unknown) => [value].flat().filter(isRecord);
const field = (value: unknown, key: string) => isRecord(value) ? value[key] : undefined;

// Maven resolves plugin inheritance and active profiles. Query once for the whole reactor.
export async function applicationModels(root: string, modules: MavenModule[], env: NodeJS.ProcessEnv, args: string[]) {
  const models = await effectiveModels(root, env, args);
  if (!models) throw new Error('Maven could not determine the application modules. Check the Maven output above.');
  const applications = new Map<MavenModule, Record<string, unknown>>();
  for (const module of modules) {
    const model = modelOf(models, module.project);
    if (!model) throw new Error(`Cannot identify ${module.path} in Maven’s effective POM. Check the selected Maven profiles and modules.`);
    if (model.packaging !== 'pom' && plugins(model).some(plugin =>
      plugin.groupId === 'org.springframework.boot' && plugin.artifactId === 'spring-boot-maven-plugin')) {
      applications.set(module, model);
    }
  }
  return applications;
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

/** Adopt the Spring Boot Maven project in cwd: package.json records the build JDK and mirrors the dependencies in pom.xml. */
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
  // package.json gets the build JDK and a copy of the dependencies; pom.xml stays as it is.
  const java = mirrorConfiguration(await readBuild(cwd), version);
  const manifest = { ...(existing ?? { name: path.basename(path.resolve(cwd)), private: true, scripts: { dev: 'jpm dev', build: 'jpm build', test: 'jpm test' } }), java };
  await atomicWrite(packageFile, `${JSON.stringify(manifest, null, indent)}\n`);
  return { version, modules: modules.map(module => module.path) };
}
