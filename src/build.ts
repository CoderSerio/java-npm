import { errorCode, isRecord } from './validation.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite, coordinatePattern, isScope, versionPattern, type JavaConfiguration, type MirroredDependencies, type MirrorEntry, type ProjectManifest } from './project.js';
import { dependencyKey, parsePom, propertyReference, readModules, readPom, resolveProperties, withoutGeneratedHeader, type MavenModule, type PomModel, type VersionTarget } from './pom.js';
import { cleanText, color } from './terminal.js';

/** One POM of the build: the root (path '') or a module. */
export interface BuildPom {
  /** Module directory relative to the root, with / separators; '' for the root. */
  path: string;
  /** How messages name it, such as pom.xml or app/pom.xml. */
  label: string;
  file: string;
  xml: string;
  pom: PomModel;
  project: Record<string, unknown>;
  /** Properties a ${name} in this POM can use: inherited from the aggregating POMs, its own, and project.*. */
  properties: Record<string, unknown>;
}
export interface Build { root: string; poms: BuildPom[]; modules: MavenModule[] }

function buildPom(pathName: string, label: string, file: string, xml: string, project: Record<string, unknown>, inherited: Record<string, unknown>): BuildPom {
  const pom = readPom(xml, label);
  return {
    path: pathName, label, file, xml, pom, project,
    properties: {
      ...inherited, ...pom.properties,
      'project.groupId': pom.groupId, 'project.artifactId': pom.artifactId, 'project.version': pom.version,
      'pom.version': pom.version, 'project.parent.version': pom.parent?.version,
    },
  };
}

/** The root POM and the POMs of its modules: the source of truth for dependencies. */
export async function readBuild(root: string): Promise<Build> {
  const file = path.join(root, 'pom.xml');
  let xml;
  try { xml = await readFile(file, 'utf8'); }
  catch (error) {
    if (errorCode(error) === 'ENOENT') throw new Error(`No pom.xml in ${root}. jpm projects are Maven builds; restore pom.xml from version control.`);
    throw error;
  }
  const project = parsePom(xml, 'pom.xml');
  const modules = await readModules(root, project);
  return {
    root, modules,
    poms: [buildPom('', 'pom.xml', file, xml, project, {}),
      ...modules.map(module => buildPom(module.path, `${module.path}/${path.basename(module.file)}`, module.file, module.xml, module.project, module.properties))],
  };
}

/** The module a command applies to: the one named with -w, or the one it runs in; the root otherwise. */
export function selectPom(build: Build, workspace: string | undefined, inside: (directory: string) => boolean) {
  const modules = build.poms.slice(1);
  if (workspace === undefined) return modules.filter(pom => inside(pom.path)).sort((a, b) => b.path.length - a.path.length)[0] ?? build.poms[0];
  if (!modules.length) throw new Error('-w selects a module, but this project has a single module.');
  const name = workspace.replace(/\/+$/, '');
  const found = modules.find(pom => pom.path === name) ?? modules.find(pom => pom.pom.artifactId === name);
  if (!found) throw new Error(`${workspace} is not a module of this project. Modules: ${modules.map(pom => pom.path).join(', ')}.`);
  return found;
}

/** group:artifact of every part of the build, which other modules use at the project version. */
export const buildCoordinates = (build: Build) => new Map(build.poms.map(pom => [`${pom.pom.groupId}:${pom.pom.artifactId}`, pom]));

/** The dependencies one POM declares, as package.json mirrors them. */
export function mirrorOf(pom: BuildPom): MirroredDependencies {
  const mirror: MirroredDependencies = {};
  for (const dependency of pom.pom.dependencies) {
    const version = dependency.version === undefined ? undefined : resolveProperties(dependency.version, pom.properties);
    const extra = {
      ...(dependency.scope && dependency.scope !== 'compile' ? { scope: dependency.scope } : {}),
      ...(dependency.optional === 'true' ? { optional: true } : {}),
    };
    mirror[dependencyKey(dependency)] = Object.keys(extra).length ? { ...(version === undefined ? {} : { version }), ...extra } : version ?? {};
  }
  return mirror;
}

/** The java configuration package.json should have: its JDK requirement and a copy of every POM's dependencies. */
export function mirrorConfiguration(build: Build, version: string | number): JavaConfiguration {
  const [root, ...modules] = build.poms;
  return {
    version,
    dependencies: mirrorOf(root),
    ...(modules.length ? { modules: Object.fromEntries(modules.map(pom => [pom.path, { dependencies: mirrorOf(pom) }])) } : {}),
  };
}

export interface Difference {
  label: string;
  /** The module directory, for jpm add -w. */
  module?: string;
  coordinate: string;
  /** + only in package.json, - only in pom.xml, ~ in both with different values. */
  kind: '+' | '-' | '~';
  mirrored?: unknown;
  declared?: MirrorEntry;
}
export interface Drift {
  differences: Difference[];
  /** Settings package.json no longer uses, such as java.springBoot from older jpm versions. */
  unused: string[];
  /** Whether jpm sync would leave package.json unchanged. */
  current: boolean;
  expected: JavaConfiguration;
}

// Compare what the entries mean, so "1.0" and { "version": "1.0" } are the same.
function normalize(value: unknown) {
  const entry = typeof value === 'string' ? { version: value } : value;
  if (!isRecord(entry) || Object.keys(entry).some(key => !['version', 'scope', 'optional'].includes(key))) return `invalid ${JSON.stringify(value)}`;
  const { version, scope, optional } = entry;
  if ((version !== undefined && typeof version !== 'string') || (scope !== undefined && typeof scope !== 'string') || (optional !== undefined && typeof optional !== 'boolean')) return `invalid ${JSON.stringify(value)}`;
  return JSON.stringify([version ?? null, scope === 'compile' ? null : scope ?? null, optional === true]);
}

/** How package.json differs from the dependencies the POMs declare. */
export function compareMirror(manifest: ProjectManifest, build: Build): Drift {
  const java = manifest.java;
  const expected = mirrorConfiguration(build, java.version);
  const unused = Object.keys(java).filter(key => !['version', 'dependencies', 'modules'].includes(key)).map(key => `java.${key}`);
  const differences: Difference[] = [];
  const compare = (mirrored: unknown, declared: MirroredDependencies, label: string, module?: string) => {
    if (mirrored !== undefined && !isRecord(mirrored)) unused.push(module ? `java.modules.${module}.dependencies` : 'java.dependencies');
    const copy = isRecord(mirrored) ? mirrored : {};
    for (const [coordinate, value] of Object.entries(copy)) {
      if (!Object.hasOwn(declared, coordinate)) differences.push({ label, module, coordinate, kind: '+', mirrored: value });
      else if (normalize(value) !== normalize(declared[coordinate])) differences.push({ label, module, coordinate, kind: '~', mirrored: value, declared: declared[coordinate] });
    }
    for (const [coordinate, value] of Object.entries(declared)) {
      if (!Object.hasOwn(copy, coordinate)) differences.push({ label, module, coordinate, kind: '-', declared: value });
    }
  };
  compare(java.dependencies, expected.dependencies ?? {}, 'pom.xml');
  const modules = isRecord(java.modules) ? java.modules : {};
  if (java.modules !== undefined && !isRecord(java.modules)) unused.push('java.modules');
  for (const pom of build.poms.slice(1)) {
    const entry = modules[pom.path];
    compare(isRecord(entry) ? entry.dependencies : undefined, expected.modules![pom.path].dependencies!, pom.label, pom.path);
    if (isRecord(entry)) unused.push(...Object.keys(entry).filter(key => key !== 'dependencies').map(key => `java.modules.${pom.path}.${key}`));
  }
  for (const [directory, entry] of Object.entries(modules)) {
    if (build.poms.some(pom => pom.path === directory)) continue;
    // A module package.json lists that the build does not have.
    compare(isRecord(entry) ? entry.dependencies : undefined, {}, `${directory}/pom.xml (not a module of this build)`, directory);
    if (!isRecord(entry) || !Object.keys(isRecord(entry.dependencies) ? entry.dependencies : {}).length) unused.push(`java.modules.${directory}`);
  }
  return { differences, unused, current: JSON.stringify(java) === JSON.stringify(expected), expected };
}

function describe(value: unknown) {
  if (normalize(value).startsWith('invalid')) return cleanText(JSON.stringify(value) ?? String(value)).slice(0, 60);
  const entry = typeof value === 'string' ? { version: value } : value as { version?: string; scope?: string; optional?: boolean };
  return cleanText([entry.version ?? 'managed', ...(entry.scope && entry.scope !== 'compile' ? [entry.scope] : []), ...(entry.optional ? ['optional'] : [])].join(' '));
}

/** A jpm add command that installs what package.json asked for, when it is a plain coordinate and version. */
function addCommand(difference: Difference) {
  const value = difference.mirrored;
  const entry = typeof value === 'string' ? { version: value } : value;
  if (!coordinatePattern.test(difference.coordinate) || !isRecord(entry) || normalize(value).startsWith('invalid')) return undefined;
  const { version, scope, optional } = entry as { version?: string; scope?: string; optional?: boolean };
  if ((version !== undefined && !versionPattern.test(version)) || (scope !== undefined && !isScope(scope))) return undefined;
  // jpm add sets fields; it cannot drop a version or the optional flag, so those changes are made in pom.xml.
  const declared = typeof difference.declared === 'string' ? { version: difference.declared } : difference.declared ?? {};
  if ((version === undefined && declared.version !== undefined) || (!optional && declared.optional)) return undefined;
  const scopeFlag = scope && scope !== 'compile' ? scope : declared.scope && declared.scope !== 'compile' ? 'compile' : undefined;
  return `jpm add ${difference.coordinate}${version ? `@${version}` : ''}${scopeFlag ? ` --scope ${scopeFlag}` : ''}${optional ? ' --optional' : ''}${difference.module && !difference.label.includes(' ') ? ` -w ${cleanText(difference.module)}` : ''}`;
}

/**
 * Explain a mismatch, for people and for coding agents. after says what happens next:
 * refreshed (package.json was just rewritten), kept (a read-only command left it), or check (jpm sync --check).
 */
export function formatDrift(drift: Drift, after: 'refreshed' | 'kept' | 'check') {
  const requested = drift.differences.filter(difference => difference.kind !== '-');
  const lines: string[] = [];
  if (!requested.length) {
    if (after === 'refreshed') return '';
    const changed = drift.differences.length;
    if (after === 'kept') return changed ? `jpm: package.json is behind pom.xml (${changed} ${changed === 1 ? 'dependency' : 'dependencies'} changed); jpm sync refreshes its copy.` : '';
  }
  lines.push(`jpm: package.json does not match pom.xml`);
  lines.push('  pom.xml is the source of truth. package.json keeps a read-only copy of its dependencies,');
  lines.push('  which jpm writes from pom.xml and never reads back.');
  const width = Math.min(48, Math.max(0, ...drift.differences.map(difference => cleanText(difference.coordinate).length)));
  for (const label of [...new Set(drift.differences.map(difference => difference.label))]) {
    lines.push('', `  ${cleanText(label)}`);
    for (const difference of drift.differences.filter(candidate => candidate.label === label)) {
      const coordinate = cleanText(difference.coordinate).padEnd(width);
      const detail = difference.kind === '+' ? `${describe(difference.mirrored)}   ${color('only in package.json', 'red')}`
        : difference.kind === '-' ? `${describe(difference.declared)}   only in pom.xml`
          : `package.json ${describe(difference.mirrored)} · pom.xml ${describe(difference.declared)}`;
      lines.push(`    ${difference.kind === '-' ? difference.kind : color(difference.kind, 'red')} ${coordinate}  ${detail}`);
    }
  }
  if (requested.length) {
    lines.push('', '  Entries marked + or ~ are not installed: editing package.json does not change the build.');
    lines.push('  To install a dependency, use jpm add. It edits pom.xml, then refreshes package.json:');
    const commands = [...new Set(requested.flatMap(difference => addCommand(difference) ?? []))];
    for (const command of commands) lines.push(`    ${color(command, 'blue')}`);
    if (commands.length < requested.length) lines.push('    (or edit pom.xml directly, then run jpm sync)');
  }
  lines.push('', after === 'refreshed' ? '  package.json has been rewritten from pom.xml.'
    : after === 'kept' ? '  package.json was left as it is. jpm sync rewrites it from pom.xml; jpm sync --check fails on a mismatch, for CI.'
      : '  Run jpm sync to rewrite package.json from pom.xml.');
  return lines.join('\n');
}

/**
 * Rewrite package.json's copy of the dependencies from the POMs, keeping everything else in package.json.
 * before is the build ahead of a jpm edit: the warning reports how package.json differed from it, not the edit itself.
 */
export async function refreshMirror(root: string, manifest: ProjectManifest, build: Build, options: { quiet?: boolean; before?: Build } = {}) {
  const drift = compareMirror(manifest, build);
  const shown = options.before ? compareMirror(manifest, options.before) : drift;
  // POMs generated by older jpm versions say not to edit them; jpm now edits them like anyone else.
  for (const pom of build.poms) {
    const xml = withoutGeneratedHeader(pom.xml);
    if (xml !== pom.xml) {
      await writePom(pom, xml);
      pom.xml = xml;
    }
  }
  if (drift.current) return drift;
  const file = path.join(root, 'package.json');
  const text = await readFile(file, 'utf8');
  const indent = /^\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? 2;
  manifest.java = drift.expected;
  await atomicWrite(file, `${JSON.stringify(manifest, null, indent)}\n`);
  if (!options.quiet) {
    const message = formatDrift(shown, 'refreshed');
    if (message) console.error(message);
    const legacy = drift.unused.filter(setting => /^java\.(springBoot|groupId|artifactId|packageName|versions|pom)$/.test(setting));
    if (legacy.length) console.error(`jpm: removed ${legacy.join(', ')} from package.json; pom.xml holds these settings now.`);
  }
  return drift;
}

/** Write an edited POM, unless someone saved it since jpm read it. */
export async function writePom(pom: BuildPom, xml: string) {
  if (await readFile(pom.file, 'utf8') !== pom.xml) throw new Error(`${pom.label} changed while jpm was editing it, so jpm did not write it. Run the command again.`);
  await atomicWrite(pom.file, withoutGeneratedHeader(xml));
}

/** A version written in one of the POMs, where it is written, and how jpm changes it. */
export interface Pin {
  coordinate: string; current: string; location: string; pom: BuildPom; target: VersionTarget;
  /** The declaration's group:artifact[:type[:classifier]]; the parent has none. */ key?: string;
  /** Set in dependencyManagement. */ managed: boolean;
}

/** The POM of this build that pom names as its parent. */
function parentOf(build: Build, pom: BuildPom) {
  const parent = pom.pom.parent;
  return parent && build.poms.find(candidate => candidate !== pom && candidate.pom.groupId === parent.groupId
    && candidate.pom.artifactId === parent.artifactId && candidate.pom.version === parent.version);
}

/** pom and the POMs of this build it inherits from, nearest first. */
export function lineage(build: Build, pom: BuildPom) {
  const chain: BuildPom[] = [];
  for (let current: BuildPom | undefined = pom; current && !chain.includes(current); current = parentOf(build, current)) chain.push(current);
  return chain;
}

/** Where a ${name} used in pom is defined: the nearest POM in its parent chain that declares it. */
const definingPom = (build: Build, pom: BuildPom, name: string) => lineage(build, pom).find(candidate => Object.hasOwn(candidate.pom.properties, name));

/** Every version the POMs set for a library: the parent, dependencies, managed dependencies and the properties they use. */
export function pinnedVersions(build: Build, only?: BuildPom): Pin[] {
  const internal = buildCoordinates(build);
  const pins = new Map<string, Pin>();
  // Libraries that share a property each keep a pin.
  const add = (pin: Pin) => { const key = `${pin.pom.file}\0${JSON.stringify(pin.target)}\0${pin.coordinate}`; pins.set(key, pins.get(key) ?? pin); };
  for (const pom of only ? [only] : build.poms) {
    const parent = pom.pom.parent;
    const parentCoordinate = `${parent?.groupId}:${parent?.artifactId}`;
    if (parent?.version && versionPattern.test(parent.version) && !internal.has(parentCoordinate)) {
      add({ coordinate: parentCoordinate, current: parent.version, location: `${pom.label} parent`, pom, target: { kind: 'parent' }, managed: false });
    }
    for (const section of ['dependencies', 'dependencyManagement'] as const) {
      for (const dependency of section === 'dependencies' ? pom.pom.dependencies : pom.pom.managed) {
        const coordinate = `${dependency.groupId}:${dependency.artifactId}`;
        if (dependency.version === undefined || internal.has(coordinate)) continue;
        const where = section === 'dependencies' ? pom.label : `${pom.label} dependencyManagement`;
        const property = propertyReference(dependency.version);
        if (property) {
          const defining = definingPom(build, pom, property);
          const current = defining && resolveProperties(dependency.version, pom.properties);
          if (defining && current && versionPattern.test(current)) add({ coordinate, current, location: `${defining.label} property ${property}`, pom: defining, target: { kind: 'property', name: property }, key: dependencyKey(dependency), managed: section === 'dependencyManagement' });
        } else if (versionPattern.test(dependency.version)) {
          add({ coordinate, current: dependency.version, location: where, pom, target: { kind: 'dependency', section, key: dependencyKey(dependency) }, key: dependencyKey(dependency), managed: section === 'dependencyManagement' });
        }
      }
    }
  }
  return [...pins.values()];
}
