import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, unlink, lstat, chmod, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export interface JavaDependency {
  version?: string;
  scope?: 'compile' | 'runtime' | 'provided' | 'test';
  optional?: boolean;
}
export interface JavaConfiguration {
  version: string | number;
  springBoot: string;
  groupId: string;
  artifactId: string;
  packageName?: string;
  dependencies: Record<string, string | JavaDependency>;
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
const javaFields = new Set(['version', 'springBoot', 'groupId', 'artifactId', 'packageName', 'dependencies']);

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
  if (typeof java.artifactId !== 'string' || !/^[a-z][a-z0-9-]*$/.test(java.artifactId)) throw new Error('java.artifactId must be a lowercase kebab-case name.');
  if (java.packageName !== undefined && (typeof java.packageName !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(java.packageName))) throw new Error('java.packageName must use dotted Java identifiers.');
  if (!isRecord(java.dependencies)) throw new Error('java.dependencies must be an object keyed by Maven coordinates.');
  for (const [coordinate, raw] of Object.entries(java.dependencies)) {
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
  if (manifest.version !== undefined && (typeof manifest.version !== 'string' || !versionPattern.test(manifest.version))) throw new Error('package.json version must be a valid Maven version.');
  for (const field of ['name', 'description']) {
    if (manifest[field] !== undefined && typeof manifest[field] !== 'string') throw new Error(`package.json ${field} must be a string.`);
  }
  return manifest as ProjectManifest;
}

const xml = (value: unknown) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export function renderPom(manifest: ProjectManifest) {
  if (isManual(validateManifest(manifest))) throw new Error('pom.xml is maintained by hand in this project.');
  const java = manifest.java;
  // Declaration order is Maven's classpath order, so the POM keeps package.json's order.
  const dependencies = Object.entries(java.dependencies).map(([coordinate, raw]) => {
    const [groupId, artifactId] = coordinate.split(':');
    const dep = typeof raw === 'string' ? { version: raw } : raw;
    const fields = { groupId, artifactId, ...dep };
    return `    <dependency>\n${Object.entries(fields).map(([key, value]) => `      <${key}>${xml(value)}</${key}>`).join('\n')}\n    </dependency>`;
  }).join('\n');
  const body = `<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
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
${dependencies}
  </dependencies>
  <build>
    <plugins>
      <plugin>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-maven-plugin</artifactId>
      </plugin>
    </plugins>
  </build>
</project>
`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generated by jpm from package.json. Do not edit. sha256:${digest(body)} -->\n${body}`;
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

async function readManagedPom(cwd: string) {
  const file = path.join(cwd, 'pom.xml');
  try {
    if ((await lstat(file)).isSymbolicLink()) throw Object.assign(new Error('Refusing to overwrite a symlinked pom.xml.'), { code: 'JPM_POM_MODIFIED' });
    const contents = await readFile(file, 'utf8');
    const match = /^<\?xml version="1.0" encoding="UTF-8"\?>\n<!-- Generated by jpm from package.json\. Do not edit\. sha256:([a-f0-9]{64}) -->\n([\s\S]*)$/.exec(contents);
    if (!match || digest(match[2]) !== match[1]) throw Object.assign(new Error('pom.xml contains unmanaged or manual changes. Back it up and remove it before regenerating from package.json.'), { code: 'JPM_POM_MODIFIED' });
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

export async function inspectPom(cwd: string, manifest?: ProjectManifest) {
  const expected = renderPom(manifest ?? await managedProject(cwd));
  try {
    const current = await readManagedPom(cwd);
    return { status: current === undefined ? 'missing' : current === expected ? 'current' : 'stale' };
  } catch (error) {
    if (errorCode(error) === 'JPM_POM_MODIFIED') return { status: 'modified', detail: errorMessage(error) };
    throw error;
  }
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

export async function syncPom(cwd: string, manifest?: ProjectManifest) {
  const rendered = renderPom(manifest ?? await managedProject(cwd));
  if (await readManagedPom(cwd) !== rendered) await atomicWrite(path.join(cwd, 'pom.xml'), rendered);
  return rendered;
}

export async function saveProject(cwd: string, manifest: ProjectManifest) {
  const rendered = renderPom(manifest);
  await readManagedPom(cwd);
  const file = path.join(cwd, 'package.json');
  if ((await lstat(file)).isSymbolicLink()) throw new Error('Refusing to overwrite a symlinked package.json.');
  // The manifest is the source of truth; a subsequent sync can recover a failed POM write.
  await atomicWrite(file, `${JSON.stringify(manifest, null, 2)}\n`);
  await atomicWrite(path.join(cwd, 'pom.xml'), rendered);
}
