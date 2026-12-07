import { httpsBase, isRecord, readLimitedBody, secureFetch, transferFailure } from './validation.js';
import { runMaven } from './maven.js';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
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

/** Maven's effective POM of the build: one model per project, with inheritance and active profiles applied. Undefined when Maven fails. */
export async function effectiveModels(root: string, env: NodeJS.ProcessEnv, args: string[] = [], options: { quiet?: boolean } = {}) {
  const directory = await mkdtemp(path.join(root, '.jpm-effective-'));
  const output = path.join(directory, 'model.xml');
  try {
    const code = await runMaven(root, [...args, '-q', 'help:effective-pom', `-Doutput=${path.relative(root, output)}`], { env, ...(options.quiet ? { stdio: 'ignore' as const } : {}) });
    if (code !== 0) return undefined;
    const document = parseXml(await readFile(output, 'utf8'), 'The effective POM');
    const projects = isRecord(document) ? document.project ?? (isRecord(document.projects) ? document.projects.project : undefined) : undefined;
    return list(projects).filter(isRecord);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** The effective model of one POM of the build, matched by its coordinates. */
export function modelOf(models: Record<string, unknown>[], project: Record<string, unknown>) {
  const group = project.groupId ?? (isRecord(project.parent) ? project.parent.groupId : undefined);
  const matches = models.filter(model => model.artifactId === project.artifactId);
  return matches.length === 1 ? matches[0] : matches.find(model => model.groupId === group);
}

/** Coordinates whose versions the POM's parents and imported BOMs already manage, read from Maven's effective POM. */
export async function managedCoordinates(root: string, env: NodeJS.ProcessEnv, project: Record<string, unknown>): Promise<Set<string>> {
  let model;
  try { model = modelOf(await effectiveModels(root, env, [], { quiet: true }) ?? [], project); }
  catch { model = undefined; }
  if (!model) throw new Error('Maven could not read the versions the parent POM manages for this project. Run jpm install to see the Maven error, or pass an exact version: jpm add group:artifact@version.');
  const managed = isRecord(model.dependencyManagement) && isRecord(model.dependencyManagement.dependencies) ? list(model.dependencyManagement.dependencies.dependency) : [];
  return new Set(managed.filter(isRecord).filter(dep => (!dep.type || dep.type === 'jar') && !dep.classifier).map(dependency => `${dependency.groupId}:${dependency.artifactId}`));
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
