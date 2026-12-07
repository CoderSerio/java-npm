import { compareVersions, releaseBase, stableReleases } from './repository.js';

/** Spring Boot's version is the version of the parent POM. */
export const springBootParent = 'org.springframework.boot:spring-boot-starter-parent';

interface Pinned { coordinate: string; current: string; location: string }
export interface Update<P extends Pinned> { coordinate: string; current: string; wanted: string; latest: string; location: string; pin: P }

const major = (version: string) => version.split(/[.-]/)[0];
// Some libraries publish flavors side by side, such as Guava's 33.0.0-jre and 33.0.0-android; an update keeps the flavor.
const flavor = (version: string) => releaseBase(version).split(/[.-]/).filter(part => !/^\d+$/.test(part)).join('.');
const newest = (versions: string[]) => versions.reduce((best, version) => compareVersions(version, best) > 0 ? version : best);

/**
 * Like npm outdated: wanted is the newest stable release with the current major version, latest the newest overall,
 * both in the current version's flavor.
 * Only pins behind latest are returned; lookups that fail are reported per coordinate.
 */
export async function findUpdates<P extends Pinned>(pins: P[], request: typeof fetch = fetch) {
  const coordinates = [...new Set(pins.map(pin => pin.coordinate))];
  const lookups = new Map(await Promise.all(coordinates.map(async coordinate =>
    [coordinate, await stableReleases(coordinate, request).then(releases => ({ releases }), (error: unknown) => ({ error }))] as const)));
  const updates: Update<P>[] = [];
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
