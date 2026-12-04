import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDB, loadDBAsync, saveDBAsync, getStorageStatus, hashPassword, verifyPassword, createId, slugify } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_UPLOADS_DIR = path.resolve(__dirname, '../data/uploads');
const UPLOADS_DIR = process.env.VERCEL ? '/tmp/linkme-data/uploads' : BUNDLED_UPLOADS_DIR;
const PORT = Number(process.env.API_PORT || 7300);

const IMG_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
};

const EXT_FROM_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

// Active SSE streams for client editors keyed by token
const sseClients = new Set();

function revokeTokenStreams(tokenValue) {
  for (const client of sseClients) {
    if (client.token === tokenValue) {
      try {
        client.res.write(`event: revoked\ndata: ${JSON.stringify({ reason: 'Token telah dihapus oleh Admin.' })}\n\n`);
        client.res.end();
      } catch {
        // Ignore already-closed stream
      }
      sseClients.delete(client);
    }
  }
}

function saveUploadedImage(body, req, port) {
  const dataUrl = String(body.dataUrl || '');
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return { error: 'Format gambar tidak valid. Gunakan JPG, PNG, WebP, atau GIF.' };
  const mime = match[1].toLowerCase();
  const ext = EXT_FROM_MIME[mime];
  if (!ext) return { error: 'Tipe gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.' };
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) return { error: 'Ukuran gambar maksimal 8MB.' };
  if (process.env.VERCEL) {
    return { url: dataUrl };
  }
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const fileName = `${createId('img')}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, fileName), buf);
  const host = req.headers.host || `localhost:${port}`;
  return { url: `http://${host}/uploads/${fileName}` };
}

function requireClientToken(req, res, db) {
  const auth = req.headers.authorization || '';
  const tokenVal = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const rec = (db.tokens || []).find((t) => t.token === tokenVal);
  if (!rec) {
    sendJson(res, 401, { error: 'Akses token tidak valid atau telah dihapus oleh Admin.', revoked: true });
    return null;
  }
  const site = db.sites.find((s) => s.id === rec.siteId);
  if (!site) {
    sendJson(res, 404, { error: 'Site untuk token ini tidak ditemukan.', revoked: true });
    return null;
  }
  return { rec, site };
}

function signToken(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 12 * 1024 * 1024) {
        reject(new Error('Ukuran file terlalu besar (maks 10MB).'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function detectDevice(ua = '') {
  const s = ua.toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(s)) return 'tablet';
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/.test(s)) return 'mobile';
  return 'desktop';
}

function cleanReferrer(ref = '') {
  if (!ref) return 'direct';
  try {
    const u = new URL(ref);
    return u.hostname.replace(/^www\./, '') || 'direct';
  } catch {
    return 'direct';
  }
}

function requireAuth(req, res, db) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const payload = verifyToken(token, db.meta.tokenSecret);
  if (!payload) {
    sendJson(res, 401, { error: 'Unauthorized. Silakan login terlebih dahulu.' });
    return null;
  }
  return payload;
}

function computeSiteAnalytics(db, site, days = 14) {
  const cutoff = Date.now() - days * 86400000;
  const siteEvents = db.events.filter((e) => e.siteId === site.id && Date.parse(e.ts) >= cutoff);

  let totalViews = 0;
  let totalClicks = 0;
  const dailyMap = new Map();
  const blockClicks = new Map();
  const devices = { mobile: 0, desktop: 0, tablet: 0 };
  const referrers = new Map();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, views: 0, clicks: 0 });
  }

  for (const ev of siteEvents) {
    const dayKey = ev.ts.slice(0, 10);
    const bucket = dailyMap.get(dayKey);
    if (ev.type === 'view') {
      totalViews++;
      if (bucket) bucket.views++;
      devices[ev.device] = (devices[ev.device] || 0) + 1;
      const ref = ev.referrer || 'direct';
      referrers.set(ref, (referrers.get(ref) || 0) + 1);
    } else if (ev.type === 'click') {
      totalClicks++;
      if (bucket) bucket.clicks++;
      if (ev.blockId) {
        blockClicks.set(ev.blockId, (blockClicks.get(ev.blockId) || 0) + 1);
      }
    }
  }

  const ctr = totalViews > 0 ? Number(((totalClicks / totalViews) * 100).toFixed(1)) : 0;

  const topBlocks = (site.blocks || [])
    .filter((b) => b.type !== 'header')
    .map((b) => ({
      id: b.id,
      title: b.title || 'Untitled',
      type: b.type || 'link',
      clicks: blockClicks.get(b.id) || 0
    }))
    .sort((a, b) => b.clicks - a.clicks);

  const topReferrers = Array.from(referrers.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const leadsCount = db.leads.filter((l) => l.siteId === site.id).length;

  return {
    days,
    totalViews,
    totalClicks,
    ctr,
    leadsCount,
    daily: Array.from(dailyMap.values()),
    topBlocks,
    devices,
    topReferrers
  };
}

export async function handleApiRequest(req, res, port = PORT) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    });
    res.end();
    return;
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;
  const method = req.method;
  const db = await loadDBAsync(method !== 'GET');

  try {
      // Serve uploaded images (checks runtime dir first, then bundled data/uploads)
      if (method === 'GET' && pathname.startsWith('/uploads/')) {
        const safeName = path.basename(pathname.slice('/uploads/'.length));
        let filePath = path.join(UPLOADS_DIR, safeName);
        if (!fs.existsSync(filePath) && fs.existsSync(path.join(BUNDLED_UPLOADS_DIR, safeName))) {
          filePath = path.join(BUNDLED_UPLOADS_DIR, safeName);
        }
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Not Found');
        }
        const ext = path.extname(safeName).toLowerCase();
        res.writeHead(200, {
          'Content-Type': IMG_MIME[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=31536000'
        });
        return fs.createReadStream(filePath).pipe(res);
      }

      // Health check
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'link-me-api', sites: db.sites.length, storage: getStorageStatus() });
      }

      // ================= AUTH =================
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readBody(req);
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        if (username !== db.admin.username || !verifyPassword(password, db.admin.passwordHash)) {
          return sendJson(res, 401, { error: 'Username atau password salah.' });
        }
        const token = signToken(
          { sub: db.admin.username, name: db.admin.displayName, exp: Date.now() + 7 * 86400000 },
          db.meta.tokenSecret
        );
        return sendJson(res, 200, {
          token,
          user: { username: db.admin.username, displayName: db.admin.displayName }
        });
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = requireAuth(req, res, db);
        if (!user) return;
        return sendJson(res, 200, {
          user: { username: db.admin.username, displayName: db.admin.displayName }
        });
      }

      if (method === 'POST' && pathname === '/api/auth/change-password') {
        const user = requireAuth(req, res, db);
        if (!user) return;
        const body = await readBody(req);
        if (!verifyPassword(String(body.currentPassword || ''), db.admin.passwordHash)) {
          return sendJson(res, 400, { error: 'Password saat ini salah.' });
        }
        const nextPass = String(body.newPassword || '');
        if (nextPass.length < 6) {
          return sendJson(res, 400, { error: 'Password baru minimal 6 karakter.' });
        }
        db.admin.passwordHash = hashPassword(nextPass);
        if (body.displayName) db.admin.displayName = String(body.displayName).trim();
        await saveDBAsync(db);
        return sendJson(res, 200, { ok: true });
      }

      // ================= PUBLIC API =================
      if (method === 'GET' && pathname === '/api/public/sites') {
        const published = db.sites.filter((s) => s.published !== false);
        const list = published.map((s) => ({
          id: s.id,
          slug: s.slug,
          name: s.name,
          bio: s.bio,
          category: s.category,
          verified: s.verified,
          statusText: s.statusText,
          avatarUrl: s.avatarUrl,
          avatarEmoji: s.avatarEmoji,
          theme: s.theme,
          linksCount: (s.blocks || []).filter((b) => b.active !== false && b.type !== 'header').length
        }));
        const pubIds = new Set(published.map((s) => s.id));
        const realEvents = (db.events || []).filter((e) => pubIds.has(e.siteId));
        const stats = {
          totalSites: list.length,
          totalLinks: list.reduce((sum, s) => sum + s.linksCount, 0),
          totalViews: realEvents.filter((e) => e.type === 'view').length,
          totalClicks: realEvents.filter((e) => e.type === 'click').length
        };
        return sendJson(res, 200, { sites: list, stats });
      }

      const publicSiteMatch = pathname.match(/^\/api\/public\/sites\/([^/]+)$/);
      if (method === 'GET' && publicSiteMatch) {
        const slug = decodeURIComponent(publicSiteMatch[1]).toLowerCase();
        const site = db.sites.find((s) => s.slug.toLowerCase() === slug && s.published !== false);
        if (!site) return sendJson(res, 404, { error: 'Halaman Link Me tidak ditemukan.' });
        return sendJson(res, 200, { site });
      }

      const publicTrackMatch = pathname.match(/^\/api\/public\/sites\/([^/]+)\/track$/);
      if (method === 'POST' && publicTrackMatch) {
        const slug = decodeURIComponent(publicTrackMatch[1]).toLowerCase();
        const site = db.sites.find((s) => s.slug.toLowerCase() === slug);
        if (!site) return sendJson(res, 404, { error: 'Site not found' });
        const body = await readBody(req);
        const type = body.type === 'click' ? 'click' : 'view';
        db.events.push({
          id: createId('ev'),
          siteId: site.id,
          type,
          blockId: body.blockId || null,
          device: detectDevice(req.headers['user-agent'] || ''),
          referrer: cleanReferrer(body.referrer || req.headers.referer || ''),
          ts: new Date().toISOString()
        });
        // Keep events capped at 25,000 for snappy JSON storage
        if (db.events.length > 25000) {
          db.events = db.events.slice(-25000);
        }
        await saveDBAsync(db);
        return sendJson(res, 200, { ok: true });
      }

      const publicLeadMatch = pathname.match(/^\/api\/public\/sites\/([^/]+)\/leads$/);
      if (method === 'POST' && publicLeadMatch) {
        const slug = decodeURIComponent(publicLeadMatch[1]).toLowerCase();
        const site = db.sites.find((s) => s.slug.toLowerCase() === slug);
        if (!site) return sendJson(res, 404, { error: 'Site not found' });
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        const contact = String(body.contact || '').trim();
        if (!name || !contact) {
          return sendJson(res, 400, { error: 'Nama dan kontak wajib diisi.' });
        }
        const lead = {
          id: createId('lead'),
          siteId: site.id,
          blockId: body.blockId || null,
          name,
          contact,
          note: String(body.note || '').trim(),
          createdAt: new Date().toISOString()
        };
        db.leads.unshift(lead);
        await saveDBAsync(db);
        return sendJson(res, 201, { ok: true, lead });
      }

      // ================= CLIENT TOKEN EDITOR API =================
      if (method === 'GET' && pathname === '/api/client/events') {
        const tokenVal = (urlObj.searchParams.get('token') || '').trim();
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*'
        });
        const exists = (db.tokens || []).some((t) => t.token === tokenVal);
        if (!exists) {
          res.write(`event: revoked\ndata: ${JSON.stringify({ reason: 'Token tidak valid atau telah dihapus.' })}\n\n`);
          return res.end();
        }
        res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
        const client = { res, token: tokenVal };
        sseClients.add(client);
        const ping = setInterval(() => {
          try {
            res.write(': keepalive\n\n');
          } catch {
            clearInterval(ping);
            sseClients.delete(client);
          }
        }, 20000);
        req.on('close', () => {
          clearInterval(ping);
          sseClients.delete(client);
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/client/session') {
        const ctx = requireClientToken(req, res, db);
        if (!ctx) return;
        ctx.rec.lastUsedAt = new Date().toISOString();
        await saveDBAsync(db);
        return sendJson(res, 200, {
          valid: true,
          tokenInfo: { id: ctx.rec.id, label: ctx.rec.label, siteId: ctx.rec.siteId },
          site: ctx.site
        });
      }

      if (method === 'POST' && pathname === '/api/client/upload') {
        const ctx = requireClientToken(req, res, db);
        if (!ctx) return;
        const body = await readBody(req);
        const saved = saveUploadedImage(body, req, port);
        if (saved.error) return sendJson(res, 400, { error: saved.error });
        return sendJson(res, 201, { ok: true, url: saved.url });
      }

      if (method === 'PUT' && pathname === '/api/client/site') {
        const ctx = requireClientToken(req, res, db);
        if (!ctx) return;
        const body = await readBody(req);
        const idx = db.sites.findIndex((s) => s.id === ctx.site.id);
        if (idx === -1) return sendJson(res, 404, { error: 'Site tidak ditemukan.' });
        const current = db.sites[idx];
        const updated = {
          ...current,
          name: body.name !== undefined ? String(body.name).trim() : current.name,
          bio: body.bio !== undefined ? String(body.bio) : current.bio,
          category: body.category !== undefined ? String(body.category) : current.category,
          statusText: body.statusText !== undefined ? String(body.statusText) : current.statusText,
          avatarEmoji: body.avatarEmoji !== undefined ? String(body.avatarEmoji) : current.avatarEmoji,
          avatarUrl: body.avatarUrl !== undefined ? String(body.avatarUrl) : current.avatarUrl,
          theme: body.theme !== undefined ? body.theme : current.theme,
          socials: Array.isArray(body.socials) ? body.socials : current.socials,
          blocks: Array.isArray(body.blocks)
            ? body.blocks.map((b, i) => ({ ...b, id: b.id || createId('blk'), order: i }))
            : current.blocks,
          updatedAt: new Date().toISOString()
        };
        db.sites[idx] = updated;
        ctx.rec.lastUsedAt = new Date().toISOString();
        await saveDBAsync(db);
        return sendJson(res, 200, { site: updated });
      }

      // ================= ADMIN API =================
      if (pathname.startsWith('/api/admin/')) {
        const user = requireAuth(req, res, db);
        if (!user) return;

        if (method === 'POST' && pathname === '/api/admin/upload') {
          const body = await readBody(req);
          const saved = saveUploadedImage(body, req, port);
          if (saved.error) return sendJson(res, 400, { error: saved.error });
          return sendJson(res, 201, { ok: true, url: saved.url });
        }

        if (method === 'GET' && pathname === '/api/admin/overview') {
          let totalViews = 0;
          let totalClicks = 0;
          const siteSummaries = db.sites.map((s) => {
            const stats = computeSiteAnalytics(db, s, 30);
            totalViews += stats.totalViews;
            totalClicks += stats.totalClicks;
            return {
              id: s.id,
              slug: s.slug,
              name: s.name,
              category: s.category,
              published: s.published !== false,
              verified: Boolean(s.verified),
              avatarUrl: s.avatarUrl,
              avatarEmoji: s.avatarEmoji,
              theme: s.theme,
              linksCount: (s.blocks || []).filter((b) => b.type !== 'header').length,
              views: stats.totalViews,
              clicks: stats.totalClicks,
              ctr: stats.ctr,
              leadsCount: stats.leadsCount,
              updatedAt: s.updatedAt
            };
          });
          const overallCtr = totalViews > 0 ? Number(((totalClicks / totalViews) * 100).toFixed(1)) : 0;
          return sendJson(res, 200, {
            storage: getStorageStatus(),
            totals: {
              sites: db.sites.length,
              publishedSites: db.sites.filter((s) => s.published !== false).length,
              views: totalViews,
              clicks: totalClicks,
              ctr: overallCtr,
              leads: db.leads.length
            },
            sites: siteSummaries
          });
        }

        if (method === 'GET' && pathname === '/api/admin/sites') {
          return sendJson(res, 200, { sites: db.sites });
        }

        if (method === 'POST' && pathname === '/api/admin/sites') {
          const body = await readBody(req);
          const name = String(body.name || 'Bisnis Baru').trim();
          let slug = slugify(body.slug || name);
          if (db.sites.some((s) => s.slug.toLowerCase() === slug)) {
            slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
          }
          const now = new Date().toISOString();
          const newSite = {
            id: createId('site'),
            slug,
            name,
            bio: String(body.bio || 'Selamat datang di halaman Link Me resmi kami.').trim(),
            category: String(body.category || 'Business').trim(),
            statusText: String(body.statusText || 'Open Now').trim(),
            verified: Boolean(body.verified ?? true),
            published: Boolean(body.published ?? true),
            showBranding: true,
            avatarEmoji: String(body.avatarEmoji || '🚀'),
            avatarUrl: String(body.avatarUrl || ''),
            theme: body.theme || { preset: 'minimal-light' },
            socials: Array.isArray(body.socials) ? body.socials : [],
            blocks: Array.isArray(body.blocks)
              ? body.blocks
              : [
                  {
                    id: createId('blk'),
                    type: 'link',
                    title: 'Kunjungi Website Kami',
                    subtitle: 'Info produk dan layanan lengkap',
                    url: 'https://example.com',
                    icon: '🌐',
                    active: true,
                    order: 0
                  },
                  {
                    id: createId('blk'),
                    type: 'whatsapp',
                    title: 'Hubungi via WhatsApp',
                    subtitle: 'Fast response setiap hari',
                    phone: '6281234567890',
                    message: `Halo ${name}, saya ingin bertanya.`,
                    active: true,
                    order: 1
                  }
                ],
            createdAt: now,
            updatedAt: now
          };
          db.sites.unshift(newSite);
          await saveDBAsync(db);
          return sendJson(res, 201, { site: newSite });
        }

        const adminSiteMatch = pathname.match(/^\/api\/admin\/sites\/([^/]+)$/);
        if (adminSiteMatch) {
          const id = decodeURIComponent(adminSiteMatch[1]);
          const idx = db.sites.findIndex((s) => s.id === id);
          if (idx === -1) return sendJson(res, 404, { error: 'Site tidak ditemukan.' });

          if (method === 'GET') {
            return sendJson(res, 200, { site: db.sites[idx] });
          }

          if (method === 'PUT') {
            const body = await readBody(req);
            const current = db.sites[idx];
            let nextSlug = current.slug;
            if (body.slug && body.slug !== current.slug) {
              const candidate = slugify(body.slug);
              if (db.sites.some((s) => s.id !== id && s.slug.toLowerCase() === candidate)) {
                return sendJson(res, 409, { error: `Slug "${candidate}" sudah dipakai bisnis lain.` });
              }
              nextSlug = candidate;
            }
            const updated = {
              ...current,
              name: body.name !== undefined ? String(body.name).trim() : current.name,
              slug: nextSlug,
              bio: body.bio !== undefined ? String(body.bio) : current.bio,
              category: body.category !== undefined ? String(body.category) : current.category,
              statusText: body.statusText !== undefined ? String(body.statusText) : current.statusText,
              verified: body.verified !== undefined ? Boolean(body.verified) : current.verified,
              published: body.published !== undefined ? Boolean(body.published) : current.published,
              showBranding: body.showBranding !== undefined ? Boolean(body.showBranding) : current.showBranding,
              avatarEmoji: body.avatarEmoji !== undefined ? String(body.avatarEmoji) : current.avatarEmoji,
              avatarUrl: body.avatarUrl !== undefined ? String(body.avatarUrl) : current.avatarUrl,
              theme: body.theme !== undefined ? body.theme : current.theme,
              socials: Array.isArray(body.socials) ? body.socials : current.socials,
              blocks: Array.isArray(body.blocks)
                ? body.blocks.map((b, i) => ({ ...b, id: b.id || createId('blk'), order: i }))
                : current.blocks,
              updatedAt: new Date().toISOString()
            };
            db.sites[idx] = updated;
            await saveDBAsync(db);
            return sendJson(res, 200, { site: updated });
          }

          if (method === 'DELETE') {
            db.sites.splice(idx, 1);
            db.events = db.events.filter((e) => e.siteId !== id);
            db.leads = db.leads.filter((l) => l.siteId !== id);
            const removedTokens = (db.tokens || []).filter((t) => t.siteId === id);
            db.tokens = (db.tokens || []).filter((t) => t.siteId !== id);
            await saveDBAsync(db);
            for (const t of removedTokens) revokeTokenStreams(t.token);
            return sendJson(res, 200, { ok: true });
          }
        }

        const dupMatch = pathname.match(/^\/api\/admin\/sites\/([^/]+)\/duplicate$/);
        if (method === 'POST' && dupMatch) {
          const id = decodeURIComponent(dupMatch[1]);
          const orig = db.sites.find((s) => s.id === id);
          if (!orig) return sendJson(res, 404, { error: 'Site tidak ditemukan.' });
          const now = new Date().toISOString();
          const copySlug = slugify(`${orig.slug}-copy-${crypto.randomBytes(2).toString('hex')}`);
          const clone = {
            ...structuredClone(orig),
            id: createId('site'),
            slug: copySlug,
            name: `${orig.name} (Copy)`,
            blocks: (orig.blocks || []).map((b, i) => ({ ...structuredClone(b), id: createId('blk'), order: i })),
            createdAt: now,
            updatedAt: now
          };
          db.sites.unshift(clone);
          await saveDBAsync(db);
          return sendJson(res, 201, { site: clone });
        }

        const analyticsMatch = pathname.match(/^\/api\/admin\/sites\/([^/]+)\/analytics$/);
        if (analyticsMatch) {
          const id = decodeURIComponent(analyticsMatch[1]);
          const site = db.sites.find((s) => s.id === id);
          if (!site) return sendJson(res, 404, { error: 'Site tidak ditemukan.' });
          if (method === 'GET') {
            const days = Math.min(90, Math.max(1, Number(urlObj.searchParams.get('days') || 14)));
            return sendJson(res, 200, { analytics: computeSiteAnalytics(db, site, days) });
          }
          if (method === 'DELETE') {
            db.events = db.events.filter((e) => e.siteId !== id);
            await saveDBAsync(db);
            return sendJson(res, 200, { ok: true });
          }
        }

        const leadsMatch = pathname.match(/^\/api\/admin\/sites\/([^/]+)\/leads$/);
        if (method === 'GET' && leadsMatch) {
          const id = decodeURIComponent(leadsMatch[1]);
          const leads = db.leads.filter((l) => l.siteId === id);
          return sendJson(res, 200, { leads });
        }

        const leadDelMatch = pathname.match(/^\/api\/admin\/leads\/([^/]+)$/);
        if (method === 'DELETE' && leadDelMatch) {
          const leadId = decodeURIComponent(leadDelMatch[1]);
          db.leads = db.leads.filter((l) => l.id !== leadId);
          await saveDBAsync(db);
          return sendJson(res, 200, { ok: true });
        }

        // Access Token Management (Admin)
        if (method === 'GET' && pathname === '/api/admin/tokens') {
          const siteMap = new Map(db.sites.map((s) => [s.id, s]));
          const list = (db.tokens || []).map((t) => {
            const s = siteMap.get(t.siteId);
            return {
              ...t,
              siteName: s?.name || '(Site Dihapus)',
              siteSlug: s?.slug || ''
            };
          });
          return sendJson(res, 200, { tokens: list });
        }

        if (method === 'POST' && pathname === '/api/admin/tokens') {
          const body = await readBody(req);
          const siteId = String(body.siteId || '').trim();
          const site = db.sites.find((s) => s.id === siteId);
          if (!site) return sendJson(res, 400, { error: 'Pilih bisnis / site yang valid.' });
          const label = String(body.label || `Editor ${site.name}`).trim();
          const tokenRec = {
            id: createId('tok'),
            token: `lm_live_${crypto.randomBytes(12).toString('hex')}`,
            label,
            siteId: site.id,
            createdAt: new Date().toISOString(),
            lastUsedAt: null
          };
          db.tokens = db.tokens || [];
          db.tokens.unshift(tokenRec);
          await saveDBAsync(db);
          return sendJson(res, 201, {
            token: { ...tokenRec, siteName: site.name, siteSlug: site.slug }
          });
        }

        const tokDelMatch = pathname.match(/^\/api\/admin\/tokens\/([^/]+)$/);
        if (method === 'DELETE' && tokDelMatch) {
          const tokId = decodeURIComponent(tokDelMatch[1]);
          const found = (db.tokens || []).find((t) => t.id === tokId);
          if (!found) return sendJson(res, 404, { error: 'Token tidak ditemukan.' });
          db.tokens = db.tokens.filter((t) => t.id !== tokId);
          await saveDBAsync(db);
          // Immediately kick out & auto-refresh any active client editor using this token!
          revokeTokenStreams(found.token);
          return sendJson(res, 200, { ok: true, revoked: true });
        }

        if (method === 'GET' && pathname === '/api/admin/export') {
          return sendJson(res, 200, {
            exportedAt: new Date().toISOString(),
            sites: db.sites,
            leads: db.leads
          });
        }

        if (method === 'POST' && pathname === '/api/admin/import') {
          const body = await readBody(req);
          const incoming = Array.isArray(body.sites) ? body.sites : body.site ? [body.site] : [];
          if (!incoming.length) return sendJson(res, 400, { error: 'Format JSON import tidak valid.' });
          const imported = [];
          const now = new Date().toISOString();
          for (const raw of incoming) {
            let slug = slugify(raw.slug || raw.name || 'imported-site');
            if (db.sites.some((s) => s.slug.toLowerCase() === slug)) {
              slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
            }
            const site = {
              id: createId('site'),
              slug,
              name: String(raw.name || 'Imported Site'),
              bio: String(raw.bio || ''),
              category: String(raw.category || 'Business'),
              statusText: String(raw.statusText || ''),
              verified: Boolean(raw.verified),
              published: raw.published !== false,
              showBranding: raw.showBranding !== false,
              avatarEmoji: String(raw.avatarEmoji || '🔗'),
              avatarUrl: String(raw.avatarUrl || ''),
              theme: raw.theme || { preset: 'minimal-light' },
              socials: Array.isArray(raw.socials) ? raw.socials : [],
              blocks: Array.isArray(raw.blocks)
                ? raw.blocks.map((b, i) => ({ ...b, id: createId('blk'), order: i }))
                : [],
              createdAt: now,
              updatedAt: now
            };
            db.sites.unshift(site);
            imported.push(site);
          }
          await saveDBAsync(db);
          return sendJson(res, 201, { ok: true, importedCount: imported.length, sites: imported });
        }
      }

      sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
}

export function startApiServer(port = PORT) {
  loadDB();
  const server = http.createServer((req, res) => handleApiRequest(req, res, port));
  server.listen(port, () => {
    console.log(`[Link Me API]    http://localhost:${port}`);
  });
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startApiServer();
}
