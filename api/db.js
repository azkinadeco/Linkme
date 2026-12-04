import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_DB_PATH = path.resolve(__dirname, '../data/db.json');
const DATA_DIR = process.env.VERCEL ? '/tmp/linkme-data' : path.resolve(__dirname, '../data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function slugify(input = '') {
  return String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || `site-${crypto.randomBytes(3).toString('hex')}`;
}

function generateSeedEvents(siteId, blockIds) {
  const events = [];
  const now = Date.now();
  const referrers = ['instagram.com', 'tiktok.com', 'google.com', 'direct', 'whatsapp.com'];
  const devices = ['mobile', 'mobile', 'mobile', 'desktop', 'tablet'];

  for (let dayOffset = 13; dayOffset >= 0; dayOffset--) {
    const dayBase = now - dayOffset * 86400000;
    const viewsCount = 14 + Math.floor(((14 - dayOffset) * 2.1) + (siteId.length % 7));
    for (let i = 0; i < viewsCount; i++) {
      const ts = new Date(dayBase - Math.floor(Math.random() * 43200000)).toISOString();
      const device = devices[(i + dayOffset) % devices.length];
      const referrer = referrers[(i * 3 + dayOffset) % referrers.length];
      events.push({ id: createId('ev'), siteId, type: 'view', blockId: null, device, referrer, ts });
      if (i % 2 === 0 && blockIds.length > 0) {
        const blockId = blockIds[(i + dayOffset) % blockIds.length];
        events.push({ id: createId('ev'), siteId, type: 'click', blockId, device, referrer, ts });
      }
    }
  }
  return events;
}

function createSeedData() {
  const secret = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();

  const site1Blocks = [
    { id: 'blk_ks_1', type: 'header', title: 'Menu & Pemesanan', active: true, order: 0 },
    {
      id: 'blk_ks_2',
      type: 'featured',
      title: 'Seasonal Blend: Gayo Honey Process',
      subtitle: 'Single origin terbatas — diskon 20% minggu ini',
      url: 'https://kopisenja.example.com/gayo-honey',
      imageUrl: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80',
      badge: 'LIMITED',
      active: true,
      order: 1
    },
    {
      id: 'blk_ks_3',
      type: 'whatsapp',
      title: 'Order Kopi via WhatsApp',
      subtitle: 'Kirim instan area Jakarta & Bandung (08.00 - 22.00)',
      phone: '6281234567890',
      message: 'Halo Kopi Senja! Saya mau pesan kopi dong ☕',
      badge: 'FAST',
      highlight: true,
      active: true,
      order: 2
    },
    {
      id: 'blk_ks_4',
      type: 'link',
      title: 'Lihat Daftar Menu Lengkap',
      subtitle: 'Espresso, Manual Brew, Non-Coffee & Pastry',
      url: 'https://kopisenja.example.com/menu',
      icon: '☕',
      active: true,
      order: 3
    },
    {
      id: 'blk_ks_5',
      type: 'link',
      title: 'Lokasi Outlet & Reservasi Meja',
      subtitle: 'Jl. Kemang Raya No. 42, Jakarta Selatan',
      url: 'https://maps.google.com/?q=Kemang+Jakarta',
      icon: '📍',
      active: true,
      order: 4
    },
    { id: 'blk_ks_6', type: 'header', title: 'Member Club', active: true, order: 5 },
    {
      id: 'blk_ks_7',
      type: 'lead_form',
      title: 'Daftar Member Gratis Voucher 25%',
      subtitle: 'Masukkan kontakmu, voucher langsung kami kirim!',
      buttonText: 'Klaim Voucher 25%',
      active: true,
      order: 6
    }
  ];

  const site2Blocks = [
    {
      id: 'blk_as_1',
      type: 'featured',
      title: 'Showreel & Portfolio 2026',
      subtitle: 'Brand identity, UI/UX, dan web development untuk 40+ brand',
      url: 'https://aurastudio.example.com/work',
      imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=900&q=80',
      badge: 'NEW',
      active: true,
      order: 0
    },
    {
      id: 'blk_as_2',
      type: 'link',
      title: 'Book Free 30-Min Discovery Call',
      subtitle: 'Diskusi kebutuhan branding & website bisnismu',
      url: 'https://cal.com/aurastudio',
      icon: '🗓️',
      badge: 'POPULAR',
      highlight: true,
      active: true,
      order: 1
    },
    {
      id: 'blk_as_3',
      type: 'link',
      title: 'Download Rate Card & Company Profile',
      subtitle: 'PDF Lengkap — Estimasi timeline & harga paket',
      url: 'https://aurastudio.example.com/ratecard',
      icon: '📄',
      active: true,
      order: 2
    },
    {
      id: 'blk_as_4',
      type: 'whatsapp',
      title: 'Konsultasi Cepat via WhatsApp',
      subtitle: 'Langsung terhubung dengan Creative Director kami',
      phone: '628119876543',
      message: 'Halo Aura Studio, saya tertarik diskusi project branding/web.',
      active: true,
      order: 3
    }
  ];

  const site3Blocks = [
    { id: 'blk_ls_1', type: 'header', title: 'Official Store', active: true, order: 0 },
    {
      id: 'blk_ls_2',
      type: 'link',
      title: 'Shopee Mall Official — Gratis Ongkir',
      subtitle: 'Flash sale serum & sunscreen s/d 45%',
      url: 'https://shopee.co.id',
      icon: '🛍️',
      badge: 'PROMO',
      highlight: true,
      active: true,
      order: 1
    },
    {
      id: 'blk_ls_3',
      type: 'link',
      title: 'Tokopedia Official Store',
      subtitle: 'Cashback & pengiriman same-day',
      url: 'https://tokopedia.com',
      icon: '💚',
      active: true,
      order: 2
    },
    {
      id: 'blk_ls_4',
      type: 'link',
      title: 'TikTok Shop — Live Voucher',
      subtitle: 'Join live tiap jam 19.00 WIB untuk ekstra diskon',
      url: 'https://tiktok.com',
      icon: '✨',
      active: true,
      order: 3
    },
    {
      id: 'blk_ls_5',
      type: 'whatsapp',
      title: 'Konsultasi Jenis Kulit Gratis',
      subtitle: 'Chat Beauty Advisor Lumina Skin sekarang',
      phone: '628561234567',
      message: 'Halo Lumina Skin, aku mau konsultasi skincare dong ✨',
      active: true,
      order: 4
    }
  ];

  const sites = [
    {
      id: 'site_kopi_senja',
      slug: 'kopi-senja',
      name: 'Kopi Senja Roastery',
      bio: 'Artisan coffee roastery & cozy space di Jakarta Selatan. Freshly roasted setiap minggu.',
      category: 'Food & Beverage',
      statusText: 'Buka Hari Ini • 08:00 - 22:00',
      verified: true,
      published: true,
      showBranding: true,
      avatarEmoji: '☕',
      avatarUrl: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=300&q=80',
      theme: { preset: 'warm-paper' },
      socials: [
        { platform: 'instagram', url: 'https://instagram.com/kopisenja' },
        { platform: 'tiktok', url: 'https://tiktok.com/@kopisenja' },
        { platform: 'whatsapp', url: 'https://wa.me/6281234567890' },
        { platform: 'maps', url: 'https://maps.google.com/?q=Kemang+Jakarta' }
      ],
      blocks: site1Blocks,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'site_aura_studio',
      slug: 'aura-studio',
      name: 'Aura Creative Studio',
      bio: 'Digital branding, product design & high-converting web studio untuk startup dan bisnis modern.',
      category: 'Creative Agency',
      statusText: 'Accepting Q4 Projects',
      verified: true,
      published: true,
      showBranding: true,
      avatarEmoji: '✦',
      avatarUrl: '',
      theme: { preset: 'midnight-obsidian' },
      socials: [
        { platform: 'instagram', url: 'https://instagram.com/aurastudio' },
        { platform: 'linkedin', url: 'https://linkedin.com' },
        { platform: 'website', url: 'https://aurastudio.example.com' },
        { platform: 'email', url: 'mailto:hello@aurastudio.example.com' }
      ],
      blocks: site2Blocks,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'site_lumina_skin',
      slug: 'lumina-skin',
      name: 'Lumina Skin Official',
      bio: 'Gentle, dermatologist-tested skincare untuk kulit sehat bercahaya. BPOM Certified.',
      category: 'Beauty & Skincare',
      statusText: 'Flash Sale Aktif ✨',
      verified: true,
      published: true,
      showBranding: true,
      avatarEmoji: '🌸',
      avatarUrl: '',
      theme: { preset: 'soft-pastel' },
      socials: [
        { platform: 'instagram', url: 'https://instagram.com/luminaskin' },
        { platform: 'tiktok', url: 'https://tiktok.com/@luminaskin' },
        { platform: 'shopee', url: 'https://shopee.co.id' },
        { platform: 'tokopedia', url: 'https://tokopedia.com' }
      ],
      blocks: site3Blocks,
      createdAt: now,
      updatedAt: now
    }
  ];

  const events = [];

  const leads = [
    {
      id: createId('lead'),
      siteId: 'site_kopi_senja',
      blockId: 'blk_ks_7',
      name: 'Rina Kusuma',
      contact: '081299887766',
      note: 'Mau klaim voucher member untuk kunjungan weekend ini!',
      createdAt: new Date(Date.now() - 3600000 * 5).toISOString()
    },
    {
      id: createId('lead'),
      siteId: 'site_kopi_senja',
      blockId: 'blk_ks_7',
      name: 'Budi Santoso',
      contact: 'budi@example.com',
      note: 'Tertarik info biji kopi wholesale untuk kafe.',
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString()
    }
  ];

  return {
    meta: {
      version: 1,
      tokenSecret: secret,
      createdAt: now
    },
    admin: {
      username: 'admin',
      passwordHash: hashPassword('admin123'),
      displayName: 'Owner Link Me'
    },
    sites,
    events,
    leads,
    tokens: [
      {
        id: 'tok_demo_kopi',
        token: 'lm_live_kopisenja2026demo',
        label: 'Demo Client Editor — Kopi Senja',
        siteId: 'site_kopi_senja',
        createdAt: now,
        lastUsedAt: null
      }
    ]
  };
}

let cache = null;
let cacheFetchedAt = 0;
let githubFileSha = null;

function getRedisConfig() {
  let url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  let token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) {
    for (const [k, v] of Object.entries(process.env)) {
      if (!v) continue;
      if (!url && (k.endsWith('_REST_API_URL') || k.endsWith('_REST_URL'))) {
        const prefix = k.replace(/_REST(_API)?_URL$/, '');
        const matchTok = process.env[`${prefix}_REST_API_TOKEN`] || process.env[`${prefix}_REST_TOKEN`];
        if (matchTok) {
          url = v;
          token = matchTok;
          break;
        }
      }
    }
  }
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

function getGithubConfig() {
  const token = process.env.GITHUB_TOKEN || '';
  const repo = process.env.GITHUB_REPO || 'azkinadeco/Linkme';
  const branch = process.env.GITHUB_BRANCH || 'main';
  return token ? { token, repo, branch } : null;
}

export function getStorageStatus() {
  if (getRedisConfig()) return { mode: 'redis', persistent: true, label: 'Cloud Redis Sync Aktif' };
  if (getGithubConfig()) return { mode: 'github', persistent: true, label: 'GitHub Auto-Sync Aktif' };
  if (process.env.VERCEL) return { mode: 'ephemeral', persistent: false, label: 'Mode Sementara (Belum Terhubung Cloud Storage)' };
  return { mode: 'local', persistent: true, label: 'Local Disk Storage' };
}

function normalizeUploadUrls(db) {
  if (!db || !Array.isArray(db.sites)) return db;
  const fix = (u) => (typeof u === 'string' ? u.replace(/^https?:\/\/localhost:\d+\/uploads\//, '/uploads/') : u);
  for (const s of db.sites) {
    s.avatarUrl = fix(s.avatarUrl);
    if (s.theme?.bgImage) s.theme.bgImage = fix(s.theme.bgImage);
    for (const b of s.blocks || []) {
      if (b.thumbnailUrl) b.thumbnailUrl = fix(b.thumbnailUrl);
      if (b.imageUrl) b.imageUrl = fix(b.imageUrl);
    }
  }
  if (!Array.isArray(db.tokens)) db.tokens = [];
  if (!Array.isArray(db.events)) db.events = [];
  if (!Array.isArray(db.leads)) db.leads = [];
  return db;
}

export function loadDB() {
  if (cache) return cache;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    if (process.env.VERCEL && fs.existsSync(BUNDLED_DB_PATH)) {
      cache = normalizeUploadUrls(JSON.parse(fs.readFileSync(BUNDLED_DB_PATH, 'utf8')));
      saveDB(cache);
      return cache;
    }
    cache = createSeedData();
    saveDB(cache);
    return cache;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  cache = normalizeUploadUrls(JSON.parse(raw));
  return cache;
}

export function saveDB(db) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  cache = db;
  cacheFetchedAt = Date.now();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export async function loadDBAsync(forceFresh = false) {
  const redis = getRedisConfig();
  if (redis) {
    if (!forceFresh && cache && Date.now() - cacheFetchedAt < 1500) return cache;
    try {
      const r = await fetch(`${redis.url}/get/linkme_db`, {
        headers: { Authorization: `Bearer ${redis.token}` }
      });
      if (r.ok) {
        const json = await r.json();
        if (json?.result) {
          cache = normalizeUploadUrls(typeof json.result === 'string' ? JSON.parse(json.result) : json.result);
          cacheFetchedAt = Date.now();
          return cache;
        }
      }
    } catch {
      // Fall through to local/bundled seed
    }
    const seeded = loadDB();
    await saveDBAsync(seeded);
    return seeded;
  }

  const gh = getGithubConfig();
  if (gh) {
    if (!forceFresh && cache && Date.now() - cacheFetchedAt < 2000) return cache;
    try {
      const r = await fetch(`https://api.github.com/repos/${gh.repo}/contents/data/db.json?ref=${gh.branch}`, {
        headers: {
          Authorization: `Bearer ${gh.token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'link-me-app'
        }
      });
      if (r.ok) {
        const file = await r.json();
        githubFileSha = file.sha;
        const decoded = Buffer.from(file.content || '', 'base64').toString('utf8');
        cache = normalizeUploadUrls(JSON.parse(decoded));
        cacheFetchedAt = Date.now();
        return cache;
      }
    } catch {
      // Fall through to local/bundled seed
    }
  }

  return loadDB();
}

export async function saveDBAsync(db) {
  saveDB(db);

  const redis = getRedisConfig();
  if (redis) {
    await fetch(`${redis.url}/set/linkme_db`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(db)
    });
    return;
  }

  const gh = getGithubConfig();
  if (gh) {
    const url = `https://api.github.com/repos/${gh.repo}/contents/data/db.json`;
    if (!githubFileSha) {
      const metaRes = await fetch(`${url}?ref=${gh.branch}`, {
        headers: {
          Authorization: `Bearer ${gh.token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'link-me-app'
        }
      });
      if (metaRes.ok) {
        const meta = await metaRes.json();
        githubFileSha = meta.sha;
      }
    }
    const putRes = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${gh.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'link-me-app'
      },
      body: JSON.stringify({
        message: 'Auto-sync Link Me data from Admin Studio',
        content: Buffer.from(JSON.stringify(db, null, 2), 'utf8').toString('base64'),
        branch: gh.branch,
        ...(githubFileSha ? { sha: githubFileSha } : {})
      })
    });
    if (putRes.ok) {
      const updated = await putRes.json();
      githubFileSha = updated?.content?.sha || githubFileSha;
    }
  }
}
