import { httpsBase, isRecord, readLimitedBody, secureFetch, transferFailure } from './validation.js';
import { runMaven } from './maven.js';
import { renderPom, type ProjectManifest } from './project.js';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

const parser = new XMLParser({ parseTagValue: false, ignoreAttributes: true });
const versionPattern = /^[A-Za-z0-9][A-Za-z0-9_.+-]*$/;
// Qualifiers that mark a pre-release in common Maven version schemes.
const preRelease = /(?:^|[.-])(?:alpha|beta|milestone|rc|cr|m\d+|snapshot|preview|ea|dev)(?:[.-]?\d+)*(?:[.-]|$)/i;

function parseXml(text: string, what: string): unknown {
  if (/<!DOCTYPE|<!ENTITY/i.test(text) || XMLValidator.validate(text) !== true) throw new Error(`${what} is not valid XML.`);
  return parser.parse(text);
}

const list = (value: unknown) => [value].flat().filter(Boolean);

/** Coordinates whose versions the project's parent already manages, read from Maven's effective POM. */
export async function managedCoordinates(cwd: string, env: NodeJS.ProcessEnv, manifest: ProjectManifest): Promise<Set<string>> {
  const directory = await mkdtemp(path.join(cwd, '.jpm-model-'));
  const model = path.join(directory, 'pom.xml');
  try {
    // The manifest may be newer than pom.xml. Resolve its parent without adding the unresolved dependency.
    // Only the parent matters here, so a multi-module root is rendered as a plain project.
    const { modules: _modules, versions: _versions, ...java } = manifest.java;
    await writeFile(model, renderPom({ ...manifest, java: { ...java, dependencies: {} } }));
    const code = await runMaven(cwd, ['-q', '-f', path.relative(cwd, model), 'help:effective-pom', '-Doutput=effective.xml'], { env, stdio: 'ignore' });
    if (code !== 0) throw new Error('unreadable');
    const project = parseXml(await readFile(path.join(directory, 'effective.xml'), 'utf8'), 'The effective POM');
    const managed = isRecord(project) && isRecord(project.project) && isRecord(project.project.dependencyManagement) && isRecord(project.project.dependencyManagement.dependencies)
      ? list(project.project.dependencyManagement.dependencies.dependency) : [];
    return new Set(managed.filter(isRecord).filter(dep => (!dep.type || dep.type === 'jar') && !dep.classifier).map(dependency => `${dependency.groupId}:${dependency.artifactId}`));
  } catch {
    throw new Error('Maven could not read the versions Spring Boot manages for this project. Run jpm install to see the Maven error, or pass an exact version: jpm add group:artifact@version.');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function repositoryBase() {
  return httpsBase(process.env.JPM_MAVEN_REPOSITORY ?? 'https://repo.maven.apache.org/maven2', 'JPM_MAVEN_REPOSITORY');
}

/** The stable releases of a coordinate, from the repository's maven-metadata.xml, and its release marker when stable. */
export async function stableReleases(coordinate: string, request: typeof fetch = fetch): Promise<{ release?: string; versions: string[] }> {
  const [groupId, artifactId] = coordinate.split(':');
  const url = `${repositoryBase()}/${groupId.replaceAll('.', '/')}/${artifactId}/maven-metadata.xml`;
  const signal = AbortSignal.timeout(20_000);
  const recovery = 'Check network access, set JPM_MAVEN_REPOSITORY to a trusted Maven repository mirror, or pass an exact version: jpm add group:artifact@version.';
  let text;
  try {
    const response = await secureFetch(request, url, { signal, headers: { 'User-Agent': 'jpm' } });
    if (response.status === 404) {
      await response.body?.cancel();
      throw new Error(`${coordinate} was not found in the Maven repository. Check the group and artifact, for example on https://central.sonatype.com.`);
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Maven repository request failed: HTTP ${response.status}. ${recovery}`);
    }
    text = (await readLimitedBody(response, 2 * 1024 * 1024, 'Maven repository')).toString('utf8');
  } catch (error) {
    throw transferFailure(error, 'the Maven repository', recovery, signal);
  }
  const metadata = parseXml(text, 'Maven repository metadata');
  const versioning = isRecord(metadata) && isRecord(metadata.metadata) && isRecord(metadata.metadata.versioning) ? metadata.metadata.versioning : {};
  const versions = list(isRecord(versioning.versions) ? versioning.versions.version : undefined).map(String);
  const stable = (version: unknown): version is string => typeof version === 'string' && versionPattern.test(version) && !preRelease.test(version);
  return { ...(stable(versioning.release) ? { release: versioning.release } : {}), versions: versions.filter(stable) };
}

/** The newest stable release of a coordinate. */
export async function latestRelease(coordinate: string, request: typeof fetch = fetch): Promise<string> {
  const { release, versions } = await stableReleases(coordinate, request);
  // Prefer the published release marker; otherwise take the last stable entry, as metadata lists versions oldest first.
  const version = release ?? versions.at(-1);
  if (!version) throw new Error(`No stable release of ${coordinate} was found. Pass an exact version: jpm add ${coordinate}@<version>.`);
  return version;
}

export function releaseBase(version: string) {
  return version.replace(preRelease, '.').replace(/[.-](?:final|ga|release)(?=[.-]|$)/ig, '').replace(/[.-]$/, '');
}

/**
 * Order release versions: numeric parts numerically, a number above a qualifier, and qualifiers as text.
 * A qualifier against a missing part counts as equal, so 33.0.0-jre and 33.0.0 tie.
 */
export function compareVersions(a: string, b: string) {
  const [left, right] = [releaseBase(a).split(/[.-]/), releaseBase(b).split(/[.-]/)];
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const [x, y] = [left[index], right[index]];
    const [xNumber, yNumber] = [/^\d+$/.test(x ?? '0'), /^\d+$/.test(y ?? '0')];
    if (xNumber && yNumber) {
      const difference = Number(x ?? 0) - Number(y ?? 0);
      if (difference) return Math.sign(difference);
    } else if (x === undefined || y === undefined) continue;
    else if (xNumber !== yNumber) return xNumber ? 1 : -1;
    else if (x !== y) return x < y ? -1 : 1;
  }
  return Number(preRelease.test(b)) - Number(preRelease.test(a));
}
