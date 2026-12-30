import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('Invalid package version.');
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== `v${version}`) {
  throw new Error('Release tag must match package.json version.');
}

const source = resolve(process.argv[2] || 'release');
const output = resolve(process.argv[3] || 'release-public');
const files = [
  [`Vesper-Setup-${version}.exe`, `Vesper-Setup-${version}.exe`],
  [`Vesper-Setup-${version}.exe.blockmap`, `Vesper-Setup-${version}.exe.blockmap`],
  [`Vesper ${version}.exe`, `Vesper.${version}.exe`],
  ['latest.yml', 'latest.yml'],
];
for (const [name] of files) {
  const info = await stat(resolve(source, name));
  if (!info.isFile() || !info.size) throw new Error(`Missing or empty release file: ${name}`);
}
await mkdir(output, { recursive: true });
if ((await readdir(output)).length) throw new Error('Release output must be empty. Use a new output directory.');

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
const sums = [];
for (const [name, publishedName] of files) {
  const target = resolve(output, basename(publishedName));
  await copyFile(resolve(source, name), target);
  sums.push(`${await sha256(target)}  ${publishedName}`);
}
await writeFile(resolve(output, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
console.log(`Prepared ${files.length} version-specific release files and SHA256SUMS.txt in ${output}.`);
