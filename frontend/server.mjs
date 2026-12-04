import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.INVENTORY_FRONTEND_PORT || 3001);
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:9090';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function resolveFile(urlPath) {
  const clean = urlPath.split('?')[0];
  if (clean === '/' || clean === '/index.html') return path.join(__dirname, 'public', 'index.html');
  if (clean.startsWith('/src/')) return path.join(__dirname, clean);
  return path.join(__dirname, 'public', clean);
}

http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/config.json') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ gatewayUrl: GATEWAY_URL }));
    return;
  }

  const resolved = path.resolve(resolveFile(urlPath));
  if (!resolved.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  });
}).listen(PORT, () => {
  console.log(`Inventory Management Frontend running at http://localhost:${PORT} (Gateway -> ${GATEWAY_URL})`);
});
