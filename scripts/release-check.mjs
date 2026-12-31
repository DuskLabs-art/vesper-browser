import { access, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const required = [
  'dist/index.html',
  'dist/vesper-app-icon.png',
  'dist/vesper-mark.png',
  'dist-electron/main.js',
  'dist-electron/preload.js',
];

for (const relativePath of required) {
  const filePath = resolve(process.cwd(), relativePath);
  await access(filePath);
  const details = await stat(filePath);
  if (!details.isFile() || details.size === 0) {
    throw new Error(`Release check failed: ${relativePath} is missing or empty.`);
  }
}

console.log(`Vesper release check passed (${required.length} required build artifacts).`);
