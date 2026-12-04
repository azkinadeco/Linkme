import { THEME_LIST, FONT_OPTIONS, BUTTON_STYLES, BUTTON_RADII, AVATAR_SHAPES, HOVER_EFFECTS, LAYOUT_DENSITIES, PROFILE_ALIGNMENTS, SOCIAL_PLATFORMS, resolveTheme } from '/shared/themes.js';
import { renderLinkMePage, escapeHtml } from '/shared/renderer.js';
import { generateQRSVG } from '/shared/qrcode.js';

const root = document.getElementById('admin-root');
const modalRoot = document.getElementById('admin-modal');
const toastRoot = document.getElementById('admin-toast');

const API_URL = root.dataset.apiUrl !== undefined ? root.dataset.apiUrl : 'http://localhost:7300';
const PUBLIC_URL = root.dataset.publicUrl !== undefined ? (root.dataset.publicUrl || window.location.origin) : 'http://localhost:7100';

const state = {
  token: localStorage.getItem('linkme_admin_token') || '',
  user: null,
  view: 'overview', // 'overview' | 'editor' | 'tokens'
  overview: null,
  tokens: [],
  activeSite: null,
  activeTab: 'links', // 'links' | 'theme' | 'profile' | 'analytics' | 'leads' | 'share'
  expandedBlockId: null,
  analyticsDays: 14,
  analytics: null,
  leads: [],
  dirty: false,
  saving: false,
  dragIndex: null
};

let toastTimer = null;
function toast(msg) {
  clearTimeout(toastTimer);
  toastRoot.innerHTML = `<div class="toast-pill">${escapeHtml(msg)}</div>`;
  toastTimer = setTimeout(() => {
    toastRoot.innerHTML = '';
  }, 2600);
}

function closeModal() {
  modalRoot.innerHTML = '';
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    state.token = '';
    localStorage.removeItem('linkme_admin_token');
    renderLogin();
    throw new Error(data.error || 'Sesi berakhir. Silakan login kembali.');
  }
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan.');
  return data;
}

function sitePublicUrl(slug) {
  return `${PUBLIC_URL}/${encodeURIComponent(slug)}`;
}

// ==================== IMAGE UPLOAD (PC / HP) ====================
function compressImageToDataUrl(file, maxWidth = 1280, quality = 0.86) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('Pilih file gambar (JPG, PNG, WebP, atau GIF).'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      if (file.type === 'image/gif') return resolve(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outMime, quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function uploadImageFile(file, maxWidth = 1280) {
  const dataUrl = await compressImageToDataUrl(file, maxWidth);
  const res = await api('/api/admin/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl, filename: file.name })
  });
  return res.url;
}

function renderImageUploader({ label, value = '', shape = 'square', uploadTarget, clearTarget, emptyIcon = '🖼️' }) {
  return `
    <div class="field full">
      <label>${escapeHtml(label)}</label>
      <div class="img-uploader" data-drop-target="${escapeHtml(uploadTarget)}">
        <div class="img-uploader-preview ${shape}">
          ${value ? `<img src="${escapeHtml(value)}" alt=""/>` : emptyIcon}
        </div>
        <div class="img-uploader-controls">
          <div class="img-uploader-actions">
            <label class="btn btn-primary btn-sm" style="cursor:pointer;">
              📁 ${value ? 'Ganti Gambar dari PC / HP' : 'Upload Gambar dari PC / HP'}
              <input type="file" accept="image/*" hidden data-upload-target="${escapeHtml(uploadTarget)}" />
            </label>
            ${value ? `<button type="button" class="btn btn-danger btn-sm" data-clear-img="${escapeHtml(clearTarget)}">Hapus</button>` : ''}
          </div>
          <div style="font-size:12px;color:var(--muted);">
            ${value ? '✓ Gambar siap dipakai — klik tombol di atas atau tarik file baru untuk mengganti.' : 'Klik tombol di atas atau tarik & lepas gambar (JPG, PNG, WebP, GIF) dari folder PC / galeri HP.'}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ==================== LOGIN ====================
function renderLogin(errorMsg = '') {
  root.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <div class="brand-row">
          <img src="/shared/logo.jpg" alt="Link Me" style="width:42px;height:42px;border-radius:11px;object-fit:cover;border:1px solid var(--border);"/>
          <div>
            <div class="brand-title">Link Me Admin</div>
            <div class="brand-sub">Multi-Business Studio</div>
          </div>
        </div>
        <h2 style="margin:0 0 6px;font-size:20px;">Masuk ke Dashboard</h2>
        <p style="margin:0 0 18px;font-size:13.5px;color:var(--muted);">Kelola semua link site bisnis Anda dari satu tempat.</p>
        ${errorMsg ? `<div style="padding:10px 12px;border-radius:10px;background:#fef2f2;color:#dc2626;font-size:13px;margin-bottom:12px;">${escapeHtml(errorMsg)}</div>` : ''}
        <form id="login-form">
          <div class="field">
            <label>Username</label>
            <input class="input" name="username" value="admin" required />
          </div>
          <div class="field">
            <label>Password</label>
            <input class="input" name="password" type="password" value="admin123" required />
          </div>
          <button class="btn btn-primary" style="width:100%;margin-top:6px;" type="submit">Masuk ke Admin Studio</button>
        </form>
        <div class="login-hint">
          Default login: <strong>admin</strong> / <strong>admin123</strong><br/>
          (Bisa diganti kapan saja di menu Pengaturan)
        </div>
      </div>
    </div>
  `;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: fd.get('username'), password: fd.get('password') })
      });
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('linkme_admin_token', data.token);
      await loadOverview();
      renderApp();
    } catch (err) {
      renderLogin(err.message);
    }
  });
}

// ==================== DATA LOADERS ====================
async function loadOverview() {
  state.overview = await api('/api/admin/overview');
}

async function loadTokens() {
  const data = await api('/api/admin/tokens');
  state.tokens = data.tokens || [];
}

async function openSiteEditor(siteId, tab = 'links') {
  const data = await api(`/api/admin/sites/${encodeURIComponent(siteId)}`);
  state.activeSite = data.site;
  state.view = 'editor';
  state.activeTab = tab;
  state.dirty = false;
  state.expandedBlockId = state.activeSite.blocks?.[0]?.id || null;
  if (tab === 'analytics') await loadAnalytics();
  if (tab === 'leads') await loadLeads();
  renderApp();
}

async function loadAnalytics() {
  if (!state.activeSite) return;
  const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSite.id)}/analytics?days=${state.analyticsDays}`);
  state.analytics = data.analytics;
}

async function loadLeads() {
  if (!state.activeSite) return;
  const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSite.id)}/leads`);
  state.leads = data.leads || [];
}

async function saveActiveSite(silent = false) {
  if (!state.activeSite) return;
  state.saving = true;
  updateSaveButtonUI();
  try {
    const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSite.id)}`, {
      method: 'PUT',
      body: JSON.stringify(state.activeSite)
    });
    state.activeSite = data.site;
    state.dirty = false;
    await loadOverview();
    if (!silent) toast('Perubahan berhasil disimpan!');
  } catch (err) {
    toast(`Gagal menyimpan: ${err.message}`);
  } finally {
    state.saving = false;
    updateSaveButtonUI();
  }
}

function updateSaveButtonUI() {
  const btn = document.getElementById('btn-save-site');
  if (!btn) return;
  btn.disabled = state.saving;
  btn.textContent = state.saving ? 'Menyimpan...' : state.dirty ? 'Simpan Perubahan •' : 'Tersimpan ✓';
}

function updateLivePreview() {
  const screen = document.getElementById('live-preview-screen');
  if (!screen || !state.activeSite) return;
  screen.innerHTML = renderLinkMePage(state.activeSite, { isPreview: true });
  state.dirty = true;
  updateSaveButtonUI();
}

// ==================== MODALS ====================
function openCreateSiteModal() {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="m-bg">
      <div class="modal-box">
        <h3>Buat Link Site Bisnis Baru</h3>
        <form id="create-site-form">
          <div class="field">
            <label>Nama Bisnis / Brand</label>
            <input class="input" name="name" placeholder="Contoh: Kedai Ramen Hiro" required />
          </div>
          <div class="field">
            <label>Slug URL (opsional)</label>
            <input class="input" name="slug" placeholder="contoh: ramen-hiro" />
          </div>
          <div class="field">
            <label>Kategori Bisnis</label>
            <input class="input" name="category" placeholder="Contoh: Kuliner, Fashion, Jasa, Agensi" />
          </div>
          <div class="field">
            <label>Bio Singkat</label>
            <textarea class="textarea" name="bio" placeholder="Deskripsi singkat bisnis Anda..."></textarea>
          </div>
          <div class="field">
            <label>Tema Awal</label>
            <select class="select" name="preset">
              ${THEME_LIST.map((t) => `<option value="${t.id}">${escapeHtml(t.name)} (${escapeHtml(t.category)})</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;">
            <button type="button" class="btn btn-outline" id="m-cancel">Batal</button>
            <button type="submit" class="btn btn-primary">Buat Sekarang</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.getElementById('m-bg').addEventListener('click', (e) => { if (e.target.id === 'm-bg') closeModal(); });
  document.getElementById('m-cancel').addEventListener('click', closeModal);
  document.getElementById('create-site-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const { site } = await api('/api/admin/sites', {
        method: 'POST',
        body: JSON.stringify({
          name: fd.get('name'),
          slug: fd.get('slug'),
          category: fd.get('category') || 'Business',
          bio: fd.get('bio'),
          theme: { preset: fd.get('preset') }
        })
      });
      closeModal();
      await loadOverview();
      toast(`Site "${site.name}" berhasil dibuat!`);
      await openSiteEditor(site.id);
    } catch (err) {
      toast(err.message);
    }
  });
}

function openSettingsModal() {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="m-bg">
      <div class="modal-box">
        <h3>Pengaturan & Backup</h3>
        <form id="pass-form" style="margin-bottom:18px;">
          <div class="field">
            <label>Password Saat Ini</label>
            <input class="input" name="currentPassword" type="password" required />
          </div>
          <div class="field">
            <label>Password Baru (min. 6 karakter)</label>
            <input class="input" name="newPassword" type="password" minlength="6" required />
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Ganti Password</button>
        </form>
        <hr style="border:0;border-top:1px solid var(--border);margin:14px 0;"/>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-export-all">Export Semua Data (JSON)</button>
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            Import JSON
            <input type="file" id="input-import-json" accept=".json" hidden />
          </label>
        </div>
        <div style="display:flex;justify-content:flex-end;">
          <button type="button" class="btn btn-dark btn-sm" id="m-close">Tutup</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('m-bg').addEventListener('click', (e) => { if (e.target.id === 'm-bg') closeModal(); });
  document.getElementById('m-close').addEventListener('click', closeModal);

  document.getElementById('pass-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: fd.get('currentPassword'),
          newPassword: fd.get('newPassword')
        })
      });
      toast('Password berhasil diubah!');
      e.target.reset();
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('btn-export-all').addEventListener('click', async () => {
    const data = await api('/api/admin/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `linkme-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    toast('Backup JSON diunduh!');
  });

  document.getElementById('input-import-json').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const res = await api('/api/admin/import', { method: 'POST', body: JSON.stringify(json) });
      await loadOverview();
      closeModal();
      renderApp();
      toast(`${res.importedCount} site berhasil di-import!`);
    } catch (err) {
      toast(`Import gagal: ${err.message}`);
    }
  });
}

// ==================== RENDER SHELL ====================
function renderSidebar() {
  const sites = state.overview?.sites || [];
  return `
    <aside class="sidebar">
      <div class="brand-row" style="padding:0 8px;">
        <img src="/shared/logo.jpg" alt="Link Me" style="width:38px;height:38px;border-radius:10px;object-fit:cover;background:#fff;"/>
        <div>
          <div class="brand-title">Link Me</div>
          <div class="brand-sub">Admin Studio</div>
        </div>
      </div>

      <button class="side-nav-btn ${state.view === 'overview' ? 'active' : ''}" data-nav="overview">
        <span>📊</span><span>Semua Bisnis (${sites.length})</span>
      </button>

      <div class="side-section-label">
        <span>Daftar Bisnis</span>
        <button class="btn btn-primary btn-sm" id="side-add-site" style="padding:3px 8px;font-size:11px;">+ Baru</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:4px;">
        ${sites
          .map(
            (s) => `
          <button class="side-nav-btn ${state.view === 'editor' && state.activeSite?.id === s.id ? 'active' : ''}" data-open-site="${escapeHtml(s.id)}">
            <span class="side-site-avatar">${s.avatarUrl ? `<img src="${escapeHtml(s.avatarUrl)}" alt=""/>` : escapeHtml(s.avatarEmoji || '🔗')}</span>
            <span class="side-site-name">${escapeHtml(s.name)}</span>
            <span class="side-dot ${s.published ? '' : 'draft'}" title="${s.published ? 'Published' : 'Draft'}"></span>
          </button>`
          )
          .join('')}
      </div>

      <div class="sidebar-footer">
        <a class="side-nav-btn" href="${escapeHtml(PUBLIC_URL)}" target="_blank" rel="noopener">
          <span>🌐</span><span>Buka Web Publik ↗</span>
        </a>
        <button class="side-nav-btn" id="btn-open-settings">
          <span>⚙️</span><span>Pengaturan & Backup</span>
        </button>
        <button class="side-nav-btn" id="btn-logout">
          <span>🚪</span><span>Keluar</span>
        </button>
      </div>
    </aside>
  `;
}

// ==================== OVERVIEW VIEW ====================
function renderOverviewContent() {
  const totals = state.overview?.totals || { sites: 0, views: 0, clicks: 0, ctr: 0, leads: 0 };
  const sites = state.overview?.sites || [];
  const storage = state.overview?.storage;

  return `
    <div class="topbar">
      <div>
        <h1 class="topbar-title">Dashboard Multi-Bisnis</h1>
        <div class="topbar-sub">Kelola semua halaman Link Me untuk setiap bisnis Anda dari satu tempat.</div>
      </div>
      <div class="topbar-actions">
        <button class="btn btn-primary" id="btn-create-site">+ Buat Link Site Baru</button>
      </div>
    </div>

    <div class="page-pad">
      ${
        storage && storage.persistent === false
          ? `<div class="panel-card" style="background:#fffbeb;border-color:#fde68a;color:#92400e;margin-bottom:16px;">
              <strong>⚠️ Mode Penyimpanan Sementara di Vercel</strong>
              <p style="margin:6px 0 0;font-size:13px;line-height:1.5;">
                Agar bisnis baru yang kamu buat di Admin Vercel langsung tersimpan permanen dan bisa dibuka dari HP mana pun, aktifkan salah satu di Dashboard Vercel (1 menit, gratis):<br/>
                <strong>Cara 1 (Paling Cepat):</strong> Vercel Dashboard → tab <strong>Storage</strong> → <strong>Create Database</strong> → <strong>Upstash Redis</strong> → Connect ke project ini → Redeploy.<br/>
                <strong>Cara 2 (Auto-Push GitHub):</strong> Vercel Dashboard → <strong>Settings → Environment Variables</strong> → tambahkan <code>GITHUB_TOKEN</code> (Personal Access Token GitHub dengan izin repo) → Redeploy.
              </p>
            </div>`
          : ''
      }
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Total Link Site Bisnis</div>
          <div class="kpi-val">${totals.sites}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Kunjungan (30 Hari)</div>
          <div class="kpi-val">${totals.views.toLocaleString('id-ID')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Klik Link (30 Hari)</div>
          <div class="kpi-val">${totals.clicks.toLocaleString('id-ID')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Rata-rata CTR</div>
          <div class="kpi-val">${totals.ctr}%</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Leads Masuk</div>
          <div class="kpi-val">${totals.leads}</div>
        </div>
      </div>

      <div class="sites-grid">
        ${sites
          .map(
            (s) => `
          <div class="site-card">
            <div class="site-card-top">
              <div class="site-card-avatar">
                ${s.avatarUrl ? `<img src="${escapeHtml(s.avatarUrl)}" alt=""/>` : escapeHtml(s.avatarEmoji || '🔗')}
              </div>
              <div style="flex:1;min-width:0;">
                <div style="font-weight:800;font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.name)}</div>
                <div style="font-size:12.5px;color:var(--primary);font-weight:600;">/${escapeHtml(s.slug)}</div>
              </div>
              <span class="status-chip ${s.published ? '' : 'draft'}">${s.published ? 'Live' : 'Draft'}</span>
            </div>

            <div class="site-metrics">
              <div><strong>${s.linksCount}</strong><span>Links</span></div>
              <div><strong>${s.views}</strong><span>Views</span></div>
              <div><strong>${s.clicks}</strong><span>Clicks</span></div>
              <div><strong>${s.ctr}%</strong><span>CTR</span></div>
            </div>

            <div class="site-card-actions">
              <button class="btn btn-primary btn-sm" style="flex:1;" data-edit-site="${escapeHtml(s.id)}">Edit Site</button>
              <a class="btn btn-outline btn-sm" href="${escapeHtml(sitePublicUrl(s.slug))}" target="_blank" rel="noopener">Live ↗</a>
              <button class="btn btn-outline btn-sm" data-dup-site="${escapeHtml(s.id)}" title="Duplikat Site">Clone</button>
              <button class="btn btn-danger btn-sm" data-del-site="${escapeHtml(s.id)}" data-del-name="${escapeHtml(s.name)}" title="Hapus">Hapus</button>
            </div>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

// ==================== EDITOR TABS ====================
function renderLinksTab(site) {
  const blocks = site.blocks || [];
  const typeLabel = {
    link: 'Link',
    whatsapp: 'WhatsApp',
    featured: 'Featured',
    header: 'Header',
    embed: 'Embed',
    lead_form: 'Lead Form'
  };

  return `
    <div class="add-block-bar">
      <button class="btn btn-primary btn-sm" data-add-block="link">+ Link Button</button>
      <button class="btn btn-outline btn-sm" data-add-block="whatsapp">+ WhatsApp Chat</button>
      <button class="btn btn-outline btn-sm" data-add-block="featured">+ Featured Card</button>
      <button class="btn btn-outline btn-sm" data-add-block="header">+ Section Header</button>
      <button class="btn btn-outline btn-sm" data-add-block="embed">+ YouTube / Spotify</button>
      <button class="btn btn-outline btn-sm" data-add-block="lead_form">+ Lead Form</button>
    </div>

    <div class="block-list" id="block-list">
      ${
        blocks.length
          ? blocks
              .map((b, idx) => {
                const expanded = state.expandedBlockId === b.id;
                const type = b.type || 'link';
                return `
            <div class="block-item" draggable="true" data-block-idx="${idx}" data-block-id="${escapeHtml(b.id)}">
              <div class="block-item-head" data-toggle-block="${escapeHtml(b.id)}">
                <span class="drag-handle" title="Tarik untuk ubah urutan">⋮⋮</span>
                <span class="block-type-pill">${typeLabel[type] || type}</span>
                <span class="block-head-title">${escapeHtml(b.title || 'Untitled')}</span>
                <button class="btn btn-outline btn-sm" type="button" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button class="btn btn-outline btn-sm" type="button" data-move-down="${idx}" ${idx === blocks.length - 1 ? 'disabled' : ''}>↓</button>
                <input type="checkbox" data-block-active="${idx}" ${b.active !== false ? 'checked' : ''} title="Aktif/Nonaktif" />
              </div>
              ${
                expanded
                  ? `
                <div class="block-item-body">
                  <div class="form-grid">
                    <div class="field full">
                      <label>Judul Tombol Link</label>
                      <input class="input" data-bf="${idx}:title" value="${escapeHtml(b.title || '')}" placeholder="Contoh: Kunjungi Website Kami" />
                    </div>
                    ${
                      type === 'link' || type === 'featured' || type === 'embed'
                        ? `<div class="field full">
                            <label>${type === 'embed' ? 'URL YouTube atau Spotify' : 'URL Tujuan (https://...)'}</label>
                            <input class="input" data-bf="${idx}:url" value="${escapeHtml(b.url || '')}" placeholder="https://..." />
                          </div>`
                        : ''
                    }
                    ${
                      type === 'whatsapp'
                        ? `<div class="field">
                            <label>No. WhatsApp (contoh: 6281234567890)</label>
                            <input class="input" data-bf="${idx}:phone" value="${escapeHtml(b.phone || '')}" />
                          </div>
                          <div class="field">
                            <label>Pesan Otomatis</label>
                            <input class="input" data-bf="${idx}:message" value="${escapeHtml(b.message || '')}" />
                          </div>`
                        : ''
                    }
                    ${
                      type === 'link'
                        ? `<div class="field full">
                            <label>Ikon Emoji (opsional)</label>
                            <input class="input" data-bf="${idx}:icon" value="${escapeHtml(b.icon || '')}" placeholder="🛍️" />
                          </div>
                          ${renderImageUploader({
                            label: 'Thumbnail Link (opsional — Browse dari PC/HP)',
                            value: b.thumbnailUrl || '',
                            shape: 'square',
                            uploadTarget: `block:${idx}:thumbnailUrl`,
                            clearTarget: `block:${idx}:thumbnailUrl`,
                            urlAttr: `data-bf="${idx}:thumbnailUrl"`,
                            emptyIcon: '🔗'
                          })}`
                        : ''
                    }
                    ${
                      type === 'featured'
                        ? renderImageUploader({
                            label: 'Gambar Cover Featured (16:9 — Browse dari PC/HP)',
                            value: b.imageUrl || '',
                            shape: 'wide',
                            uploadTarget: `block:${idx}:imageUrl`,
                            clearTarget: `block:${idx}:imageUrl`,
                            urlAttr: `data-bf="${idx}:imageUrl"`,
                            emptyIcon: '🌄'
                          })
                        : ''
                    }
                    ${
                      type === 'lead_form'
                        ? `<div class="field full">
                            <label>Teks Tombol Kirim</label>
                            <input class="input" data-bf="${idx}:buttonText" value="${escapeHtml(b.buttonText || 'Kirim Sekarang')}" />
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    type === 'link' || type === 'whatsapp'
                      ? `<div class="panel-card" style="margin:10px 0 6px;padding:12px 14px;background:#ffffff;">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                            <strong style="font-size:12.5px;">🎨 Warna Tombol & Logo</strong>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                              <button type="button" class="btn btn-outline btn-sm" data-btn-preset="${idx}:white">Putih • Hitam</button>
                              <button type="button" class="btn btn-dark btn-sm" data-btn-preset="${idx}:black">Hitam • Putih</button>
                              <button type="button" class="btn btn-outline btn-sm" style="border-color:#22c55e;color:#15803d;" data-btn-preset="${idx}:wa">Hijau WA</button>
                              <button type="button" class="btn btn-outline btn-sm" data-btn-preset="${idx}:reset">Ikuti Tema</button>
                            </div>
                          </div>
                          <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;">
                            <div class="field" style="margin-bottom:0;">
                              <label>Background</label>
                              <input class="input" type="color" data-bf="${idx}:btnBg" value="${escapeHtml((b.btnBg && b.btnBg.startsWith('#')) ? b.btnBg : (type === 'whatsapp' ? '#22c55e' : '#ffffff'))}" />
                            </div>
                            <div class="field" style="margin-bottom:0;">
                              <label>Warna Tulisan</label>
                              <input class="input" type="color" data-bf="${idx}:btnText" value="${escapeHtml((b.btnText && b.btnText.startsWith('#')) ? b.btnText : (type === 'whatsapp' ? '#ffffff' : '#0f172a'))}" />
                            </div>
                            <div class="field" style="margin-bottom:0;">
                              <label>Warna Logo/Ikon</label>
                              <input class="input" type="color" data-bf="${idx}:iconColor" value="${escapeHtml((b.iconColor && b.iconColor.startsWith('#')) ? b.iconColor : ((b.btnText && b.btnText.startsWith('#')) ? b.btnText : (type === 'whatsapp' ? '#ffffff' : '#0f172a')))}" />
                            </div>
                            <div class="field" style="margin-bottom:0;">
                              <label>Warna Border</label>
                              <input class="input" type="color" data-bf="${idx}:btnBorder" value="${escapeHtml((b.btnBorder && b.btnBorder.startsWith('#')) ? b.btnBorder : '#e2e8f0')}" />
                            </div>
                            <div class="field" style="margin-bottom:0;">
                              <label>Bg Kotak Ikon</label>
                              <input class="input" type="color" data-bf="${idx}:iconBg" value="${escapeHtml((b.iconBg && b.iconBg.startsWith('#')) ? b.iconBg : '#f1f5f9')}" />
                            </div>
                          </div>
                        </div>`
                      : ''
                  }
                  ${
                    type !== 'header'
                      ? `<details class="adv-details">
                          <summary>Opsi Tambahan (Badge, Animasi & Jadwal)</summary>
                          <div class="form-grid">
                            ${
                              type === 'link' || type === 'whatsapp' || type === 'featured'
                                ? `<div class="field">
                                    <label>Badge Label (NEW, PROMO, HOT)</label>
                                    <input class="input" data-bf="${idx}:badge" value="${escapeHtml(b.badge || '')}" placeholder="PROMO" />
                                  </div>
                                  <div class="field" style="justify-content:center;">
                                    <label class="check-row" style="margin-top:16px;">
                                      <input type="checkbox" data-bf-check="${idx}:highlight" ${b.highlight ? 'checked' : ''} />
                                      Highlight Animasi Pulse
                                    </label>
                                  </div>`
                                : ''
                            }
                            <div class="field">
                              <label>Jadwal Mulai Tampil</label>
                              <input class="input" type="datetime-local" data-bf="${idx}:scheduleStart" value="${escapeHtml((b.scheduleStart || '').slice(0, 16))}" />
                            </div>
                            <div class="field">
                              <label>Jadwal Berakhir</label>
                              <input class="input" type="datetime-local" data-bf="${idx}:scheduleEnd" value="${escapeHtml((b.scheduleEnd || '').slice(0, 16))}" />
                            </div>
                          </div>
                        </details>`
                      : ''
                  }
                  <div style="display:flex;justify-content:flex-end;margin-top:10px;">
                    <button type="button" class="btn btn-danger btn-sm" data-remove-block="${idx}">Hapus Blok</button>
                  </div>
                </div>`
                  : ''
              }
            </div>`;
              })
              .join('')
          : `<div class="panel-card" style="text-align:center;color:var(--muted);">Belum ada blok link. Klik tombol di atas untuk menambahkan!</div>`
      }
    </div>
  `;
}

function renderThemeTab(site) {
  const currentPreset = site.theme?.preset || 'minimal-light';
  const resolved = resolveTheme(site.theme);

  return `
    <div class="panel-card">
      <h3>Pilih Tema Preset (${THEME_LIST.length} Tema Kurasi)</h3>
      <div class="theme-grid">
        ${THEME_LIST.map((t) => {
          const bg = t.bgType === 'gradient' ? t.bgGradient : t.bgColor;
          return `
            <button type="button" class="theme-swatch ${currentPreset === t.id ? 'active' : ''}" data-select-preset="${t.id}">
              <div class="theme-preview-box" style="background:${bg};border:1px solid ${t.cardBorder};">
                <div class="theme-preview-bar" style="background:${t.btnBg};border:1px solid ${t.btnBorder};"></div>
                <div class="theme-preview-bar" style="background:${t.btnBg};border:1px solid ${t.btnBorder};opacity:0.7;"></div>
              </div>
              <div class="theme-swatch-name">${escapeHtml(t.name)}</div>
            </button>`;
        }).join('')}
      </div>
    </div>

    <div class="panel-card">
      <h3>Kustomisasi Lanjutan</h3>
      <div class="form-grid">
        <div class="field">
          <label>Gaya Tombol</label>
          <select class="select" data-tf="btnStyle">
            ${BUTTON_STYLES.map((s) => `<option value="${s.id}" ${resolved.btnStyle === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Sudut Tombol</label>
          <select class="select" data-tf="btnRadius">
            ${BUTTON_RADII.map((r) => `<option value="${r.id}" ${resolved.btnRadius === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Bentuk Foto Profil</label>
          <select class="select" data-tf="avatarShape">
            ${AVATAR_SHAPES.map((a) => `<option value="${a.id}" ${(resolved.avatarShape || 'circle') === a.id ? 'selected' : ''}>${a.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Animasi Hover Tombol</label>
          <select class="select" data-tf="hoverEffect">
            ${HOVER_EFFECTS.map((h) => `<option value="${h.id}" ${(resolved.hoverEffect || 'lift') === h.id ? 'selected' : ''}>${h.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Kerapatan / Jarak Link</label>
          <select class="select" data-tf="density">
            ${LAYOUT_DENSITIES.map((d) => `<option value="${d.id}" ${(resolved.density || 'normal') === d.id ? 'selected' : ''}>${d.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Tata Letak Profil</label>
          <select class="select" data-tf="profileAlign">
            ${PROFILE_ALIGNMENTS.map((p) => `<option value="${p.id}" ${(resolved.profileAlign || 'center') === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
          </select>
        </div>
        <div class="field full">
          <label>Tipografi / Font</label>
          <select class="select" data-tf="fontFamily">
            ${FONT_OPTIONS.map((f) => `<option value="${escapeHtml(f.value)}" ${resolved.fontFamily === f.value ? 'selected' : ''}>${f.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Warna Teks Utama</label>
          <input class="input" type="color" data-tf="textColor" value="${escapeHtml(resolved.textColor.startsWith('#') ? resolved.textColor : '#0f172a')}" />
        </div>
        <div class="field">
          <label>Warna Aksen & Badge</label>
          <input class="input" type="color" data-tf="accentColor" value="${escapeHtml(resolved.accentColor.startsWith('#') ? resolved.accentColor : '#2563eb')}" />
        </div>
        <div class="field">
          <label>Warna Tombol</label>
          <input class="input" type="color" data-tf="btnBg" value="${escapeHtml(resolved.btnBg.startsWith('#') ? resolved.btnBg : '#0f172a')}" />
        </div>
        <div class="field">
          <label>Warna Teks Tombol</label>
          <input class="input" type="color" data-tf="btnText" value="${escapeHtml(resolved.btnText.startsWith('#') ? resolved.btnText : '#ffffff')}" />
        </div>
        ${renderImageUploader({
          label: 'Background / Wallpaper (Browse dari PC / HP)',
          value: site.theme?.bgImage || '',
          shape: 'wide',
          uploadTarget: 'theme:bgImage',
          clearTarget: 'theme:bgImage',
          urlAttr: 'data-tf="bgImage"',
          emptyIcon: '🎨'
        })}
      </div>
    </div>
  `;
}

function renderProfileTab(site) {
  const socials = site.socials || [];
  return `
    <div class="panel-card">
      <h3>Identitas Bisnis</h3>
      <div class="form-grid">
        <div class="field">
          <label>Nama Bisnis / Halaman</label>
          <input class="input" data-sf="name" value="${escapeHtml(site.name || '')}" />
        </div>
        <div class="field">
          <label>Slug URL Publik</label>
          <input class="input" data-sf="slug" value="${escapeHtml(site.slug || '')}" />
        </div>
        <div class="field full">
          <label>Bio / Deskripsi</label>
          <textarea class="textarea" data-sf="bio">${escapeHtml(site.bio || '')}</textarea>
        </div>
        <div class="field">
          <label>Kategori</label>
          <input class="input" data-sf="category" value="${escapeHtml(site.category || '')}" />
        </div>
        <div class="field">
          <label>Status Pill (misal: Buka • Fast Response)</label>
          <input class="input" data-sf="statusText" value="${escapeHtml(site.statusText || '')}" />
        </div>
        ${renderImageUploader({
          label: 'Foto Profil / Logo Bisnis (Browse dari PC / HP)',
          value: site.avatarUrl || '',
          shape: 'circle',
          uploadTarget: 'site:avatarUrl',
          clearTarget: 'site:avatarUrl',
          urlAttr: 'data-sf="avatarUrl"',
          emptyIcon: escapeHtml(site.avatarEmoji || '👤')
        })}
        <div class="field full">
          <label>Emoji Avatar Cadangan (jika tanpa foto)</label>
          <input class="input" data-sf="avatarEmoji" value="${escapeHtml(site.avatarEmoji || '')}" placeholder="☕" />
        </div>
        <div class="field full" style="display:flex;flex-direction:row;gap:18px;flex-wrap:wrap;margin-top:6px;">
          <label class="check-row"><input type="checkbox" data-sf-check="published" ${site.published !== false ? 'checked' : ''} /> Publikasikan (Live)</label>
          <label class="check-row"><input type="checkbox" data-sf-check="verified" ${site.verified ? 'checked' : ''} /> Verified Badge ✓</label>
          <label class="check-row"><input type="checkbox" data-sf-check="showBranding" ${site.showBranding !== false ? 'checked' : ''} /> Tampilkan Footer Link Me</label>
        </div>
      </div>
    </div>

    <div class="panel-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h3 style="margin:0;">Ikon Sosial Media</h3>
        <button type="button" class="btn btn-outline btn-sm" id="btn-add-social">+ Tambah Sosial</button>
      </div>
      ${
        socials.length
          ? socials
              .map(
                (s, i) => `
          <div style="display:flex;gap:8px;margin-bottom:8px;">
            <select class="select" style="width:150px;" data-soc-platform="${i}">
              ${SOCIAL_PLATFORMS.map((p) => `<option value="${p.id}" ${s.platform === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
            </select>
            <input class="input" style="flex:1;" data-soc-url="${i}" value="${escapeHtml(s.url || '')}" placeholder="https://..." />
            <button type="button" class="btn btn-danger btn-sm" data-del-social="${i}">✕</button>
          </div>`
              )
              .join('')
          : `<p style="margin:0;font-size:13px;color:var(--muted);">Belum ada ikon sosial media.</p>`
      }
    </div>
  `;
}

function renderAnalyticsTab() {
  const a = state.analytics;
  if (!a) return `<div class="panel-card">Memuat analitik...</div>`;

  const maxDaily = Math.max(1, ...a.daily.map((d) => Math.max(d.views, d.clicks)));
  const chartW = Math.max(480, a.daily.length * 36);
  const chartH = 170;

  const barsSvg = a.daily
    .map((d, i) => {
      const x = i * 36 + 10;
      const vh = Math.round((d.views / maxDaily) * 120);
      const ch = Math.round((d.clicks / maxDaily) * 120);
      const label = d.date.slice(5);
      return `
        <g>
          <rect x="${x}" y="${135 - vh}" width="11" height="${vh}" rx="3" fill="#93c5fd"><title>${d.date}: ${d.views} views</title></rect>
          <rect x="${x + 13}" y="${135 - ch}" width="11" height="${ch}" rx="3" fill="#2563eb"><title>${d.date}: ${d.clicks} clicks</title></rect>
          <text x="${x + 12}" y="155" font-size="9.5" text-anchor="middle" fill="#64748b">${label}</text>
        </g>`;
    })
    .join('');

  const maxBlockClicks = Math.max(1, ...(a.topBlocks || []).map((b) => b.clicks));
  const totalDev = Math.max(1, (a.devices.mobile || 0) + (a.devices.desktop || 0) + (a.devices.tablet || 0));

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
      <strong>Performa Halaman (Data Real)</strong>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${[7, 14, 30]
          .map((d) => `<button class="btn btn-sm ${state.analyticsDays === d ? 'btn-primary' : 'btn-outline'}" data-days="${d}">${d} Hari</button>`)
          .join('')}
        <button class="btn btn-danger btn-sm" id="btn-reset-analytics">Reset</button>
      </div>
    </div>

    <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);">
      <div class="kpi-card"><div class="kpi-label">Views</div><div class="kpi-val">${a.totalViews}</div></div>
      <div class="kpi-card"><div class="kpi-label">Clicks</div><div class="kpi-val">${a.totalClicks}</div></div>
      <div class="kpi-card"><div class="kpi-label">CTR</div><div class="kpi-val">${a.ctr}%</div></div>
      <div class="kpi-card"><div class="kpi-label">Leads</div><div class="kpi-val">${a.leadsCount}</div></div>
    </div>

    <div class="panel-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h3 style="margin:0;">Grafik Harian</h3>
        <div style="font-size:12px;color:var(--muted);">
          <span style="color:#93c5fd;">■</span> Views &nbsp; <span style="color:#2563eb;">■</span> Clicks
        </div>
      </div>
      <div class="chart-wrap">
        <svg viewBox="0 0 ${chartW} ${chartH}" width="100%" height="180">${barsSvg}</svg>
      </div>
    </div>

    <div class="panel-card">
      <h3>Klik per Link</h3>
      ${
        a.topBlocks.length
          ? a.topBlocks
              .map(
                (b) => `
          <div class="bar-row">
            <div style="width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;">${escapeHtml(b.title)}</div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((b.clicks / maxBlockClicks) * 100)}%"></div></div>
            <div style="width:48px;text-align:right;font-weight:700;">${b.clicks}</div>
          </div>`
              )
              .join('')
          : `<p style="color:var(--muted);font-size:13px;">Belum ada data klik.</p>`
      }
    </div>

    <div class="form-grid">
      <div class="panel-card">
        <h3>Perangkat Pengunjung</h3>
        ${['mobile', 'desktop', 'tablet']
          .map((dev) => {
            const count = a.devices[dev] || 0;
            const pct = Math.round((count / totalDev) * 100);
            return `<div class="bar-row"><div style="width:70px;text-transform:capitalize;">${dev}</div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div><div style="width:42px;text-align:right;">${pct}%</div></div>`;
          })
          .join('')}
      </div>
      <div class="panel-card">
        <h3>Sumber Traffic</h3>
        ${
          a.topReferrers.length
            ? a.topReferrers
                .map((r) => `<div class="bar-row"><div style="flex:1;font-weight:600;">${escapeHtml(r.source)}</div><strong>${r.count}</strong></div>`)
                .join('')
            : `<p style="color:var(--muted);font-size:13px;">Belum ada data referrer.</p>`
        }
      </div>
    </div>
  `;
}

function renderLeadsTab() {
  const leads = state.leads || [];
  return `
    <div class="panel-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h3 style="margin:0;">Inbox Leads (${leads.length})</h3>
        ${leads.length ? `<button class="btn btn-outline btn-sm" id="btn-export-csv">Export CSV</button>` : ''}
      </div>
      ${
        leads.length
          ? `<div style="overflow-x:auto;">
              <table class="data-table">
                <thead><tr><th>Nama</th><th>Kontak</th><th>Pesan</th><th>Waktu</th><th></th></tr></thead>
                <tbody>
                  ${leads
                    .map(
                      (l) => `
                    <tr>
                      <td><strong>${escapeHtml(l.name)}</strong></td>
                      <td>${escapeHtml(l.contact)}</td>
                      <td>${escapeHtml(l.note || '-')}</td>
                      <td style="font-size:12px;color:var(--muted);">${new Date(l.createdAt).toLocaleString('id-ID')}</td>
                      <td><button class="btn btn-danger btn-sm" data-del-lead="${escapeHtml(l.id)}">Hapus</button></td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
          : `<p style="margin:0;color:var(--muted);font-size:13.5px;">Belum ada lead masuk. Tambahkan blok <strong>Lead Form</strong> di tab Links & Blocks untuk mulai mengumpulkan kontak pelanggan!</p>`
      }
    </div>
  `;
}

function renderShareTab(site) {
  const liveUrl = sitePublicUrl(site.slug);
  const qrSvg = generateQRSVG(liveUrl, { size: 220 });
  return `
    <div class="panel-card">
      <h3>URL Publik Bisnis</h3>
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <input class="input" id="share-live-url" value="${escapeHtml(liveUrl)}" readonly />
        <button class="btn btn-primary" id="btn-copy-live">Salin</button>
        <a class="btn btn-outline" href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener">Buka ↗</a>
      </div>
    </div>

    <div class="panel-card" style="text-align:center;">
      <h3>QR Code Siap Cetak</h3>
      <p style="font-size:13px;color:var(--muted);margin:0 0 14px;">Tempel di meja kasir, kemasan produk, kartu nama, atau banner toko.</p>
      <div style="display:inline-flex;padding:14px;background:#fff;border:1px solid var(--border);border-radius:16px;margin-bottom:14px;" id="admin-qr-wrap">
        ${qrSvg}
      </div>
      <div>
        <button class="btn btn-dark" id="btn-dl-admin-qr">Download QR Code (PNG)</button>
      </div>
    </div>
  `;
}

function renderEditorContent() {
  const site = state.activeSite;
  const tabs = [
    { id: 'links', label: '🔗 Links & Blocks' },
    { id: 'theme', label: '🎨 Tema & Tampilan' },
    { id: 'profile', label: '🏷️ Profil & Sosial' },
    { id: 'analytics', label: '📈 Analitik' },
    { id: 'leads', label: '📩 Leads' },
    { id: 'share', label: '📱 Bagikan & QR' }
  ];

  let tabBody = '';
  if (state.activeTab === 'links') tabBody = renderLinksTab(site);
  else if (state.activeTab === 'theme') tabBody = renderThemeTab(site);
  else if (state.activeTab === 'profile') tabBody = renderProfileTab(site);
  else if (state.activeTab === 'analytics') tabBody = renderAnalyticsTab();
  else if (state.activeTab === 'leads') tabBody = renderLeadsTab();
  else if (state.activeTab === 'share') tabBody = renderShareTab(site);

  return `
    <div class="topbar">
      <div>
        <h1 class="topbar-title">${escapeHtml(site.name)}</h1>
        <div class="topbar-sub">${escapeHtml(sitePublicUrl(site.slug))}</div>
      </div>
      <div class="topbar-actions">
        <a class="btn btn-outline btn-sm" href="${escapeHtml(sitePublicUrl(site.slug))}" target="_blank" rel="noopener">Buka Live ↗</a>
        <button class="btn btn-primary btn-sm" id="btn-save-site">${state.dirty ? 'Simpan Perubahan •' : 'Tersimpan ✓'}</button>
      </div>
    </div>

    <div class="editor-split">
      <div class="editor-left">
        <div class="editor-tabs">
          ${tabs.map((t) => `<button class="tab-btn ${state.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
        </div>
        ${tabBody}
      </div>

      <div class="editor-right">
        <div class="preview-toolbar">
          <span>LIVE PREVIEW</span>
          <span>/${escapeHtml(site.slug)}</span>
        </div>
        <div class="phone-frame">
          <div class="phone-screen" id="live-preview-screen">
            ${renderLinkMePage(site, { isPreview: true })}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ==================== ACCESS TOKENS VIEW ====================
function renderTokensContent() {
  const sites = state.overview?.sites || [];
  const tokens = state.tokens || [];

  return `
    <div class="topbar">
      <div>
        <h1 class="topbar-title">Akses Token Client Editor</h1>
        <div class="topbar-sub">Buat token agar tim/client bisa mengedit link site mereka. Jika token dihapus di sini, editor client langsung auto-refresh dan terkunci otomatis.</div>
      </div>
      <div class="topbar-actions">
        <a class="btn btn-outline btn-sm" href="${escapeHtml(PUBLIC_URL)}/editor" target="_blank" rel="noopener">Buka Client Editor ↗</a>
      </div>
    </div>

    <div class="page-pad">
      <div class="panel-card">
        <h3>Buat Akses Token Baru</h3>
        <form id="create-token-form" class="form-grid" style="align-items:end;">
          <div class="field" style="margin-bottom:0;">
            <label>Pilih Bisnis / Link Site</label>
            <select class="select" name="siteId" required>
              ${sites.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (/${escapeHtml(s.slug)})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin-bottom:0;">
            <label>Label Token (Nama Client / Tim)</label>
            <input class="input" name="label" placeholder="Contoh: Tim Marketing Kopi Senja" required />
          </div>
          <div class="field full" style="margin-bottom:0;margin-top:4px;">
            <button type="submit" class="btn btn-primary">+ Generate Akses Token</button>
          </div>
        </form>
      </div>

      <div class="panel-card">
        <h3>Token Aktif (${tokens.length})</h3>
        ${
          tokens.length
            ? `<div style="overflow-x:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Label & Bisnis</th>
                      <th>Token Akses</th>
                      <th>Terakhir Dipakai</th>
                      <th style="text-align:right;">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${tokens
                      .map((t) => {
                        const editorLink = `${PUBLIC_URL}/editor?token=${encodeURIComponent(t.token)}`;
                        return `
                        <tr>
                          <td>
                            <strong>${escapeHtml(t.label)}</strong><br/>
                            <span style="font-size:12px;color:var(--muted);">${escapeHtml(t.siteName)} (/${escapeHtml(t.siteSlug)})</span>
                          </td>
                          <td>
                            <code style="background:#f1f5f9;padding:4px 8px;border-radius:6px;font-size:12px;user-select:all;">${escapeHtml(t.token)}</code>
                          </td>
                          <td style="font-size:12px;color:var(--muted);">
                            ${t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString('id-ID') : 'Belum dipakai'}
                          </td>
                          <td style="text-align:right;white-space:nowrap;">
                            <button type="button" class="btn btn-outline btn-sm" data-copy-text="${escapeHtml(t.token)}">Salin Token</button>
                            <button type="button" class="btn btn-primary btn-sm" data-copy-text="${escapeHtml(editorLink)}">Salin Link Editor</button>
                            <button type="button" class="btn btn-danger btn-sm" data-revoke-token="${escapeHtml(t.id)}" data-revoke-label="${escapeHtml(t.label)}">Hapus Token</button>
                          </td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<p style="margin:0;color:var(--muted);font-size:13.5px;">Belum ada akses token aktif. Buat token baru di atas agar client bisa mengedit halaman mereka.</p>`
        }
      </div>
    </div>
  `;
}

// ==================== MAIN RENDER & EVENTS ====================
function renderApp() {
  let content = renderOverviewContent();
  if (state.view === 'editor' && state.activeSite) content = renderEditorContent();
  else if (state.view === 'tokens') content = renderTokensContent();

  root.innerHTML = `
    <div class="admin-layout">
      ${renderSidebar()}
      <main class="main-area">
        ${content}
      </main>
    </div>
  `;
  bindEvents();
}

function bindEvents() {
  // Sidebar
  root.querySelector('[data-nav="overview"]')?.addEventListener('click', async () => {
    state.view = 'overview';
    await loadOverview();
    renderApp();
  });
  root.querySelector('[data-nav="tokens"]')?.addEventListener('click', async () => {
    state.view = 'tokens';
    await loadOverview();
    await loadTokens();
    renderApp();
  });

  // Tokens view events
  document.getElementById('create-token-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/admin/tokens', {
        method: 'POST',
        body: JSON.stringify({ siteId: fd.get('siteId'), label: fd.get('label') })
      });
      await loadTokens();
      renderApp();
      toast('Akses token berhasil dibuat!');
    } catch (err) {
      toast(err.message);
    }
  });

  root.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(btn.dataset.copyText).catch(() => {});
      toast('Berhasil disalin ke clipboard!');
    });
  });

  root.querySelectorAll('[data-revoke-token]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm(`Hapus token "${btn.dataset.revokeLabel}"? Client editor yang sedang terbuka akan langsung auto-refresh dan kehilangan akses!`)) return;
      await api(`/api/admin/tokens/${encodeURIComponent(btn.dataset.revokeToken)}`, { method: 'DELETE' });
      await loadTokens();
      renderApp();
      toast('Token dihapus! Sesi client editor langsung dicabut.');
    });
  });
  document.getElementById('side-add-site')?.addEventListener('click', openCreateSiteModal);
  document.getElementById('btn-create-site')?.addEventListener('click', openCreateSiteModal);
  document.getElementById('btn-open-settings')?.addEventListener('click', openSettingsModal);
  document.getElementById('btn-logout')?.addEventListener('click', () => {
    state.token = '';
    localStorage.removeItem('linkme_admin_token');
    renderLogin();
  });

  root.querySelectorAll('[data-open-site], [data-edit-site]').forEach((el) => {
    el.addEventListener('click', () => openSiteEditor(el.dataset.openSite || el.dataset.editSite));
  });

  // Overview actions
  root.querySelectorAll('[data-dup-site]').forEach((el) => {
    el.addEventListener('click', async () => {
      const { site } = await api(`/api/admin/sites/${encodeURIComponent(el.dataset.dupSite)}/duplicate`, { method: 'POST' });
      await loadOverview();
      renderApp();
      toast(`Berhasil menduplikasi menjadi "${site.name}"!`);
    });
  });

  root.querySelectorAll('[data-del-site]').forEach((el) => {
    el.addEventListener('click', async () => {
      if (!confirm(`Hapus permanen link site "${el.dataset.delName}"?`)) return;
      await api(`/api/admin/sites/${encodeURIComponent(el.dataset.delSite)}`, { method: 'DELETE' });
      await loadOverview();
      renderApp();
      toast('Site dihapus.');
    });
  });

  // Editor header & tabs
  document.getElementById('btn-save-site')?.addEventListener('click', () => saveActiveSite(false));

  root.querySelectorAll('[data-tab]').forEach((el) => {
    el.addEventListener('click', async () => {
      state.activeTab = el.dataset.tab;
      if (state.activeTab === 'analytics') await loadAnalytics();
      if (state.activeTab === 'leads') await loadLeads();
      renderApp();
    });
  });

  if (state.view !== 'editor' || !state.activeSite) return;
  const site = state.activeSite;

  // Add block buttons
  root.querySelectorAll('[data-add-block]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.addBlock;
      const defaults = {
        link: { title: 'Link Baru', subtitle: 'Klik untuk membuka', url: 'https://example.com', icon: '🔗' },
        whatsapp: { title: 'Chat via WhatsApp', subtitle: 'Fast response', phone: '6281234567890', message: `Halo ${site.name}!` },
        featured: { title: 'Promo Spesial', subtitle: 'Lihat penawaran terbaik kami', url: 'https://example.com', imageUrl: 'https://images.unsplash.com/photo-1557683316-973673baf926?auto=format&fit=crop&w=900&q=80', badge: 'NEW' },
        header: { title: 'Kategori Baru' },
        embed: { title: 'Video / Musik Pilihan', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
        lead_form: { title: 'Dapatkan Info & Promo', subtitle: 'Isi kontak Anda di bawah ini', buttonText: 'Kirim Sekarang' }
      };
      const newBlock = { id: `blk_${Date.now().toString(36)}`, type, active: true, order: site.blocks.length, ...(defaults[type] || {}) };
      site.blocks.push(newBlock);
      state.expandedBlockId = newBlock.id;
      state.dirty = true;
      renderApp();
    });
  });

  // Toggle expand block
  root.querySelectorAll('[data-toggle-block]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('button, input')) return;
      const id = el.dataset.toggleBlock;
      state.expandedBlockId = state.expandedBlockId === id ? null : id;
      renderApp();
    });
  });

  // Move up / down / active / remove
  root.querySelectorAll('[data-move-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.moveUp);
      if (i > 0) {
        [site.blocks[i - 1], site.blocks[i]] = [site.blocks[i], site.blocks[i - 1]];
        state.dirty = true;
        renderApp();
      }
    });
  });
  root.querySelectorAll('[data-move-down]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.moveDown);
      if (i < site.blocks.length - 1) {
        [site.blocks[i + 1], site.blocks[i]] = [site.blocks[i], site.blocks[i + 1]];
        state.dirty = true;
        renderApp();
      }
    });
  });
  root.querySelectorAll('[data-block-active]').forEach((chk) => {
    chk.addEventListener('change', () => {
      site.blocks[Number(chk.dataset.blockActive)].active = chk.checked;
      updateLivePreview();
    });
  });
  root.querySelectorAll('[data-remove-block]').forEach((btn) => {
    btn.addEventListener('click', () => {
      site.blocks.splice(Number(btn.dataset.removeBlock), 1);
      state.dirty = true;
      renderApp();
    });
  });

  // Drag and drop reorder
  root.querySelectorAll('.block-item[draggable="true"]').forEach((item) => {
    item.addEventListener('dragstart', () => {
      state.dragIndex = Number(item.dataset.blockIdx);
      item.classList.add('dragging');
    });
    item.addEventListener('dragend', () => item.classList.remove('dragging'));
    item.addEventListener('dragover', (e) => e.preventDefault());
    item.addEventListener('drop', (e) => {
      e.preventDefault();
      const targetIdx = Number(item.dataset.blockIdx);
      if (state.dragIndex !== null && state.dragIndex !== targetIdx) {
        const [moved] = site.blocks.splice(state.dragIndex, 1);
        site.blocks.splice(targetIdx, 0, moved);
        state.dragIndex = null;
        state.dirty = true;
        renderApp();
      }
    });
  });

  // Image Browse & Drag-Drop Uploaders (Avatar, Wallpaper, Thumbnail, Cover)
  async function handleImageUpload(file, target) {
    if (!file) return;
    const maxW = target.includes('avatar') || target.includes('thumbnail') ? 600 : 1400;
    toast('Mengunggah gambar...');
    try {
      const uploadedUrl = await uploadImageFile(file, maxW);
      if (target === 'site:avatarUrl') {
        site.avatarUrl = uploadedUrl;
      } else if (target === 'theme:bgImage') {
        site.theme = site.theme || { preset: 'minimal-light' };
        site.theme.bgImage = uploadedUrl;
      } else if (target.startsWith('block:')) {
        const [, idxStr, field] = target.split(':');
        site.blocks[Number(idxStr)][field] = uploadedUrl;
      }
      state.dirty = true;
      renderApp();
      toast('Gambar berhasil diunggah!');
    } catch (err) {
      toast(`Upload gagal: ${err.message}`);
    }
  }

  root.querySelectorAll('[data-upload-target]').forEach((inp) => {
    inp.addEventListener('change', () => {
      handleImageUpload(inp.files?.[0], inp.dataset.uploadTarget);
    });
  });

  root.querySelectorAll('[data-drop-target]').forEach((zone) => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.style.borderColor = 'var(--primary)';
      zone.style.background = '#eff6ff';
    });
    zone.addEventListener('dragleave', () => {
      zone.style.borderColor = '';
      zone.style.background = '';
    });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.style.borderColor = '';
      zone.style.background = '';
      const file = e.dataTransfer?.files?.[0];
      if (file) handleImageUpload(file, zone.dataset.dropTarget);
    });
  });

  root.querySelectorAll('[data-clear-img]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.clearImg;
      if (target === 'site:avatarUrl') {
        site.avatarUrl = '';
      } else if (target === 'theme:bgImage') {
        site.theme = site.theme || { preset: 'minimal-light' };
        site.theme.bgImage = '';
      } else if (target.startsWith('block:')) {
        const [, idxStr, field] = target.split(':');
        site.blocks[Number(idxStr)][field] = '';
      }
      state.dirty = true;
      renderApp();
      toast('Gambar dihapus.');
    });
  });

  // Per-button color quick presets
  root.querySelectorAll('[data-btn-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [idxStr, preset] = btn.dataset.btnPreset.split(':');
      const blk = site.blocks[Number(idxStr)];
      if (!blk) return;
      if (preset === 'white') {
        blk.btnBg = '#ffffff';
        blk.btnText = '#0f172a';
        blk.iconColor = '#0f172a';
        blk.btnBorder = '#e2e8f0';
        blk.iconBg = '#f1f5f9';
      } else if (preset === 'black') {
        blk.btnBg = '#0f172a';
        blk.btnText = '#ffffff';
        blk.iconColor = '#ffffff';
        blk.btnBorder = '#0f172a';
        blk.iconBg = '#1e293b';
      } else if (preset === 'wa') {
        blk.btnBg = '#22c55e';
        blk.btnText = '#ffffff';
        blk.iconColor = '#ffffff';
        blk.btnBorder = '#16a34a';
        blk.iconBg = '#16a34a';
      } else {
        delete blk.btnBg;
        delete blk.btnText;
        delete blk.iconColor;
        delete blk.btnBorder;
        delete blk.iconBg;
      }
      state.dirty = true;
      renderApp();
      toast('Warna tombol diperbarui!');
    });
  });

  // Block field live editing
  root.querySelectorAll('[data-bf]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [idxStr, field] = inp.dataset.bf.split(':');
      const idx = Number(idxStr);
      site.blocks[idx][field] = inp.value;
      if (field === 'title') {
        const headTitle = inp.closest('.block-item')?.querySelector('.block-head-title');
        if (headTitle) headTitle.textContent = inp.value || 'Untitled';
      }
      updateLivePreview();
    });
  });
  root.querySelectorAll('[data-bf-check]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const [idxStr, field] = chk.dataset.bfCheck.split(':');
      site.blocks[Number(idxStr)][field] = chk.checked;
      updateLivePreview();
    });
  });

  // Theme preset & custom controls
  root.querySelectorAll('[data-select-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      site.theme = { preset: btn.dataset.selectPreset };
      state.dirty = true;
      renderApp();
    });
  });
  root.querySelectorAll('[data-tf]').forEach((inp) => {
    inp.addEventListener('input', () => {
      site.theme = site.theme || { preset: 'minimal-light' };
      site.theme[inp.dataset.tf] = inp.value;
      updateLivePreview();
    });
  });

  // Profile fields
  root.querySelectorAll('[data-sf]').forEach((inp) => {
    inp.addEventListener('input', () => {
      site[inp.dataset.sf] = inp.value;
      updateLivePreview();
    });
  });
  root.querySelectorAll('[data-sf-check]').forEach((chk) => {
    chk.addEventListener('change', () => {
      site[chk.dataset.sfCheck] = chk.checked;
      updateLivePreview();
    });
  });

  // Social links
  document.getElementById('btn-add-social')?.addEventListener('click', () => {
    site.socials = site.socials || [];
    site.socials.push({ platform: 'instagram', url: '' });
    state.dirty = true;
    renderApp();
  });
  root.querySelectorAll('[data-soc-platform]').forEach((sel) => {
    sel.addEventListener('change', () => {
      site.socials[Number(sel.dataset.socPlatform)].platform = sel.value;
      updateLivePreview();
    });
  });
  root.querySelectorAll('[data-soc-url]').forEach((inp) => {
    inp.addEventListener('input', () => {
      site.socials[Number(inp.dataset.socUrl)].url = inp.value;
      updateLivePreview();
    });
  });
  root.querySelectorAll('[data-del-social]').forEach((btn) => {
    btn.addEventListener('click', () => {
      site.socials.splice(Number(btn.dataset.delSocial), 1);
      state.dirty = true;
      renderApp();
    });
  });

  // Analytics range buttons & reset
  root.querySelectorAll('[data-days]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.analyticsDays = Number(btn.dataset.days);
      await loadAnalytics();
      renderApp();
    });
  });
  document.getElementById('btn-reset-analytics')?.addEventListener('click', async () => {
    if (!confirm('Reset semua data analitik untuk bisnis ini ke 0?')) return;
    await api(`/api/admin/sites/${encodeURIComponent(site.id)}/analytics`, { method: 'DELETE' });
    await loadAnalytics();
    await loadOverview();
    renderApp();
    toast('Analitik berhasil di-reset ke 0.');
  });

  // Leads actions
  root.querySelectorAll('[data-del-lead]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/admin/leads/${encodeURIComponent(btn.dataset.delLead)}`, { method: 'DELETE' });
      await loadLeads();
      renderApp();
      toast('Lead dihapus.');
    });
  });
  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    const rows = [['Nama', 'Kontak', 'Pesan', 'Waktu'], ...state.leads.map((l) => [l.name, l.contact, l.note || '', l.createdAt])];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `leads-${site.slug}.csv`;
    a.click();
    toast('CSV Leads diunduh!');
  });

  // Share & QR actions
  document.getElementById('btn-copy-live')?.addEventListener('click', async () => {
    const val = document.getElementById('share-live-url').value;
    await navigator.clipboard.writeText(val).catch(() => {});
    toast('URL publik disalin!');
  });
  document.getElementById('btn-dl-admin-qr')?.addEventListener('click', () => {
    const svg = document.getElementById('admin-qr-wrap')?.innerHTML || '';
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 640;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 640, 640);
      ctx.drawImage(img, 40, 40, 560, 560);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.download = `linkme-${site.slug}-qr.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      toast('QR Code PNG berhasil diunduh!');
    };
    img.src = url;
  });
}

// ==================== BOOT ====================
async function boot() {
  if (!state.token) {
    renderLogin();
    return;
  }
  try {
    const me = await api('/api/auth/me');
    state.user = me.user;
    await loadOverview();
    renderApp();
  } catch {
    renderLogin();
  }
}

boot();
