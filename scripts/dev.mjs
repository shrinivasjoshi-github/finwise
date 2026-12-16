// Start Vite, then Electron pointed at the Vite dev server.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import electron from 'electron';

await import('./build-electron.mjs');
const server = await createServer();
await server.listen();
const url = server.resolvedUrls.local[0];
const child = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, VITE_DEV_SERVER_URL: url } });
child.on('exit', async () => {
  await server.close();
  process.exit(0);
});
