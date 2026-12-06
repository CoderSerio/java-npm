import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, unlink, lstat, chmod, mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export interface JavaDependency {
  version?: string;
  scope?: 'compile' | 'runtime' | 'provided' | 'test';
  optional?: boolean;
}
export interface JavaModule {
  /** Defaults to the last segment of the module directory. */
  artifactId?: string;
  /** Builds a Spring Boot application (adds spring-boot-maven-plugin). */
  application?: boolean;
  dependencies: Record<string, string | JavaDependency>;
}
export interface JavaConfiguration {
  version: string | number;
  springBoot: string;
  groupId: string;
  artifactId: string;
  packageName?: string;
  /** With modules, dependencies every module inherits from the root POM. */
  dependencies: Record<string, string | JavaDependency>;
  /** Module directories, relative to the project, for a multi-module build. */
  modules?: Record<string, JavaModule>;
  /** Versions shared by all modules, as the root POM's dependencyManagement. */
  versions?: Record<string, string>;
}
export interface ProjectManifest {
  name?: string;
  description?: string;
  version?: string;
  java: JavaConfiguration;
  [key: string]: unknown;
}
/** An adopted Maven project whose pom.xml the user keeps editing; jpm only runs it. */
export interface ManualManifest {
  java: { version: string | number; pom: 'manual' };
  [key: string]: unknown;
}
export type AnyManifest = ProjectManifest | ManualManifest;
export const isManual = (manifest: AnyManifest): manifest is ManualManifest => 'pom' in manifest.java;


const coordinatePattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const versionPattern = /^[A-Za-z0-9][A-Za-z0-9_.+-]*$/;
export function isScope(value: unknown): value is NonNullable<JavaDependency['scope']> {
  return value === 'compile' || value === 'runtime' || value === 'provided' || value === 'test';
}
const javaFields = new Set(['version', 'springBoot', 'groupId', 'artifactId', 'packageName', 'dependencies', 'modules', 'versions']);
const artifactPattern = /^[a-z][a-z0-9-]*$/;
const modulePattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;

function validateDependencies(dependencies: unknown, where: string) {
  if (!isRecord(dependencies)) throw new Error(`${where} must be an object keyed by Maven coordinates.`);
  for (const [coordinate, raw] of Object.entries(dependencies)) {
    if (!coordinatePattern.test(coordinate)) throw new Error(`Invalid Maven coordinate: ${coordinate}.`);
    const dep = typeof raw === 'string' ? { version: raw } : raw;
    if (!isRecord(dep)) throw new Error(`Invalid dependency configuration for ${coordinate}.`);
    for (const key of Object.keys(dep)) {
      if (!['version', 'scope', 'optional'].includes(key)) throw new Error(`Unsupported dependency setting: ${coordinate}.${key}.`);
    }
    if (dep.version !== undefined && (typeof dep.version !== 'string' || !versionPattern.test(dep.version))) throw new Error(`Use an exact Maven version for ${coordinate}; npm version ranges are not supported.`);
    if (dep.scope !== undefined && !isScope(dep.scope)) throw new Error(`Unsupported Maven scope for ${coordinate}: ${dep.scope}.`);
    if (dep.optional !== undefined && typeof dep.optional !== 'boolean') throw new Error(`optional must be a boolean for ${coordinate}.`);
  }
}

/** The artifactId a module builds. */
export const moduleArtifact = (modulePath: string, module: JavaModule) => module.artifactId ?? modulePath.split('/').at(-1) as string;

export function parseDependency(value: string): { coordinate: string; dependency: JavaDependency } {
  const [coordinate, version, ...rest] = value.split('@');
  if (!coordinatePattern.test(coordinate) || rest.length || (version !== undefined && !versionPattern.test(version))) {
    throw new Error('Use Maven coordinates: group:artifact@version (omit @version for the latest release, or the version Spring Boot manages).');
  }
  return { coordinate, dependency: version ? { version } : {} };
}

export function validateManifest(manifest: unknown): AnyManifest {
  if (!isRecord(manifest)) throw new Error('package.json must contain a java configuration.');
  const java = manifest.java;
  if (!isRecord(java)) throw new Error('package.json must contain a java configuration. Run jpm create <name>, or jpm init in an existing Maven project.');
  if (java.pom !== undefined) {
    if (java.pom !== 'manual') throw new Error('java.pom must be "manual" when set.');
    for (const key of Object.keys(java)) {
      if (key !== 'version' && key !== 'pom') throw new Error(`java.${key} is not used when java.pom is "manual"; set it in pom.xml.`);
    }
    if ((typeof java.version !== 'string' && typeof java.version !== 'number') || !isJavaMajor(java.version)) throw new Error('java.version must be a Java major version of 17 or newer.');
    return manifest as ManualManifest;
  }
  for (const key of Object.keys(java)) {
    if (!javaFields.has(key)) throw new Error(`Unsupported java setting: ${key}.`);
  }
  if ((typeof java.version !== 'string' && typeof java.version !== 'number') || !isJavaMajor(java.version)) throw new Error('java.version must be a Java major version of 17 or newer.');
  if (typeof java.springBoot !== 'string' || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(java.springBoot)) throw new Error('java.springBoot must be an exact Spring Boot version.');
  if (typeof java.groupId !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(java.groupId)) throw new Error('java.groupId must use dotted Java identifiers, for example com.example.');
  if (typeof java.artifactId !== 'string' || !artifactPattern.test(java.artifactId)) throw new Error('java.artifactId must be a lowercase kebab-case name.');
  if (java.packageName !== undefined && (typeof java.packageName !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(java.packageName))) throw new Error('java.packageName must use dotted Java identifiers.');
  validateDependencies(java.dependencies, 'java.dependencies');
  if (java.modules !== undefined) {
    if (!isRecord(java.modules) || !Object.keys(java.modules).length) throw new Error('java.modules must map module directories to their configuration.');
    const artifacts = new Set([java.artifactId]);
    for (const [directory, module] of Object.entries(java.modules)) {
      if (!modulePattern.test(directory) || directory.split('/').some(segment => segment === '.' || segment === '..')) throw new Error(`Invalid module directory: ${directory}. Use a path inside the project, such as app or services/order.`);
      if (!isRecord(module)) throw new Error(`java.modules.${directory} must be an object.`);
      for (const key of Object.keys(module)) {
        if (!['artifactId', 'application', 'dependencies'].includes(key)) throw new Error(`Unsupported module setting: ${directory}.${key}.`);
      }
      const artifactId = module.artifactId ?? directory.split('/').at(-1);
      if (typeof artifactId !== 'string' || !artifactPattern.test(artifactId)) throw new Error(`The artifactId of module ${directory} must be a lowercase kebab-case name; set java.modules.${directory}.artifactId.`);
      if (artifacts.has(artifactId)) throw new Error(`Two parts of the build use the artifactId ${artifactId}.`);
      artifacts.add(artifactId);
      if (module.application !== undefined && typeof module.application !== 'boolean') throw new Error(`application must be a boolean for module ${directory}.`);
      validateDependencies(module.dependencies, `java.modules.${directory}.dependencies`);
    }
    // Every module inherits the root dependencies, so a module there would depend on itself.
    const prefix = `${java.groupId}:`;
    const internal = Object.keys(java.dependencies as Record<string, unknown>).find(coordinate => coordinate.startsWith(prefix) && artifacts.has(coordinate.slice(prefix.length)));
    if (internal) throw new Error(`java.dependencies cannot include ${internal}, a module of this build; add it to the modules that use it.`);
  }
  if (java.versions !== undefined) {
    if (java.modules === undefined) throw new Error('java.versions is used with java.modules; a single-module project keeps versions in java.dependencies.');
    if (!isRecord(java.versions)) throw new Error('java.versions must map Maven coordinates to versions.');
    for (const [coordinate, version] of Object.entries(java.versions)) {
      if (!coordinatePattern.test(coordinate)) throw new Error(`Invalid Maven coordinate: ${coordinate}.`);
      if (typeof version !== 'string' || !versionPattern.test(version)) throw new Error(`Use an exact Maven version for ${coordinate} in java.versions.`);
    }
  }
  if (manifest.version !== undefined && (typeof manifest.version !== 'string' || !versionPattern.test(manifest.version))) throw new Error('package.json version must be a valid Maven version.');
  for (const field of ['name', 'description']) {
    if (manifest[field] !== undefined && typeof manifest[field] !== 'string') throw new Error(`package.json ${field} must be a string.`);
  }
  return manifest as ProjectManifest;
}

const xml = (value: unknown) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

const generated = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generated by jpm from package.json. Do not edit. sha256:${digest(body)} -->\n${body}`;
const projectOpen = '<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">';
const bootPlugin = `  <build>
    <plugins>
      <plugin>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-maven-plugin</artifactId>
      </plugin>
    </plugins>
  </build>
`;

// Declaration order is Maven's classpath order, so the POM keeps package.json's order.
function renderDependencies(dependencies: Record<string, string | JavaDependency>, indent: string, internal = new Set<string>()) {
  return Object.entries(dependencies).map(([coordinate, raw]) => {
    const [groupId, artifactId] = coordinate.split(':');
    const dep = typeof raw === 'string' ? { version: raw } : raw;
    // Modules of the same build share its version.
    const fields = { groupId, artifactId, ...(dep.version === undefined && internal.has(coordinate) ? { version: '${project.version}' } : {}), ...dep };
    return `${indent}<dependency>\n${Object.entries(fields).map(([key, value]) => `${indent}  <${key}>${xml(value)}</${key}>`).join('\n')}\n${indent}</dependency>`;
  }).join('\n');
}

/** The root pom.xml generated from package.json. */
export function renderPom(manifest: ProjectManifest) {
  if (isManual(validateManifest(manifest))) throw new Error('pom.xml is maintained by hand in this project.');
  const java = manifest.java;
  if (java.modules) {
    const versions = Object.entries(java.versions ?? {});
    const shared = renderDependencies(java.dependencies, '    ');
    return generated(`${projectOpen}
  <modelVersion>4.0.0</modelVersion>
  <parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>${xml(java.springBoot)}</version>
    <relativePath/>
  </parent>
  <groupId>${xml(java.groupId)}</groupId>
  <artifactId>${xml(java.artifactId)}</artifactId>
  <version>${xml(manifest.version ?? '0.0.1-SNAPSHOT')}</version>
  <packaging>pom</packaging>
${manifest.name === undefined ? '' : `  <name>${xml(manifest.name)}</name>\n`}${manifest.description === undefined ? '' : `  <description>${xml(manifest.description)}</description>\n`}  <modules>
${Object.keys(java.modules).map(directory => `    <module>${xml(directory)}</module>`).join('\n')}
  </modules>
  <properties>
    <java.version>${java.version}</java.version>
  </properties>
${versions.length ? `  <dependencyManagement>
    <dependencies>
${renderDependencies(Object.fromEntries(versions.map(([coordinate, version]) => [coordinate, { version }])), '      ')}
    </dependencies>
  </dependencyManagement>
` : ''}${shared ? `  <dependencies>
${shared}
  </dependencies>
` : ''}</project>
`);
  }
  return generated(`${projectOpen}
  <modelVersion>4.0.0</modelVersion>
  <parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>${xml(java.springBoot)}</version>
    <relativePath/>
  </parent>
  <groupId>${xml(java.groupId)}</groupId>
  <artifactId>${xml(java.artifactId)}</artifactId>
  <version>${xml(manifest.version ?? '0.0.1-SNAPSHOT')}</version>
  <name>${xml(manifest.name ?? java.artifactId)}</name>
  <description>${xml(manifest.description ?? 'Created with jpm')}</description>
  <properties>
    <java.version>${java.version}</java.version>
  </properties>
  <dependencies>
${renderDependencies(java.dependencies, '    ')}
  </dependencies>
${bootPlugin}</project>
`);
}

/** The pom.xml of one module of a multi-module build. */
export function renderModulePom(manifest: ProjectManifest, directory: string) {
  const java = manifest.java;
  const module = java.modules?.[directory];
  if (!module) throw new Error(`${directory} is not a module of this project.`);
  const internal = new Set(Object.entries(java.modules ?? {}).map(([other, config]) => `${java.groupId}:${moduleArtifact(other, config)}`));
  const depth = directory.split('/').length;
  const dependencies = renderDependencies(module.dependencies, '    ', internal);
  return generated(`${projectOpen}
  <modelVersion>4.0.0</modelVersion>
  <parent>
    <groupId>${xml(java.groupId)}</groupId>
    <artifactId>${xml(java.artifactId)}</artifactId>
    <version>${xml(manifest.version ?? '0.0.1-SNAPSHOT')}</version>
${depth > 1 ? `    <relativePath>${'../'.repeat(depth)}pom.xml</relativePath>\n` : ''}  </parent>
  <artifactId>${xml(moduleArtifact(directory, module))}</artifactId>
${dependencies ? `  <dependencies>
${dependencies}
  </dependencies>
` : ''}${module.application ? bootPlugin : ''}</project>
`);
}

/** Every POM package.json generates, as [path relative to the project, contents]. */
export function renderPoms(manifest: ProjectManifest): Array<[string, string]> {
  return [['pom.xml', renderPom(manifest)], ...Object.keys(manifest.java.modules ?? {}).map(directory => [`${directory}/pom.xml`, renderModulePom(manifest, directory)] as [string, string])];
}

export async function readProject(cwd: string) {
  try {
    return validateManifest(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')));
  } catch (error) {
    if (errorCode(error) === 'ENOENT') throw new Error('No package.json here. Run this command from a jpm project directory, or adopt a Maven project with jpm init.');
    if (error instanceof SyntaxError) throw new Error(`Invalid package.json: ${errorMessage(error)}`);
    throw error;
  }
}

/** Whether target is directory or inside it (not merely a sibling named ..something). */
export function within(directory: string, target: string) {
  const relative = path.relative(directory, target);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** Refuse a module POM reached through a symlinked directory, which could lead outside the project or to another module's POM. */
async function containPom(cwd: string, name: string) {
  const root = await realpath(cwd);
  for (let directory = path.dirname(name); directory !== '.'; directory = path.dirname(directory)) {
    let resolved;
    try { resolved = await realpath(path.join(cwd, directory)); }
    catch (error) {
      if (errorCode(error) === 'ENOENT') continue;
      throw error;
    }
    if (resolved !== path.join(root, directory)) throw Object.assign(new Error(`Refusing to write ${name}: ${directory} is a symlink.`), { code: 'JPM_POM_MODIFIED' });
    return;
  }
}

/**
 * Like npm, use the nearest package.json with a java configuration, so commands also work
 * from a module or source directory. The search stops at the user's home or a repository root.
 */
export async function findProject(cwd: string) {
  const home = await realpath(homedir()).catch(() => homedir());
  const start = await realpath(cwd);
  let unconfigured: unknown;
  for (let directory = start; ; directory = path.dirname(directory)) {
    try {
      const manifest: unknown = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
      if (isRecord(manifest) && manifest.java !== undefined) return { root: directory, manifest: validateManifest(manifest) };
      if (directory === start) unconfigured = manifest;
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`Invalid package.json${directory === start ? '' : ` in ${directory}`}: ${errorMessage(error)}`);
      if (errorCode(error) !== 'ENOENT') throw error;
    }
    if (directory === home || path.dirname(directory) === directory) break;
    if (await lstat(path.join(directory, '.git')).then(() => true, () => false)) break;
  }
  if (unconfigured !== undefined) validateManifest(unconfigured);
  return undefined;
}

async function readManagedPom(cwd: string, name = 'pom.xml') {
  const file = path.join(cwd, name);
  try {
    if (name !== 'pom.xml') await containPom(cwd, name);
    if ((await lstat(file)).isSymbolicLink()) throw Object.assign(new Error(`Refusing to overwrite a symlinked ${name}.`), { code: 'JPM_POM_MODIFIED' });
    const contents = await readFile(file, 'utf8');
    const match = /^<\?xml version="1.0" encoding="UTF-8"\?>\n<!-- Generated by jpm from package.json\. Do not edit\. sha256:([a-f0-9]{64}) -->\n([\s\S]*)$/.exec(contents);
    if (!match || digest(match[2]) !== match[1]) throw Object.assign(new Error(`${name} contains unmanaged or manual changes. Back it up and remove it before regenerating from package.json.`), { code: 'JPM_POM_MODIFIED' });
    return contents;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw error;
  }
}

async function managedProject(cwd: string) {
  const manifest = await readProject(cwd);
  if (isManual(manifest)) throw new Error('pom.xml is maintained by hand in this project (java.pom is "manual").');
  return manifest;
}

/** Whether every generated POM matches package.json; file names the first one that does not. */
export async function inspectPom(cwd: string, manifest?: ProjectManifest): Promise<{ status: 'current' | 'missing' | 'stale' | 'modified'; file?: string; detail?: string }> {
  // A hand-edited POM blocks jpm sync, so report it before any missing or stale one.
  let outdated: { status: 'missing' | 'stale'; file: string } | undefined;
  for (const [file, expected] of renderPoms(manifest ?? await managedProject(cwd))) {
    try {
      const current = await readManagedPom(cwd, file);
      if (current !== expected) outdated ??= { status: current === undefined ? 'missing' : 'stale', file };
    } catch (error) {
      if (errorCode(error) === 'JPM_POM_MODIFIED') return { status: 'modified', file, detail: errorMessage(error) };
      throw error;
    }
  }
  return outdated ?? { status: 'current' };
}

export async function atomicWrite(file: string, contents: string) {
  const info = await lstat(file).catch(error => { if (errorCode(error) !== 'ENOENT') throw error; });
  if (info?.isSymbolicLink()) throw new Error(`Refusing to overwrite a symlinked ${path.basename(file)}.`);
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, { flag: 'wx', mode: info ? info.mode & 0o777 : 0o666 });
    if (info) await chmod(temporary, info.mode & 0o777);
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(error => { if (errorCode(error) !== 'ENOENT') throw error; });
  }
}

/** Write the generated POMs that differ, after checking that none of them was edited by hand. */
export async function syncPom(cwd: string, manifest?: ProjectManifest) {
  const poms = renderPoms(manifest ?? await managedProject(cwd));
  const current = [];
  for (const [file] of poms) current.push(await readManagedPom(cwd, file));
  for (const [index, [file, contents]] of poms.entries()) {
    if (current[index] === contents) continue;
    await mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
    await atomicWrite(path.join(cwd, file), contents);
  }
  return poms[0][1];
}

export async function saveProject(cwd: string, manifest: ProjectManifest) {
  const poms = renderPoms(manifest);
  for (const [file] of poms) await readManagedPom(cwd, file);
  const file = path.join(cwd, 'package.json');
  if ((await lstat(file)).isSymbolicLink()) throw new Error('Refusing to overwrite a symlinked package.json.');
  // The manifest is the source of truth; a subsequent sync can recover a failed POM write.
  await atomicWrite(file, `${JSON.stringify(manifest, null, 2)}\n`);
  await syncPom(cwd, manifest);
}
