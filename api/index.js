import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './server.js';
import { loadDBAsync } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SHARED_DIR = path.join(ROOT_DIR, 'shared');
const PUBLIC_ASSETS_DIR = path.join(ROOT_DIR, 'public-web', 'public');
const ADMIN_ASSETS_DIR = path.join(ROOT_DIR, 'admin-web', 'public');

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

function escapeAttr(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function serveStaticFile(baseDir, relPath, res) {
  const clean = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(baseDir, clean);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const data = fs.readFileSync(fullPath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  res.end(data);
}

function renderPublicHtml({ title, description, slug = '' }) {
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
  <div id="app" data-slug="${escapeAttr(slug)}" data-api-url="" data-admin-url="/admin">
    <div class="pub-loading"><div class="pub-spinner"></div></div>
  </div>
  <div id="modal-root"></div>
  <div id="toast-root"></div>
  <script type="module" src="/assets/app.js?v=7"></script>
</body>
</html>`;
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
  <link rel="stylesheet" href="/admin/assets/admin.css?v=7" />
</head>
<body>
  <div id="admin-root" data-api-url="" data-public-url=""></div>
  <div id="admin-modal"></div>
  <div id="admin-toast"></div>
  <script type="module" src="/admin/assets/admin.js?v=7"></script>
</body>
</html>`;
}

function renderEditorHtml() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>Link Me — Client Editor</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/shared/page.css?v=5" />
  <link rel="stylesheet" href="/assets/editor.css?v=5" />
</head>
<body>
  <div id="editor-root" data-api-url=""></div>
  <div id="toast-root"></div>
  <script type="module" src="/assets/editor.js?v=5"></script>
</body>
</html>`;
}

export default async function handler(req, res) {
  const urlObj = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  // 1. API & Uploads
  if (pathname.startsWith('/api/') || pathname.startsWith('/uploads/')) {
    return handleApiRequest(req, res);
  }

  // 2. Shared static modules
  if (pathname.startsWith('/shared/')) {
    return serveStaticFile(SHARED_DIR, pathname.slice('/shared/'.length), res);
  }

  // 3. Admin Studio static assets & page
  if (pathname.startsWith('/admin/assets/')) {
    return serveStaticFile(ADMIN_ASSETS_DIR, pathname.slice('/admin/assets/'.length), res);
  }
  if (pathname === '/admin' || pathname === '/admin/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(renderAdminHtml());
    return;
  }

  // 4. Public static assets
  if (pathname.startsWith('/assets/')) {
    return serveStaticFile(PUBLIC_ASSETS_DIR, pathname.slice('/assets/'.length), res);
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  // 5. Client Editor
  if (pathname === '/editor' || pathname === '/editor/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(renderEditorHtml());
    return;
  }

  // 6. Homepage
  if (pathname === '/' || pathname === '') {
    const html = renderPublicHtml({
      title: 'Link Me — Semua Link, Satu Tempat',
      description: 'Simple, cepat, dan rapi untuk semua bisnis Anda.',
      slug: ''
    });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  // 7. Business Link Me Slug Page (/:slug)
  const slug = decodeURIComponent(pathname.replace(/^\/+|\/+$/g, '').split('/')[0]);
  const db = await loadDBAsync();
  const site = (db.sites || []).find((s) => s.slug.toLowerCase() === slug.toLowerCase() && s.published !== false);
  const title = site ? `${site.name} — Link Me` : `${slug} — Link Me`;
  const description = site?.bio || 'Kunjungi semua link penting dalam satu halaman simple.';
  const html = renderPublicHtml({ title, description, slug });
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
}
