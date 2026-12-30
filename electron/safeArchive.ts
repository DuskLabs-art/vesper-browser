import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as yauzl from 'yauzl';

// Extract only ordinary files and directories into a newly created directory.
// Never recreate links, permissions, or other special archive entries.
export function archiveEntryPath(name: string): string[] {
  if (!name || name.includes('\\') || name.startsWith('/') || /[\x00-\x1f:]/.test(name)) throw new Error('Unsafe archive path.');
  const parts = name.replace(/\/$/, '').split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error('Unsafe archive path.');
  }
  return parts;
}

export async function extractExtensionArchive(data: Buffer, destination: string): Promise<void> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) => {
    yauzl.fromBuffer(data, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (error, file) => {
      if (error || !file) reject(error ?? new Error('Invalid archive.'));
      else resolve(file);
    });
  });
  try {
    if (zip.entryCount > 20000) throw new Error('Too many archive entries.');
    await fs.promises.mkdir(destination); // Must not already exist.
    await new Promise<void>((resolve, reject) => {
      let total = 0;
      let failed = false;
      const fail = (error: Error) => { if (!failed) { failed = true; reject(error); } };
      zip.on('error', fail);
      zip.on('end', () => { if (!failed) resolve(); });
      zip.on('entry', (entry: yauzl.Entry) => {
        void (async () => {
          const parts = archiveEntryPath(entry.fileName);
          const kind = (entry.externalFileAttributes >>> 16) & 0xf000;
          if (kind && kind !== 0x8000 && kind !== 0x4000) throw new Error('Archive links and special files are not allowed.');
          if (entry.isEncrypted()) throw new Error('Encrypted archives are not supported.');
          total += entry.uncompressedSize;
          if (entry.uncompressedSize > 100 * 1024 * 1024 || total > 300 * 1024 * 1024) throw new Error('Archive is too large.');
          const target = path.join(destination, ...parts);
          if (entry.fileName.endsWith('/')) {
            await fs.promises.mkdir(target, { recursive: true });
          } else {
            if (kind === 0x4000) throw new Error('Invalid archive directory.');
            await fs.promises.mkdir(path.dirname(target), { recursive: true });
            const stream = await new Promise<NodeJS.ReadableStream>((resolveStream, rejectStream) => {
              zip.openReadStream(entry, (error, input) => error ? rejectStream(error) : resolveStream(input));
            });
            await pipeline(stream, fs.createWriteStream(target, { flags: 'wx' }));
          }
          if (!failed) zip.readEntry();
        })().catch(fail);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
}
