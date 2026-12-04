import { THEME_LIST } from '/shared/themes.js';
import { renderLinkMePage, escapeHtml } from '/shared/renderer.js';

const root = document.getElementById('editor-root');
const toastRoot = document.getElementById('toast-root');
const API_URL = root.dataset.apiUrl !== undefined ? root.dataset.apiUrl : 'http://localhost:7300';

const state = {
  token: '',
  tokenInfo: null,
  site: null,
  tab: 'links',
  dirty: false,
  saving: false,
  sse: null,
  pollTimer: null
};

function toast(msg) {
  toastRoot.innerHTML = `<div class="ce-toast">${escapeHtml(msg)}</div>`;
  setTimeout(() => { toastRoot.innerHTML = ''; }, 2500);
}

// Immediately revoke session, clear token, strip URL query, and auto-refresh!
function handleTokenRevoked(reason = 'Akses token telah dihapus oleh Admin dan tidak lagi valid.') {
  if (state.sse) { try { state.sse.close(); } catch {} state.sse = null; }
  if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
  localStorage.removeItem('linkme_client_token');
  sessionStorage.setItem('linkme_revoked_msg', reason);
  if (window.location.search) {
    window.history.replaceState({}, '', '/editor');
  }
  window.location.reload();
}

function startRevocationWatcher(token) {
  if (state.sse) { try { state.sse.close(); } catch {} }
  if (state.pollTimer) clearInterval(state.pollTimer);

  // 1. Instant real-time SSE watcher (fires the exact millisecond Admin deletes token)
  const es = new EventSource(`${API_URL}/api/client/events?token=${encodeURIComponent(token)}`);
  es.addEventListener('revoked', (e) => {
    let reason = 'Akses token telah dihapus oleh Admin dan tidak lagi valid.';
    try { reason = JSON.parse(e.data).reason || reason; } catch {}
    handleTokenRevoked(reason);
  });
  state.sse = es;

  // 2. 3-second fallback heartbeat in case SSE drops
  state.pollTimer = setInterval(async () => {
    try {
      const r = await fetch(`${API_URL}/api/client/session`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (r.status === 401 || r.status === 404) {
        handleTokenRevoked('Akses token sudah dihapus oleh Admin dan tidak lagi valid.');
      }
    } catch {
      // Ignore transient network hiccup
    }
  }, 3000);
}

async function clientApi(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.token}`,
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || data.revoked) {
    handleTokenRevoked(data.error || 'Akses token tidak valid atau telah dihapus oleh Admin.');
    throw new Error(data.error || 'Token revoked');
  }
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan.');
  return data;
}

function compressImage(file, maxWidth = 1000) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
    reader.onload = () => {
      if (file.type === 'image/gif') return resolve(reader.result);
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderGate(errorMsg = '') {
  root.innerHTML = `
    <div class="ce-gate">
      <div class="ce-gate-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
          <strong style="font-size:18px;letter-spacing:-0.02em;">Link Me Client Editor</strong>
          <a class="ce-btn ce-btn-outline ce-btn-sm" href="/">← Beranda</a>
        </div>
        <p style="margin:0 0 18px;font-size:13.5px;color:#94a3b8;line-height:1.55;">
          Masukkan <strong>Akses Token</strong> yang diberikan Admin. Token hanya berlaku selama masih tersedia di Admin Studio.
        </p>
        ${errorMsg ? `<div class="ce-alert">${escapeHtml(errorMsg)}</div>` : ''}
        <form id="ce-token-form">
          <div class="ce-field">
            <label>Akses Token</label>
            <input class="ce-input" name="token" placeholder="lm_live_..." required />
          </div>
          <button class="ce-btn ce-btn-primary" style="width:100%;" type="submit">Masuk ke Client Editor</button>
        </form>
      </div>
    </div>
  `;

  document.getElementById('ce-token-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const tok = new FormData(e.target).get('token').trim();
    if (!tok) return;
    await tryLoginWithToken(tok);
  });
}

async function tryLoginWithToken(token) {
  try {
    const res = await fetch(`${API_URL}/api/client/session`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.valid) {
      localStorage.removeItem('linkme_client_token');
      if (window.location.search) window.history.replaceState({}, '', '/editor');
      renderGate(data.error || 'Akses token tidak valid atau sudah dihapus oleh Admin.');
      return;
    }
    state.token = token;
    state.tokenInfo = data.tokenInfo;
    state.site = data.site;
    localStorage.setItem('linkme_client_token', token);
    startRevocationWatcher(token);
    renderEditor();
  } catch {
    renderGate('Gagal terhubung ke server API.');
  }
}

function updatePreview() {
  const screen = document.getElementById('ce-preview-screen');
  if (screen && state.site) {
    screen.innerHTML = renderLinkMePage(state.site, { isPreview: true });
  }
  state.dirty = true;
  const btn = document.getElementById('ce-save-btn');
  if (btn) btn.textContent = 'Simpan Perubahan •';
}

function renderEditor() {
  const site = state.site;
  let tabHtml = '';

  if (state.tab === 'links') {
    tabHtml = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        <button class="ce-btn ce-btn-primary ce-btn-sm" data-add="link">+ Link Button</button>
        <button class="ce-btn ce-btn-outline ce-btn-sm" data-add="whatsapp">+ WhatsApp</button>
        <button class="ce-btn ce-btn-outline ce-btn-sm" data-add="header">+ Section Header</button>
      </div>
      ${(site.blocks || [])
        .map(
          (b, i) => `
        <div class="ce-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="font-size:13px;color:#22d3ee;text-transform:uppercase;">${escapeHtml(b.type || 'link')}</strong>
            <div style="display:flex;gap:6px;">
              <button class="ce-btn ce-btn-outline ce-btn-sm" data-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button class="ce-btn ce-btn-outline ce-btn-sm" data-down="${i}" ${i === site.blocks.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="ce-btn ce-btn-danger ce-btn-sm" data-del="${i}">Hapus</button>
            </div>
          </div>
          <div class="ce-field">
            <label>Judul Link</label>
            <input class="ce-input" data-bf="${i}:title" value="${escapeHtml(b.title || '')}" />
          </div>
          ${
            b.type === 'whatsapp'
              ? `<div class="ce-field"><label>No. WhatsApp</label><input class="ce-input" data-bf="${i}:phone" value="${escapeHtml(b.phone || '')}" /></div>`
              : b.type !== 'header'
              ? `<div class="ce-field"><label>URL Tujuan</label><input class="ce-input" data-bf="${i}:url" value="${escapeHtml(b.url || '')}" /></div>`
              : ''
          }
          ${
            (b.type || 'link') === 'link'
              ? `<div class="ce-field">
                  <label>Thumbnail Link (Upload dari PC / HP)</label>
                  <div class="ce-uploader">
                    <div class="ce-uploader-prev">${b.thumbnailUrl ? `<img src="${escapeHtml(b.thumbnailUrl)}" alt=""/>` : escapeHtml(b.icon || '🔗')}</div>
                    <label class="ce-btn ce-btn-outline ce-btn-sm" style="cursor:pointer;">
                      Upload Gambar
                      <input type="file" accept="image/*" hidden data-up-target="block:${i}:thumbnailUrl" />
                    </label>
                    ${b.thumbnailUrl ? `<button type="button" class="ce-btn ce-btn-danger ce-btn-sm" data-clr="block:${i}:thumbnailUrl">Hapus</button>` : ''}
                  </div>
                </div>`
              : ''
          }
        </div>`
        )
        .join('')}
    `;
  } else if (state.tab === 'theme') {
    const cur = site.theme?.preset || 'minimal-light';
    tabHtml = `
      <div class="ce-card">
        <h3 style="margin:0 0 12px;font-size:15px;">Pilih Tema</h3>
        <div class="ce-theme-grid">
          ${THEME_LIST.map((t) => {
            const bg = t.bgType === 'gradient' ? t.bgGradient : t.bgColor;
            return `
              <button type="button" class="ce-theme-btn ${cur === t.id ? 'active' : ''}" data-preset="${t.id}">
                <div style="height:44px;border-radius:8px;background:${bg};margin-bottom:6px;border:1px solid ${t.cardBorder};"></div>
                ${escapeHtml(t.name)}
              </button>`;
          }).join('')}
        </div>
      </div>
    `;
  } else {
    tabHtml = `
      <div class="ce-card">
        <div class="ce-field">
          <label>Foto Profil / Logo (Upload dari PC / HP)</label>
          <div class="ce-uploader">
            <div class="ce-uploader-prev circle">${site.avatarUrl ? `<img src="${escapeHtml(site.avatarUrl)}" alt=""/>` : escapeHtml(site.avatarEmoji || 'LM')}</div>
            <label class="ce-btn ce-btn-primary ce-btn-sm" style="cursor:pointer;">
              Upload Foto Profil
              <input type="file" accept="image/*" hidden data-up-target="site:avatarUrl" />
            </label>
            ${site.avatarUrl ? `<button type="button" class="ce-btn ce-btn-danger ce-btn-sm" data-clr="site:avatarUrl">Hapus</button>` : ''}
          </div>
        </div>
        <div class="ce-field"><label>Nama Bisnis</label><input class="ce-input" data-sf="name" value="${escapeHtml(site.name || '')}" /></div>
        <div class="ce-field"><label>Bio Singkat</label><textarea class="ce-textarea" data-sf="bio">${escapeHtml(site.bio || '')}</textarea></div>
        <div class="ce-field"><label>Status Pill</label><input class="ce-input" data-sf="statusText" value="${escapeHtml(site.statusText || '')}" /></div>
      </div>
    `;
  }

  root.innerHTML = `
    <div class="ce-topbar">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <a class="ce-btn ce-btn-outline ce-btn-sm" href="/">← Beranda</a>
        <div>
          <strong style="font-size:15px;">${escapeHtml(site.name)}</strong>
          <div style="font-size:11.5px;color:#94a3b8;">${escapeHtml(state.tokenInfo?.label || 'Client Editor')}</div>
        </div>
        <span class="ce-live-pill"><span class="ce-live-dot"></span>Token Aktif • Real-Time</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <a class="ce-btn ce-btn-outline ce-btn-sm" href="/${escapeHtml(site.slug)}" target="_blank" rel="noopener">Lihat Live ↗</a>
        <button class="ce-btn ce-btn-primary ce-btn-sm" id="ce-save-btn">${state.dirty ? 'Simpan Perubahan •' : 'Tersimpan ✓'}</button>
        <button class="ce-btn ce-btn-danger ce-btn-sm" id="ce-logout">Keluar</button>
      </div>
    </div>

    <div class="ce-split">
      <div class="ce-left">
        <div class="ce-tabs">
          <button class="ce-tab ${state.tab === 'links' ? 'active' : ''}" data-tab="links">Links</button>
          <button class="ce-tab ${state.tab === 'theme' ? 'active' : ''}" data-tab="theme">Tema</button>
          <button class="ce-tab ${state.tab === 'profile' ? 'active' : ''}" data-tab="profile">Profil & Logo</button>
        </div>
        ${tabHtml}
      </div>
      <div class="ce-right">
        <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:12px;">LIVE PREVIEW • /${escapeHtml(site.slug)}</div>
        <div class="ce-phone">
          <div class="ce-phone-screen" id="ce-preview-screen">
            ${renderLinkMePage(site, { isPreview: true })}
          </div>
        </div>
      </div>
    </div>
  `;

  bindEditorEvents();
}

function bindEditorEvents() {
  const site = state.site;
  root.querySelectorAll('[data-tab]').forEach((b) => {
    b.addEventListener('click', () => { state.tab = b.dataset.tab; renderEditor(); });
  });

  document.getElementById('ce-logout')?.addEventListener('click', () => {
    if (state.sse) try { state.sse.close(); } catch {}
    if (state.pollTimer) clearInterval(state.pollTimer);
    localStorage.removeItem('linkme_client_token');
    window.history.replaceState({}, '', '/editor');
    renderGate();
  });

  document.getElementById('ce-save-btn')?.addEventListener('click', async () => {
    try {
      const data = await clientApi('/api/client/site', { method: 'PUT', body: JSON.stringify(site) });
      state.site = data.site;
      state.dirty = false;
      renderEditor();
      toast('Perubahan tersimpan!');
    } catch (err) {
      toast(err.message);
    }
  });

  root.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.add;
      const item =
        type === 'whatsapp'
          ? { id: `blk_${Date.now().toString(36)}`, type: 'whatsapp', title: 'Chat WhatsApp', phone: '6281234567890', active: true }
          : type === 'header'
          ? { id: `blk_${Date.now().toString(36)}`, type: 'header', title: 'Kategori', active: true }
          : { id: `blk_${Date.now().toString(36)}`, type: 'link', title: 'Link Baru', url: 'https://example.com', icon: '🔗', active: true };
      site.blocks.push(item);
      state.dirty = true;
      renderEditor();
    });
  });

  root.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.up);
    if (i > 0) { [site.blocks[i - 1], site.blocks[i]] = [site.blocks[i], site.blocks[i - 1]]; state.dirty = true; renderEditor(); }
  }));
  root.querySelectorAll('[data-down]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.down);
    if (i < site.blocks.length - 1) { [site.blocks[i + 1], site.blocks[i]] = [site.blocks[i], site.blocks[i + 1]]; state.dirty = true; renderEditor(); }
  }));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    site.blocks.splice(Number(b.dataset.del), 1); state.dirty = true; renderEditor();
  }));

  root.querySelectorAll('[data-bf]').forEach((inp) => inp.addEventListener('input', () => {
    const [i, f] = inp.dataset.bf.split(':');
    site.blocks[Number(i)][f] = inp.value;
    updatePreview();
  }));
  root.querySelectorAll('[data-sf]').forEach((inp) => inp.addEventListener('input', () => {
    site[inp.dataset.sf] = inp.value;
    updatePreview();
  }));
  root.querySelectorAll('[data-preset]').forEach((btn) => btn.addEventListener('click', () => {
    site.theme = { preset: btn.dataset.preset };
    state.dirty = true;
    renderEditor();
  }));

  root.querySelectorAll('[data-up-target]').forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files?.[0];
    if (!file) return;
    toast('Mengunggah gambar...');
    try {
      const dataUrl = await compressImage(file, 900);
      const { url } = await clientApi('/api/client/upload', { method: 'POST', body: JSON.stringify({ dataUrl }) });
      const target = inp.dataset.upTarget;
      if (target === 'site:avatarUrl') site.avatarUrl = url;
      else if (target.startsWith('block:')) {
        const [, i, f] = target.split(':');
        site.blocks[Number(i)][f] = url;
      }
      state.dirty = true;
      renderEditor();
      toast('Gambar berhasil diunggah!');
    } catch (err) {
      toast(err.message);
    }
  }));

  root.querySelectorAll('[data-clr]').forEach((btn) => btn.addEventListener('click', () => {
    const target = btn.dataset.clr;
    if (target === 'site:avatarUrl') site.avatarUrl = '';
    else if (target.startsWith('block:')) {
      const [, i, f] = target.split(':');
      site.blocks[Number(i)][f] = '';
    }
    state.dirty = true;
    renderEditor();
  }));
}

// Boot
(async function boot() {
  const revokedMsg = sessionStorage.getItem('linkme_revoked_msg') || '';
  if (revokedMsg) sessionStorage.removeItem('linkme_revoked_msg');

  const urlTok = new URLSearchParams(window.location.search).get('token');
  const savedTok = localStorage.getItem('linkme_client_token');
  const token = (urlTok || savedTok || '').trim();

  if (!token) {
    renderGate(revokedMsg);
    return;
  }
  await tryLoginWithToken(token);
})();
