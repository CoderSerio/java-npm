import { errorCode, errorMessage, isJavaMajor, isRecord } from './validation.js';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, unlink, lstat, chmod, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

/** A dependency as package.json mirrors it from pom.xml: a version, or the fields the POM declares. */
export interface MirroredDependency {
  version?: string;
  scope?: string;
  optional?: boolean;
  type?: string;
  classifier?: string;
}
export type MirrorEntry = string | MirroredDependency;
export type MirroredDependencies = Record<string, MirrorEntry>;
export interface JavaConfiguration {
  /** The JDK the build needs, at least. */
  version: string | number;
  /** A read-only copy of the dependencies in pom.xml, written by jpm. */
  dependencies?: MirroredDependencies;
  /** The same, for each module of a multi-module build, keyed by module directory. */
  modules?: Record<string, { dependencies?: MirroredDependencies }>;
  [legacy: string]: unknown;
}
export interface ProjectManifest {
  java: JavaConfiguration;
  [key: string]: unknown;
}

export interface JavaDependency {
  version?: string;
  scope?: 'compile' | 'runtime' | 'provided' | 'test';
  optional?: boolean;
}

export const coordinatePattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
export const versionPattern = /^[A-Za-z0-9][A-Za-z0-9_.+-]*$/;
export function isScope(value: unknown): value is NonNullable<JavaDependency['scope']> {
  return value === 'compile' || value === 'runtime' || value === 'provided' || value === 'test';
}

export function parseDependency(value: string): { coordinate: string; dependency: JavaDependency } {
  const [coordinate, version, ...rest] = value.split('@');
  if (!coordinatePattern.test(coordinate) || rest.length || (version !== undefined && !versionPattern.test(version))) {
    throw new Error('Use Maven coordinates: group:artifact@version (omit @version for the latest release, or the version Spring Boot manages).');
  }
  return { coordinate, dependency: version ? { version } : {} };
}

/**
 * Only java.version is a setting. The dependencies are a copy of pom.xml that jpm compares and rewrites,
 * so whatever they contain is reported as a difference rather than rejected, and jpm sync can always repair them.
 */
export function validateManifest(manifest: unknown): ProjectManifest {
  if (!isRecord(manifest)) throw new Error('package.json must contain a java configuration.');
  const java = manifest.java;
  if (!isRecord(java)) throw new Error('package.json must contain a java configuration. Run jpm create <name>, or jpm init in an existing Maven project.');
  if ((typeof java.version !== 'string' && typeof java.version !== 'number') || !isJavaMajor(java.version)) throw new Error('java.version must be a Java major version of 17 or newer.');
  return manifest as ProjectManifest;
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
