import { compareVersions, releaseBase, stableReleases } from './repository.js';
import type { JavaDependency, ProjectManifest } from './project.js';

/** The Spring Boot version is looked up and updated like the parent POM it renders. */
export const springBootParent = 'org.springframework.boot:spring-boot-starter-parent';

/** A version pinned in package.json, where it is, and how to change it. */
export interface Pin { coordinate: string; current: string; location: string; set(version: string): void }

export interface Update { coordinate: string; current: string; wanted: string; latest: string; location: string; pin: Pin }

/** Every exact version package.json pins: Spring Boot, shared versions, and dependency versions. Versions Spring Boot manages are not pinned. */
export function pinnedVersions(manifest: ProjectManifest): Pin[] {
  const { java } = manifest;
  const pins: Pin[] = [{ coordinate: springBootParent, current: java.springBoot, location: 'java.springBoot', set: version => { java.springBoot = version; } }];
  const versions = java.versions;
  for (const coordinate of Object.keys(versions ?? {})) {
    pins.push({ coordinate, current: versions![coordinate], location: 'java.versions', set: version => { versions![coordinate] = version; } });
  }
  const dependencies = (map: Record<string, string | JavaDependency>, location: string) => {
    for (const [coordinate, value] of Object.entries(map)) {
      const current = typeof value === 'string' ? value : value.version;
      if (current === undefined) continue;
      pins.push({ coordinate, current, location, set: version => {
        if (typeof map[coordinate] === 'string') map[coordinate] = version;
        else (map[coordinate] as JavaDependency).version = version;
      } });
    }
  };
  dependencies(java.dependencies, 'java.dependencies');
  for (const [directory, module] of Object.entries(java.modules ?? {})) dependencies(module.dependencies, `java.modules.${directory}.dependencies`);
  return pins;
}

const major = (version: string) => version.split(/[.-]/)[0];
// Some libraries publish flavors side by side, such as Guava's 33.0.0-jre and 33.0.0-android; an update keeps the flavor.
const flavor = (version: string) => releaseBase(version).split(/[.-]/).filter(part => !/^\d+$/.test(part)).join('.');
const newest = (versions: string[]) => versions.reduce((best, version) => compareVersions(version, best) > 0 ? version : best);

/**
 * Like npm outdated: wanted is the newest stable release with the current major version, latest the newest overall,
 * both in the current version's flavor.
 * Only pins behind latest are returned; lookups that fail are reported per coordinate.
 */
export async function findUpdates(pins: Pin[], request: typeof fetch = fetch) {
  const coordinates = [...new Set(pins.map(pin => pin.coordinate))];
  const lookups = new Map(await Promise.all(coordinates.map(async coordinate =>
    [coordinate, await stableReleases(coordinate, request).then(releases => ({ releases }), (error: unknown) => ({ error }))] as const)));
  const updates: Update[] = [];
  const failures = new Map<string, unknown>();
  for (const pin of pins) {
    const lookup = lookups.get(pin.coordinate)!;
    if ('error' in lookup) {
      failures.set(pin.coordinate, lookup.error);
      continue;
    }
    const { release, versions } = lookup.releases;
    const candidates = [pin.current, ...versions, ...(release ? [release] : [])].filter(version => flavor(version) === flavor(pin.current));
    const latest = newest(candidates);
    if (compareVersions(latest, pin.current) <= 0) continue;
    const wanted = newest(candidates.filter(version => major(version) === major(pin.current)));
    updates.push({ coordinate: pin.coordinate, current: pin.current, wanted, latest, location: pin.location, pin });
  }
  return { updates, failures };
}
