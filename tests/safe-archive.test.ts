import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archiveEntryPath, extractExtensionArchive } from '../electron/safeArchive';

// Small stored ZIP fixture, including the Unix mode in the central directory.
function zipFixture(name: string, contents: string, mode = 0x81a4): Buffer {
  const filename = Buffer.from(name);
  const data = Buffer.from(contents);
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(filename.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(0x0314, 4);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(filename.length, 28);
  central.writeUInt32LE((mode << 16) >>> 0, 38);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + filename.length, 12);
  end.writeUInt32LE(local.length + filename.length + data.length, 16);
  return Buffer.concat([local, filename, data, central, filename, end]);
}

test('archive paths reject traversal and Windows special paths', () => {
  for (const name of ['../escape', '/absolute', 'C:/file', 'a\\b', 'a/../b', 'NUL.txt', 'file.']) {
    assert.throws(() => archiveEntryPath(name));
  }
  assert.deepEqual(archiveEntryPath('assets/icon.png'), ['assets', 'icon.png']);
});

test('extension extraction permits ordinary files and rejects symlinks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vesper-archive-test-'));
  try {
    await extractExtensionArchive(zipFixture('manifest.json', '{"name":"test"}'), join(root, 'valid'));
    assert.equal(await readFile(join(root, 'valid', 'manifest.json'), 'utf8'), '{"name":"test"}');
    await assert.rejects(extractExtensionArchive(zipFixture('link', '../outside', 0xa1ff), join(root, 'link')));
    await assert.rejects(extractExtensionArchive(zipFixture('../escape', 'bad'), join(root, 'traversal')));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
