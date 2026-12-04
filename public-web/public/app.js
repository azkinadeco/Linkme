import { renderLinkMePage, escapeHtml } from '/shared/renderer.js';
import { resolveTheme } from '/shared/themes.js';
import { generateQRSVG } from '/shared/qrcode.js';

const root = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

const slug = root.dataset.slug || '';
const API_URL = root.dataset.apiUrl !== undefined ? root.dataset.apiUrl : 'http://localhost:7300';
const ADMIN_URL = root.dataset.adminUrl !== undefined ? root.dataset.adminUrl : 'http://localhost:7200';

function showToast(msg) {
  toastRoot.innerHTML = `<div class="pub-toast">${escapeHtml(msg)}</div>`;
  setTimeout(() => {
    toastRoot.innerHTML = '';
  }, 2400);
}

function closeModal() {
  modalRoot.innerHTML = '';
}

function openShareModal(site) {
  const pageUrl = window.location.href;
  modalRoot.innerHTML = `
    <div class="pub-modal-backdrop" id="modal-backdrop">
      <div class="pub-modal">
        <h3>Bagikan ${escapeHtml(site.name)}</h3>
        <p>Salin link ini dan tempel di bio Instagram, TikTok, atau WhatsApp.</p>
        <div class="pub-url-row">
          <input class="pub-url-input" id="share-url-input" value="${escapeHtml(pageUrl)}" readonly />
        </div>
        <button class="pub-btn-primary" id="btn-copy-link">Salin Link</button>
        <button class="pub-btn-secondary" id="btn-close-modal">Tutup</button>
      </div>
    </div>
  `;
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
  document.getElementById('btn-close-modal').addEventListener('click', closeModal);
  document.getElementById('btn-copy-link').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
    } catch {
      const inp = document.getElementById('share-url-input');
      inp.select();
      document.execCommand('copy');
    }
    showToast('Link berhasil disalin!');
    closeModal();
  });
}

function openQRModal(site) {
  const pageUrl = window.location.href;
  const svg = generateQRSVG(pageUrl, { size: 220 });
  modalRoot.innerHTML = `
    <div class="pub-modal-backdrop" id="modal-backdrop">
      <div class="pub-modal">
        <h3>QR Code — ${escapeHtml(site.name)}</h3>
        <p>Scan dengan kamera HP untuk langsung membuka halaman ini.</p>
        <div class="pub-qr-box">${svg}</div>
        <button class="pub-btn-primary" id="btn-download-qr">Download QR (PNG)</button>
        <button class="pub-btn-secondary" id="btn-close-modal">Tutup</button>
      </div>
    </div>
  `;
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
  document.getElementById('btn-close-modal').addEventListener('click', closeModal);
  document.getElementById('btn-download-qr').addEventListener('click', () => {
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 600, 600);
      ctx.drawImage(img, 40, 40, 520, 520);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.download = `linkme-${site.slug}-qr.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      showToast('QR Code berhasil diunduh!');
    };
    img.src = url;
  });
}

function trackEvent(siteSlug, type, blockId = null) {
  const payload = JSON.stringify({ type, blockId, referrer: document.referrer || '' });
  const endpoint = `${API_URL}/api/public/sites/${encodeURIComponent(siteSlug)}/track`;
  if (navigator.sendBeacon) {
    navigator.sendBeacon(endpoint, new Blob([payload], { type: 'application/json' }));
  } else {
    fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  }
}

const SAAS_ICONS = {
  logo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>`,
  layers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 9l-5 5-4-4-3 3"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
  sparkles: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>`,
  key: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`
};

async function renderDirectory() {
  try {
    const res = await fetch(`${API_URL}/api/public/sites`);
    const data = await res.json();
    const allSites = data.sites || [];
    const stats = data.stats || {
      totalSites: allSites.length,
      totalLinks: allSites.reduce((sum, s) => sum + (s.linksCount || 0), 0),
      totalViews: 0,
      totalClicks: 0
    };
    const featured = allSites[0] || null;

    const renderCards = (list) =>
      list.length
        ? list
            .map((s) => {
              const t = resolveTheme(s.theme);
              const bannerBg = t.bgType === 'gradient' && t.bgGradient ? t.bgGradient : t.bgColor;
              return `
                <a class="dir-card" href="/${escapeHtml(s.slug)}">
                  <div class="dir-card-banner" style="background:${bannerBg};"></div>
                  <div class="dir-card-body">
                    <div class="dir-card-avatar">
                      ${s.avatarUrl ? `<img src="${escapeHtml(s.avatarUrl)}" alt="${escapeHtml(s.name)}" loading="lazy"/>` : escapeHtml(s.avatarEmoji || 'LM')}
                    </div>
                    <h3 class="dir-card-name">${escapeHtml(s.name)}</h3>
                    <div class="dir-card-slug">/${escapeHtml(s.slug)}</div>
                    <div class="dir-card-cta">
                      <span>${s.linksCount} Link Aktif</span>
                      <span>Buka Halaman →</span>
                    </div>
                  </div>
                </a>`;
            })
            .join('')
        : `<p style="grid-column:1/-1;text-align:center;color:#94a3b8;padding:24px 0;">Tidak ada halaman bisnis yang cocok.</p>`;

    root.innerHTML = `
      <div class="saas-page">
        <div class="saas-grid-bg" aria-hidden="true"></div>
        <div class="saas-wrap">
          <nav class="saas-nav" aria-label="Navigasi Utama">
            <a class="saas-brand" href="/">
              <img class="saas-brand-logo" src="/shared/logo.jpg" alt="Link Me" />
              <span>Link Me</span>
            </a>
            <a class="s-btn s-btn-primary s-btn-sm" href="${escapeHtml(ADMIN_URL)}" target="_blank" rel="noopener">
              Admin ${SAAS_ICONS.arrow}
            </a>
          </nav>

          <section class="saas-hero">
            <div>
              <h1 class="hero-title">
                Semua Link,<br/><span class="hero-gradient">Satu Tempat.</span>
              </h1>
              <p class="hero-desc">
                Simple, cepat, dan rapi untuk semua bisnis Anda.
              </p>
              <div class="hero-actions">
                <a class="s-btn s-btn-primary" href="#showcase">
                  Lihat Bisnis ${SAAS_ICONS.arrow}
                </a>
                <a class="s-btn s-btn-glass" href="${escapeHtml(ADMIN_URL)}" target="_blank" rel="noopener">
                  Kelola di Admin
                </a>
              </div>
            </div>

            <div class="stage-3d-wrap" id="hero-3d-wrap">
              <div class="stage-glow" aria-hidden="true"></div>
              <div class="stage-3d" id="hero-3d-stage">
                <div class="phone-3d">
                  <div class="phone-3d-screen">
                    <div class="phone-3d-notch"></div>
                    <div class="phone-3d-avatar">
                      <img src="${escapeHtml(featured?.avatarUrl || '/shared/logo.jpg')}" alt="${escapeHtml(featured?.name || 'Link Me')}" />
                    </div>
                    <div class="phone-3d-name">${escapeHtml(featured?.name || 'Link Me')}</div>
                    <div class="phone-3d-links">
                      <div class="phone-3d-btn accent"><span>WhatsApp</span><span>↗</span></div>
                      <div class="phone-3d-btn"><span>Website & Katalog</span><span>↗</span></div>
                      <div class="phone-3d-btn"><span>Instagram</span><span>↗</span></div>
                    </div>
                  </div>
                </div>

                <div class="float-card float-card-1">
                  <div class="float-icon emerald">${SAAS_ICONS.chart}</div>
                  <div>
                    <div class="float-label">Total Kunjungan</div>
                    <div class="float-val">${stats.totalViews.toLocaleString('id-ID')} Views</div>
                  </div>
                </div>

                <div class="float-card float-card-2">
                  <div class="float-icon cyan">${SAAS_ICONS.sparkles}</div>
                  <div>
                    <div class="float-label">Total Link</div>
                    <div class="float-val">${stats.totalLinks} Link Aktif</div>
                  </div>
                </div>

                <div class="float-card float-card-3">
                  <div class="float-icon indigo">${SAAS_ICONS.layers}</div>
                  <div>
                    <div class="float-label">Bisnis Aktif</div>
                    <div class="float-val">${stats.totalSites} Site</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section class="dir-section" id="showcase">
            <div class="dir-header-row">
              <h2 class="dir-title">Bisnis Aktif</h2>
              <div class="dir-search-wrap">
                <span class="dir-search-icon" aria-hidden="true">${SAAS_ICONS.search}</span>
                <input class="dir-search" id="dir-search-input" type="search" aria-label="Cari bisnis" placeholder="Cari bisnis..." />
              </div>
            </div>

            <div class="dir-grid" id="dir-grid">
              ${renderCards(allSites)}
            </div>
          </section>

          <footer class="saas-footer">
            <span style="display:inline-flex;align-items:center;gap:8px;">
              <img src="/shared/logo.jpg" alt="Link Me" style="width:20px;height:20px;border-radius:6px;object-fit:cover;"/>
              <span>Link Me © ${new Date().getFullYear()}</span>
            </span>
          </footer>
        </div>
      </div>
    `;

    // Interactive 3D perspective tilt on hero stage (desktop pointer)
    const stageWrap = document.getElementById('hero-3d-wrap');
    const stage3d = document.getElementById('hero-3d-stage');
    if (stageWrap && stage3d && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stageWrap.addEventListener('pointermove', (e) => {
        stage3d.classList.add('is-tilting');
        const rect = stageWrap.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        stage3d.style.transform = `rotateY(${(-10 + x * 18).toFixed(2)}deg) rotateX(${(6 - y * 14).toFixed(2)}deg)`;
      });
      stageWrap.addEventListener('pointerleave', () => {
        stage3d.classList.remove('is-tilting');
        stage3d.style.transform = '';
      });
    }

    // Live search filter
    document.getElementById('dir-search-input')?.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const filtered = q
        ? allSites.filter(
            (s) =>
              (s.name || '').toLowerCase().includes(q) ||
              (s.slug || '').toLowerCase().includes(q) ||
              (s.category || '').toLowerCase().includes(q)
          )
        : allSites;
      document.getElementById('dir-grid').innerHTML = renderCards(filtered);
    });
  } catch (err) {
    root.innerHTML = `
      <div class="pub-notfound">
        <h1>Tidak dapat terhubung ke server</h1>
        <p>Pastikan Link Me API berjalan di ${escapeHtml(API_URL)}.</p>
      </div>
    `;
  }
}

async function renderSitePage(siteSlug) {
  try {
    const res = await fetch(`${API_URL}/api/public/sites/${encodeURIComponent(siteSlug)}`);
    if (!res.ok) {
      root.innerHTML = `
        <div class="pub-notfound">
          <h1>Halaman tidak ditemukan</h1>
          <p>Slug <strong>/${escapeHtml(siteSlug)}</strong> belum terdaftar atau sedang dalam mode draft.</p>
          <a class="dir-admin-btn" href="/">Lihat Semua Halaman Link Me</a>
        </div>
      `;
      return;
    }

    const { site } = await res.json();
    document.title = `${site.name} — Link Me`;
    root.innerHTML = renderLinkMePage(site, { isPreview: false, apiBase: API_URL });

    // Track page view
    trackEvent(site.slug, 'view');

    // Track link clicks & interactive spotlight hover effect
    root.querySelectorAll('.lm-btn').forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        const rect = btn.getBoundingClientRect();
        btn.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        btn.style.setProperty('--my', `${e.clientY - rect.top}px`);
      });
    });

    root.querySelectorAll('[data-track-click="1"]').forEach((el) => {
      el.addEventListener('click', () => {
        trackEvent(site.slug, 'click', el.dataset.blockId || null);
      });
    });

    // Share & QR buttons
    root.querySelector('[data-action="open-share"]')?.addEventListener('click', () => openShareModal(site));
    root.querySelector('[data-action="open-qr"]')?.addEventListener('click', () => openQRModal(site));

    // Lead capture forms
    root.querySelectorAll('.lm-lead-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('.lm-lead-submit');
        const feedback = form.parentElement.querySelector('.lm-lead-feedback');
        const formData = new FormData(form);
        btn.disabled = true;
        const origText = btn.textContent;
        btn.textContent = 'Mengirim...';
        try {
          const r = await fetch(`${API_URL}/api/public/sites/${encodeURIComponent(site.slug)}/leads`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              blockId: form.dataset.blockId,
              name: formData.get('name'),
              contact: formData.get('contact'),
              note: formData.get('note')
            })
          });
          if (!r.ok) throw new Error('Gagal mengirim data.');
          form.reset();
          feedback.hidden = false;
          feedback.textContent = 'Terima kasih! Data Anda berhasil dikirim.';
          showToast('Terkirim!');
        } catch (err) {
          feedback.hidden = false;
          feedback.style.color = '#ef4444';
          feedback.textContent = err.message || 'Terjadi kesalahan.';
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
    });
  } catch {
    root.innerHTML = `
      <div class="pub-notfound">
        <h1>Gagal memuat halaman</h1>
        <p>Pastikan server API aktif.</p>
      </div>
    `;
  }
}

if (slug) {
  renderSitePage(slug);
} else {
  renderDirectory();
}
