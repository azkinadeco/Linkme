import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SHARED_DIR = path.resolve(__dirname, '../shared');
const UPLOADS_DIR = path.resolve(__dirname, '../data/uploads');

const PORT = Number(process.env.PUBLIC_PORT || 7100);
const API_URL = process.env.API_URL || 'http://localhost:7300';
const ADMIN_URL = process.env.ADMIN_URL || 'http://localhost:7200';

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

function escapeAttr(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHtmlShell({ title, description, slug = '' }) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#050712" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <link rel="icon" type="image/jpeg" href="/shared/logo.jpg" />
  <link rel="apple-touch-icon" href="/shared/logo.jpg" />
  <title>${escapeAttr(title)}</title>
  <meta name="description" content="${escapeAttr(description)}" />
  <meta property="og:title" content="${escapeAttr(title)}" />
  <meta property="og:description" content="${escapeAttr(description)}" />
  <meta property="og:type" content="website" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/shared/page.css?v=7" />
  <link rel="stylesheet" href="/assets/public.css?v=7" />
</head>
<body>
  <div id="app" data-slug="${escapeAttr(slug)}" data-api-url="${escapeAttr(API_URL)}" data-admin-url="${escapeAttr(ADMIN_URL)}">
    <div class="pub-loading">
      <div class="pub-spinner"></div>
    </div>
  </div>
  <div id="modal-root"></div>
  <div id="toast-root"></div>
  <script type="module" src="/assets/app.js?v=7"></script>
</body>
</html>`;
}

function renderClientEditorShell() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Link Me — Client Editor</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/shared/page.css?v=4" />
  <link rel="stylesheet" href="/assets/editor.css?v=4" />
</head>
<body>
  <div id="editor-root" data-api-url="${escapeAttr(API_URL)}"></div>
  <div id="toast-root"></div>
  <script type="module" src="/assets/editor.js?v=4"></script>
</body>
</html>`;
}

export function startPublicServer(port = PORT) {
  const server = http.createServer(async (req, res) => {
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

    if (pathname === '/editor' || pathname === '/editor/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(renderClientEditorShell());
      return;
    }

    if (pathname === '/' || pathname === '') {
      const html = renderHtmlShell({
        title: 'Link Me — Satu Link untuk Semua Bisnis Anda',
        description: 'Platform Link-in-Bio modern yang simple, cepat, dan multi-bisnis.',
        slug: ''
      });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    // Dynamic business slug page: /:slug
    const slug = decodeURIComponent(pathname.replace(/^\/+|\/+$/g, '').split('/')[0]);
    let title = `${slug} — Link Me`;
    let description = 'Kunjungi semua link penting dalam satu halaman simple.';
    try {
      const apiRes = await fetch(`${API_URL}/api/public/sites/${encodeURIComponent(slug)}`);
      if (apiRes.ok) {
        const { site } = await apiRes.json();
        title = `${site.name} — Link Me`;
        description = site.bio || description;
      }
    } catch {
      // Fallback to client fetch
    }

    const html = renderHtmlShell({ title, description, slug });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  server.listen(port, () => {
    console.log(`[Link Me Public] http://localhost:${port}`);
  });
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startPublicServer();
}
