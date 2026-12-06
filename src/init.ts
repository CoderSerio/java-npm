import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { wrapperPath } from './maven.js';
import { atomicWrite } from './project.js';

const parser = new XMLParser({ parseTagValue: false, ignoreAttributes: true });
const records = (value: unknown) => [value].flat().filter(isRecord);
const field = (value: unknown, key: string) => isRecord(value) ? value[key] : undefined;

/** Whether the POM's own dependencies (not dependencyManagement, plugins or profiles) include the coordinate. */
export function declaresDependency(xml: string, groupId: string, artifactId: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) return false;
  const dependencies = field(field(field(parser.parse(xml), 'project'), 'dependencies'), 'dependency');
  // spring-boot:run leaves test-scoped dependencies off the classpath.
  return records(dependencies).some(dependency => dependency.groupId === groupId && dependency.artifactId === artifactId && dependency.scope !== 'test');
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
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('pom.xml is not valid XML.');
  const project = field(parser.parse(xml), 'project');
  if (!isRecord(project)) throw new Error('pom.xml has no <project> element.');
  if (project.modules !== undefined || records(field(project.profiles, 'profile')).some(profile => profile.modules !== undefined)) throw new Error('Multi-module Maven projects are not supported yet. Run jpm init in a single-module Spring Boot project.');
  const plugins = records(field(field(project.build, 'plugins'), 'plugin'));
  if (field(project.parent, 'artifactId') !== 'spring-boot-starter-parent' && !plugins.some(plugin => plugin.artifactId === 'spring-boot-maven-plugin')) {
    throw new Error('jpm init supports Spring Boot projects built with Maven, but pom.xml has neither the Spring Boot parent nor spring-boot-maven-plugin.');
  }
  try { await wrapperPath(cwd); }
  catch {
    throw new Error(`jpm runs Maven through the Maven Wrapper, but ./${process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw'} is missing or not executable. Add it with mvn wrapper:wrapper, then run jpm init again.`);
  }

  const targets = compilerTargets(project, isRecord(project.properties) ? project.properties : {}, 'pom.xml');
  const version = buildJdk(targets, options.java);
  const manifest = { ...(existing ?? { name: path.basename(path.resolve(cwd)), private: true, scripts: { dev: 'jpm dev', build: 'jpm build', test: 'jpm test' } }), java: { version, pom: 'manual' as const } };
  await atomicWrite(packageFile, `${JSON.stringify(manifest, null, indent)}\n`);
  return { version };
}
