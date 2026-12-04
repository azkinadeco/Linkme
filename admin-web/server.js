import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SHARED_DIR = path.resolve(__dirname, '../shared');
const UPLOADS_DIR = path.resolve(__dirname, '../data/uploads');

const PORT = Number(process.env.ADMIN_PORT || 7200);
const API_URL = process.env.API_URL || 'http://localhost:7300';
const PUBLIC_URL = process.env.PUBLIC_URL || 'http://localhost:7100';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function serveStatic(filePath, res) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(filePath).pipe(res);
}

function renderAdminHtml() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0f172a" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <link rel="icon" type="image/jpeg" href="/shared/logo.jpg" />
  <link rel="apple-touch-icon" href="/shared/logo.jpg" />
  <title>Link Me Admin Studio</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/shared/page.css?v=7" />
  <link rel="stylesheet" href="/assets/admin.css?v=7" />
</head>
<body>
  <div id="admin-root" data-api-url="${API_URL}" data-public-url="${PUBLIC_URL}"></div>
  <div id="admin-modal"></div>
  <div id="admin-toast"></div>
  <script type="module" src="/assets/admin.js?v=7"></script>
</body>
</html>`;
}

export function startAdminServer(port = PORT) {
  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;

    if (pathname.startsWith('/uploads/')) {
      const safeName = path.basename(pathname.slice('/uploads/'.length));
      return serveStatic(path.join(UPLOADS_DIR, safeName), res);
    }

    if (pathname.startsWith('/shared/')) {
      const rel = path.normalize(pathname.slice('/shared/'.length)).replace(/^(\.\.(\/|\\|$))+/, '');
      return serveStatic(path.join(SHARED_DIR, rel), res);
    }

    if (pathname.startsWith('/assets/')) {
      const rel = path.normalize(pathname.slice('/assets/'.length)).replace(/^(\.\.(\/|\\|$))+/, '');
      return serveStatic(path.join(PUBLIC_DIR, rel), res);
    }

    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderAdminHtml());
  });

  server.listen(port, () => {
    console.log(`[Link Me Admin]  http://localhost:${port}`);
  });
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startAdminServer();
}
