import path from 'node:path';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { openPromise } from 'yauzl';

// Reject NT device names, alternate streams and names Win32 silently normalizes.
export function validWindowsPath(name: string) {
  return name.split('/').every(part => part.length > 0
    && !/[<>:"|?*\\\x00-\x1f]/.test(part) && !/[. ]$/.test(part)
    && !/^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])(?: *\.|$)/i.test(part));
}

export async function extractWindowsJdk(archive: string, destination: string) {
  // Windows ZIP writers may use backslashes. yauzl normalizes them before validating the path.
  const zip = await openPromise(archive, { strictFileNames: false, validateEntrySizes: true });
  let expanded = 0;
  try {
    if (zip.entryCount > 100_000) throw new Error('JDK ZIP has too many entries.');
    for await (const entry of zip.eachEntry()) {
      const directory = entry.fileName.endsWith('/');
      const name = entry.fileName.replace(/\/$/, '');
      const kind = entry.externalFileAttributes >>> 28;
      if (!validWindowsPath(name) || (kind !== 0 && kind !== (directory ? 4 : 8)) || entry.isEncrypted()) {
        throw new Error('Unsafe entry in JDK ZIP.');
      }
      expanded += entry.uncompressedSize;
      if (expanded > 2 * 1024 ** 3) throw new Error('Expanded JDK exceeds size limit.');
      const target = path.join(destination, name);
      await mkdir(directory ? target : path.dirname(target), { recursive: true });
      if (!directory) await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target, { flags: 'wx' }));
    }
  } finally { zip.close(); }
}
