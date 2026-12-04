import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = Number(process.argv[2] ?? 4173);
const root = fileURLToPath(new URL('./dist/', import.meta.url));
const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let path;
  try {
    const { pathname } = new URL(request.url, `http://${host}:${port}`);
    path = resolve(root, `.${decodeURIComponent(pathname === '/' ? '/index.html' : pathname)}`);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }

  const insideRoot = relative(root, path);
  if (isAbsolute(insideRoot) || insideRoot === '..' || insideRoot.startsWith(`..${sep}`)) {
    response.writeHead(404).end('Not found');
    return;
  }

  try {
    const content = await readFile(path);
    response.writeHead(200, {
      'Cache-Control': 'no-cache',
      'Content-Type': types[extname(path)] ?? 'application/octet-stream',
      'Content-Length': content.length,
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    const missing = ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code);
    response.writeHead(missing ? 404 : 500).end(missing ? 'Not found' : 'Server error');
  }
}).listen(port, host, () => {
  console.log(`iVocab  http://${host}:${port}/`);
});
