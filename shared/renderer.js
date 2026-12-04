import { resolveTheme, BUTTON_RADII } from './themes.js';
import { SOCIAL_ICONS, UI_ICONS } from './icons.js';

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isBlockVisibleNow(block, now = Date.now()) {
  if (block.active === false) return false;
  if (block.scheduleStart) {
    const start = Date.parse(block.scheduleStart);
    if (!Number.isNaN(start) && now < start) return false;
  }
  if (block.scheduleEnd) {
    const end = Date.parse(block.scheduleEnd);
    if (!Number.isNaN(end) && now > end) return false;
  }
  return true;
}

export function buildEmbedUrl(rawUrl = '') {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    return { kind: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }
  const spMatch = url.match(/open\.spotify\.com\/(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
  if (spMatch) {
    return { kind: 'spotify', src: `https://open.spotify.com/embed/${spMatch[1]}/${spMatch[2]}` };
  }
  return null;
}

export function buildWhatsAppUrl(phone = '', message = '') {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  const clean = digits.startsWith('0') ? '62' + digits.slice(1) : digits;
  const qs = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${clean}${qs}`;
}

export function getThemeVars(siteTheme) {
  const t = resolveTheme(siteTheme);
  const radiusObj = BUTTON_RADII.find((r) => r.id === t.btnRadius) || BUTTON_RADII[1];
  const bg = t.bgType === 'gradient' && t.bgGradient ? t.bgGradient : t.bgColor;
  const vars = [
    `--lm-bg: ${bg}`,
    `--lm-text: ${t.textColor}`,
    `--lm-muted: ${t.mutedColor}`,
    `--lm-card-bg: ${t.cardBg}`,
    `--lm-card-border: ${t.cardBorder}`,
    `--lm-btn-bg: ${t.btnBg}`,
    `--lm-btn-text: ${t.btnText}`,
    `--lm-btn-border: ${t.btnBorder}`,
    `--lm-accent: ${t.accentColor}`,
    `--lm-radius: ${radiusObj.px}`,
    `--lm-font: ${t.fontFamily}`
  ];
  return { theme: t, styleAttr: vars.join('; ') };
}

function buildBlockStyle(block) {
  const parts = [];
  if (block.btnBg) parts.push(`background:${escapeHtml(block.btnBg)}`);
  if (block.btnText) parts.push(`color:${escapeHtml(block.btnText)}`);
  if (block.btnBorder) parts.push(`border-color:${escapeHtml(block.btnBorder)}`);
  return parts.join(';');
}

function buildThumbStyle(block) {
  const parts = [];
  if (block.iconBg) parts.push(`background:${escapeHtml(block.iconBg)}`);
  if (block.iconColor) parts.push(`color:${escapeHtml(block.iconColor)}`);
  else if (block.btnText) parts.push(`color:${escapeHtml(block.btnText)}`);
  return parts.length ? ` style="${parts.join(';')}"` : '';
}

export function renderLinkMePage(site, options = {}) {
  const { isPreview = false, showBranding = true, apiBase = '' } = options;
  const { theme, styleAttr } = getThemeVars(site.theme);
  const btnStyleClass = `lm-btn-style-${theme.btnStyle || 'filled'}`;
  const avatarShapeClass = `lm-avatar-${theme.avatarShape || 'circle'}`;
  const hoverClass = `lm-hover-${theme.hoverEffect || 'lift'}`;
  const densityClass = `lm-density-${theme.density || 'normal'}`;
  const alignClass = theme.profileAlign === 'left' ? 'lm-profile-left' : '';
  const hasBgImage = Boolean(theme.bgImage);
  const bgImageStyle = hasBgImage ? `; background-image: url('${escapeHtml(theme.bgImage)}')` : '';

  const initials = (site.name || 'LM')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();

  const avatarHtml = site.avatarUrl
    ? `<img src="${escapeHtml(site.avatarUrl)}" alt="${escapeHtml(site.name)}"/>`
    : escapeHtml(site.avatarEmoji || initials);

  const socials = (site.socials || []).filter((s) => s.url && s.url.trim());
  const socialsHtml = socials.length
    ? `<div class="lm-socials">
        ${socials
          .map((s) => {
            const icon = SOCIAL_ICONS[s.platform] || UI_ICONS.link;
            return `<a class="lm-social-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(s.platform)}" data-social="${escapeHtml(s.platform)}">${icon}</a>`;
          })
          .join('')}
      </div>`
    : '';

  const visibleBlocks = (site.blocks || [])
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .filter((b) => (isPreview ? b.active !== false : isBlockVisibleNow(b)));

  const blocksHtml = visibleBlocks
    .map((block, index) => {
      const type = block.type || 'link';
      const stagger = `style="--i:${index}"`;

      if (type === 'header') {
        return `<div class="lm-block-header lm-stagger" ${stagger}>${escapeHtml(block.title || 'Links')}</div>`;
      }

      if (type === 'featured') {
        const href = isPreview ? '#preview' : escapeHtml(block.url || '#');
        const target = isPreview ? '' : 'target="_blank" rel="noopener noreferrer"';
        return `
          <a class="lm-featured-card lm-stagger" ${stagger} href="${href}" ${target} data-block-id="${escapeHtml(block.id)}" data-track-click="1">
            ${block.imageUrl ? `<img src="${escapeHtml(block.imageUrl)}" alt="${escapeHtml(block.title)}"/>` : ''}
            <div class="lm-featured-overlay">
              <div class="lm-featured-top">
                ${block.badge ? `<span class="lm-badge">${escapeHtml(block.badge)}</span>` : '<span></span>'}
              </div>
              <div class="lm-featured-bottom">
                <div class="lm-featured-title">${escapeHtml(block.title || 'Featured Link')}</div>
                <span class="lm-featured-arrow">${UI_ICONS.arrowUpRight}</span>
              </div>
            </div>
          </a>`;
      }

      if (type === 'whatsapp') {
        const waUrl = buildWhatsAppUrl(block.phone || block.url, block.message || '');
        const href = isPreview ? '#preview' : escapeHtml(waUrl);
        const target = isPreview ? '' : 'target="_blank" rel="noopener noreferrer"';
        const customStyle = buildBlockStyle(block);
        const styleStr = `style="--i:${index}${customStyle ? ';' + customStyle : ''}"`;
        const thumbStyle = buildThumbStyle(block);
        return `
          <a class="lm-btn lm-wa-btn lm-stagger ${block.highlight ? 'lm-btn-highlight' : ''}" ${styleStr} href="${href}" ${target} data-block-id="${escapeHtml(block.id)}" data-track-click="1">
            <div class="lm-btn-thumb"${thumbStyle}>${SOCIAL_ICONS.whatsapp}</div>
            <div class="lm-btn-title-wrap">
              <span class="lm-btn-title">${escapeHtml(block.title || 'Chat WhatsApp')}</span>
              ${block.badge ? `<span class="lm-badge">${escapeHtml(block.badge)}</span>` : ''}
            </div>
            <span class="lm-btn-arrow">${UI_ICONS.arrowUpRight}</span>
          </a>`;
      }

      if (type === 'embed') {
        const embed = buildEmbedUrl(block.url);
        if (!embed) {
          return `<div class="lm-embed-card lm-stagger" ${stagger}><div class="lm-embed-title">${escapeHtml(block.title || 'Media Embed')}</div></div>`;
        }
        return `
          <div class="lm-embed-card lm-stagger" ${stagger}>
            ${block.title ? `<div class="lm-embed-title">${escapeHtml(block.title)}</div>` : ''}
            <iframe class="lm-embed-frame ${embed.kind === 'spotify' ? 'lm-embed-spotify' : ''}" src="${escapeHtml(embed.src)}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>
          </div>`;
      }

      if (type === 'lead_form') {
        return `
          <div class="lm-lead-card lm-stagger" ${stagger} data-lead-block="${escapeHtml(block.id)}">
            <h3 class="lm-lead-title">${escapeHtml(block.title || 'Dapatkan Info & Promo')}</h3>
            <form class="lm-lead-form" data-site-slug="${escapeHtml(site.slug)}" data-block-id="${escapeHtml(block.id)}" data-api-base="${escapeHtml(apiBase)}">
              <input class="lm-lead-input" name="name" type="text" placeholder="Nama lengkap" required ${isPreview ? 'disabled' : ''}/>
              <input class="lm-lead-input" name="contact" type="text" placeholder="Email atau No. WhatsApp" required ${isPreview ? 'disabled' : ''}/>
              <button class="lm-lead-submit" type="submit" ${isPreview ? 'disabled' : ''}>${escapeHtml(block.buttonText || 'Kirim')}</button>
            </form>
            <div class="lm-lead-feedback" hidden></div>
          </div>`;
      }

      // Default: Ultra-clean, Title-Only Link Button (with per-button color support)
      const href = isPreview ? '#preview' : escapeHtml(block.url || '#');
      const target = isPreview ? '' : 'target="_blank" rel="noopener noreferrer"';
      const hasThumb = Boolean(block.thumbnailUrl || block.icon);
      const customStyle = buildBlockStyle(block);
      const styleStr = `style="--i:${index}${customStyle ? ';' + customStyle : ''}"`;
      const thumbStyle = buildThumbStyle(block);
      return `
        <a class="lm-btn ${btnStyleClass} lm-stagger ${block.highlight ? 'lm-btn-highlight' : ''}" ${styleStr} href="${href}" ${target} data-block-id="${escapeHtml(block.id)}" data-track-click="1">
          ${
            hasThumb
              ? `<div class="lm-btn-thumb"${thumbStyle}>${block.thumbnailUrl ? `<img src="${escapeHtml(block.thumbnailUrl)}" alt=""/>` : escapeHtml(block.icon)}</div>`
              : `<span class="lm-btn-thumb-empty"></span>`
          }
          <div class="lm-btn-title-wrap">
            <span class="lm-btn-title">${escapeHtml(block.title || 'Untitled Link')}</span>
            ${block.badge ? `<span class="lm-badge">${escapeHtml(block.badge)}</span>` : ''}
          </div>
          <span class="lm-btn-arrow">${UI_ICONS.arrowUpRight}</span>
        </a>`;
    })
    .join('');

  return `
    <div class="lm-canvas ${hoverClass} ${densityClass} ${hasBgImage ? 'lm-has-bg-image' : ''}" style="${styleAttr}${bgImageStyle}">
      ${
        !hasBgImage
          ? `<div class="lm-ambient" aria-hidden="true"><div class="lm-orb lm-orb-1"></div><div class="lm-orb lm-orb-2"></div></div>`
          : ''
      }
      <div class="lm-shell">
        <div class="lm-topbar">
          ${
            site.statusText
              ? `<div class="lm-status-pill"><span class="lm-status-dot"></span><span>${escapeHtml(site.statusText)}</span></div>`
              : '<div></div>'
          }
          <div class="lm-icon-actions">
            <button class="lm-icon-btn" type="button" data-action="open-qr" title="QR Code">${UI_ICONS.qr}</button>
            <button class="lm-icon-btn" type="button" data-action="open-share" title="Bagikan">${UI_ICONS.share}</button>
          </div>
        </div>

        <header class="lm-profile ${alignClass}">
          <div class="lm-avatar-wrap ${avatarShapeClass}">
            <div class="lm-avatar">${avatarHtml}</div>
          </div>
          <div class="lm-name-row">
            <h1 class="lm-name">${escapeHtml(site.name || 'Link Me')}</h1>
            ${site.verified ? `<span class="lm-verified" title="Verified">${UI_ICONS.verified}</span>` : ''}
          </div>
          ${site.bio ? `<p class="lm-bio">${escapeHtml(site.bio)}</p>` : ''}
          ${socialsHtml}
        </header>

        <main class="lm-blocks">
          ${blocksHtml || '<p style="text-align:center;opacity:0.55;font-size:13.5px;">Belum ada link.</p>'}
        </main>

        ${
          showBranding && site.showBranding !== false
            ? `<footer class="lm-footer"><a class="lm-footer-pill" href="/" ${isPreview ? 'onclick="return false"' : ''}><img class="lm-footer-logo" src="/shared/logo.jpg" alt="Link Me"/><span>Link Me</span></a></footer>`
            : ''
        }
      </div>
    </div>
  `;
}
