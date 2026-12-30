import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

if (process.platform !== 'win32') throw new Error('This smoke test targets Windows.');
const executable = resolve(process.argv[2] || 'release-verify/win-unpacked/Vesper.exe');
if (!existsSync(executable)) throw new Error('Packaged Vesper executable not found.');
for (const marker of ['open-on-launch', 'fresh-install']) {
  if (existsSync(join(process.env.APPDATA || '', 'Vesper Setup', marker)) &&
      !(process.env.GITHUB_ACTIONS === 'true' && process.argv.includes('--allow-setup-marker'))) {
    throw new Error('An existing installer setup marker is present. Leaving it untouched.');
  }
}
const profile = await mkdtemp(join(tmpdir(), 'vesper-smoke-'));
const child = spawn(executable, [`--user-data-dir=${profile}`, '--remote-debugging-port=0'], {
  stdio: ['ignore', 'ignore', 'pipe'],
  windowsHide: true,
});
let port;
let errors = '';
child.stderr.on('data', chunk => {
  const text = chunk.toString();
  errors = (errors + text).slice(-4000);
  const match = errors.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
  if (match) port = Number(match[1]);
});
async function pageText(url) {
  const socket = new WebSocket(url);
  return new Promise((resolveText, reject) => {
    const timeout = setTimeout(() => { socket.close(); reject(new Error('CDP timed out')); }, 4000);
    socket.onopen = () => socket.send(JSON.stringify({
      id: 1, method: 'Runtime.evaluate',
      params: { expression: 'document.body?.innerText || ""', returnByValue: true },
    }));
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id !== 1) return;
      clearTimeout(timeout);
      socket.close();
      resolveText(String(message.result?.result?.value || ''));
    };
    socket.onerror = () => { clearTimeout(timeout); reject(new Error('CDP connection failed')); };
  });
}
try {
  let found = false;
  for (let attempt = 0; attempt < 60 && child.exitCode === null; attempt++) {
    await delay(500);
    if (!port) continue;
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      for (const page of pages.filter(p => p.type === 'page' && p.webSocketDebuggerUrl)) {
        const text = await pageText(page.webSocketDebuggerUrl);
        if (/Welcome to\s+the new web|Choose Your Search Engine|Make Vesper yours/i.test(text)) found = true;
      }
      if (found) break;
    } catch { /* The renderer may still be starting. */ }
  }
  if (!found) throw new Error('Packaged app did not show first-run setup.');
  console.log('Packaged Vesper opened first-run setup with an isolated profile.');
} finally {
  if (child.exitCode === null) {
    const exited = new Promise(resolveExit => child.once('exit', resolveExit));
    child.kill();
    await Promise.race([exited, delay(5000)]);
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
