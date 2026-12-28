(function () {
  const TP = window.TP = window.TP || {};
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const DEFAULT_SETTINGS = {
    version: 2,
    // system / light / dark；跟随系统时监听系统主题变化。
    theme: 'system',
    statusStyle: 'uniform',
    iconStyle: 'uniform',
    chatSkin: 'default',
    fontScale: 100,
    systemTextColor: 'auto',
    forumNetizenChance: 15,
    countdownDate: null,
    countdownContactId: null,
    appWheelSide: 'left',
    momentsChance: 20,
    momentsIntervalMin: 30,
    momentsIntervalMax: 60,
    forumIntervalMin: 30,
    forumIntervalMax: 60,
    wallpaper: null,
    lockWallpaper: null,
    musicFloatEnabled: true,
    fontCss: '',
    customFont: null,
    user: {
      name: '',
      bio: '',
      avatar: null
    },
    api: {
      enabled: false,
      baseUrl: '',
      apiKey: '',
      model: '',
      temperature: 0.85
    },
    translateEnabled: false,
    installedApps: null,
    homeOrder: null,
    dockApps: ['contacts', 'weibo', 'cards', 'music'],
    forumFollowing: [],
    announcementSeen: '',
    anniversaries: [],
    notify: {
      background: false,
      keepAlive: 'silent',
      system: true,
      videoCall: true
    },
    lock: {
      enabled: false,
      passwordHash: '',
      passwordLength: 0,
      updatedAt: null
    },
    notifications: true,
    createdAt: Date.now()
  };

  TP.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  TP.settings = null;
  TP.screens = TP.screens || {};
  TP.apps = {
    settings: { name: '设置', route: 'settings', icon: 'gear', c1: '#a7abb6', c2: '#565b68', category: '系统', desc: '美化、AI、世界书与数据，都可以在这里管理。' },
    store: { name: 'App Store', route: 'store', icon: 'grid', c1: '#49a6ff', c2: '#1463d6', category: '系统', desc: '发现 Tart 世界里的每一件小工具。' },
    mail: { name: 'Tart信箱', route: 'mail', icon: 'mail-open', c1: '#f3b96d', c2: '#c87539', category: '社交', desc: '写一封慢一点的信，等一封有温度的回信。' },
    music: { name: 'Tart音乐', route: 'music', icon: 'music-note', c1: '#f08a9e', c2: '#c94763', category: '生活', desc: '把本地音乐装进口袋，也把片刻安静留给自己。' },
    whitenoise: { name: '白噪音', route: 'whitenoise', icon: 'headphones', c1: '#9fc6d8', c2: '#4d7c96', category: '生活', desc: '导入本地 MP3 白噪音，可定时关闭并显示在音乐悬浮栏。' },
    delivery: { name: '袋鼠外卖', route: 'delivery', icon: 'delivery', c1: '#f5c15c', c2: '#d9852f', category: '生活', desc: '让角色去跑外卖赚取收益，第二天领取。' },
    wallet: { name: '钱包', route: 'wallet', icon: 'wallet', c1: '#e8c66b', c2: '#a9772f', category: '生活', desc: '查看私房钱、外卖收益和转账余额。' },
    shop: { name: '商店', route: 'shop', icon: 'store', c1: '#b6a5e8', c2: '#7059b0', category: '生活', desc: '用钱包里的钱购买商品，也可以自定义商品。' },
    photos: { name: '相册', route: 'photos', icon: 'photos', c1: '#72c8bd', c2: '#3c7d9a', category: '生活', desc: '收藏画面，也收藏画面里的那天。' },
    divination: { name: '心灵求索', route: 'divination', icon: 'moon-stars', c1: '#a38bf0', c2: '#6354a9', category: '灵感', desc: '塔罗与雷诺曼，给心里那个没有说出口的问题一点回声。' },
    calendar: { name: '日历', route: 'calendar', icon: 'calendar', c1: '#f0b8c8', c2: '#b56d8a', category: '生活', desc: '选择在一起的日子，倒数日会自动计算每天的天数。' },
    contacts: { name: 'Tart联系人', route: 'contacts', icon: 'users', c1: '#74cb88', c2: '#2f9b5f', category: '社交', desc: '聊天、添加角色和朋友圈，都住在这里。' },
    cards: { name: '字卡库', route: 'cards', icon: 'cards', c1: '#7f9ef4', c2: '#4f5fb6', category: '灵感', desc: '把喜欢的词句做成字卡，反复温习，慢慢内化。' },
    weibo: { name: 'Tart论坛', route: 'weibo', icon: 'hash-round', c1: '#ffb15d', c2: '#e46d27', category: '社交', desc: '角色与网友的讨论场，角色会拿起字卡发言。' },
    characters: { name: '角色档案', route: 'characters', icon: 'user', c1: '#c1a0df', c2: '#7a5ba6', category: '灵感', desc: '为每个角色留下姓名、性别、年龄、性格、外貌与背景故事。' },
    guide: { name: '使用指南', route: 'guide', icon: 'help', c1: '#8dd3c0', c2: '#4c9a88', category: '系统', desc: '第一次打开 Tart？从这里开始。' }
  };

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function deepMerge(base, extra) {
    if (Array.isArray(base)) return Array.isArray(extra) ? extra.slice() : base.slice();
    if (base && typeof base === 'object') {
      const out = { ...base };
      if (extra && typeof extra === 'object') {
        Object.keys(extra).forEach(k => {
          if (extra[k] !== undefined) out[k] = deepMerge(base[k], extra[k]);
        });
      }
      return out;
    }
    return extra !== undefined ? extra : base;
  }

  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
  const random = (min, max) => Math.random() * (max - min) + min;
  const randomInt = (min, max) => Math.floor(random(min, max + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function debounce(fn, delay = 250) {
    let t;
    const wrapped = (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), delay);
    };
    wrapped.cancel = () => clearTimeout(t);
    return wrapped;
  }

  function formatTime(ts) {
    return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
  }
  function formatDate(ts, withYear = false) {
    const d = new Date(ts);
    return new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) }).format(d);
  }
  function formatDateFull(ts) {
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
  }
  function isSameDay(a, b) {
    const da = new Date(a), db = new Date(b);
    return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
  }
  function chatTime(ts) {
    const now = Date.now();
    const d = new Date(ts);
    if (isSameDay(ts, now)) return formatTime(ts);
    if (isSameDay(ts, now - 86400000)) return `昨天 ${formatTime(ts)}`;
    if (now - ts < 7 * 86400000) return new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(d) + ' ' + formatTime(ts);
    return `${d.getMonth() + 1}月${d.getDate()}日 ${formatTime(ts)}`;
  }
  function relativeTime(ts) {
    const diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
    if (diff < 86400000 * 7) return `${Math.floor(diff / 86400000)}天前`;
    return formatDate(ts);
  }
  function todayLabel() {
    const d = new Date();
    const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(d);
    const week = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(d);
    return `${date} · ${week}`;
  }
  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 22) return '晚上好';
    return '晚安';
  }
  function bytes(n) {
    if (!Number.isFinite(n)) return '—';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }
  function escAttr(str) {
    return esc(str).replace(/`/g, '&#96;');
  }

  function avatar(entity, size = 44, cls = '') {
    const rawName = entity && entity.name ? String(entity.name).trim() : '';
    const name = rawName || '';
    const src = (entity && entity.avatar) || (!entity?.placeholder && name ? TP.art.avatar(name, 0) : '');
    if (!src) {
      return `<span class="avatar avatar-placeholder ${cls}" style="width:${size}px;height:${size}px" aria-label="${escAttr(name || '未设置头像')}">${TP.icon('user', Math.round(size * 0.44))}</span>`;
    }
    return `<span class="avatar ${cls}" style="width:${size}px;height:${size}px"><img src="${escAttr(src)}" alt="${escAttr(name || '头像')}" loading="lazy"></span>`;
  }

  function appIconHTML(app, size = 60) {
    return `<span class="app-icon" style="--icon-size:${size}px" aria-hidden="true">
      <span class="app-icon-symbol">${TP.icon(app.icon, Math.round(size * 0.44))}</span>
    </span>`;
  }

  async function loadSettings() {
    const saved = await TP.db.getMeta('settings', null);
    TP.settings = deepMerge(DEFAULT_SETTINGS, saved || {});
    // 迁移旧版外观字段，并移除主题选择概念。
    // The appearance selectors were removed; both surfaces now use one fixed
    // translucent-white/black-icon treatment.
    TP.settings.statusStyle = 'uniform';
    TP.settings.iconStyle = 'uniform';
    TP.settings.theme = ['system', 'light', 'dark'].includes(TP.settings.theme) ? TP.settings.theme : 'system';
    TP.settings.systemTextColor = TP.settings.systemTextColor === 'auto' || /^#[0-9a-f]{6}$/i.test(TP.settings.systemTextColor || '') ? (TP.settings.systemTextColor || 'auto') : 'auto';
    TP.settings.chatSkin = ['ios6', 'pink', 'sms', 'liquid'].includes(TP.settings.chatSkin) ? TP.settings.chatSkin : 'default';
    TP.settings.fontScale = Math.min(130, Math.max(80, Number(TP.settings.fontScale) || 100));
    TP.settings.forumNetizenChance = Math.min(20, Math.max(10, Number(TP.settings.forumNetizenChance) || 15));
    const savedFont = TP.settings.customFont;
    const validFont = savedFont && typeof savedFont === 'object' && (
      (String(savedFont.dataUrl || '').startsWith('data:font') && { ...(savedFont || {}), faces: [{ dataUrl: savedFont.dataUrl, format: savedFont.format, fileName: savedFont.fileName }] }) ||
      (Array.isArray(savedFont.faces) && savedFont.faces.length && savedFont.faces[0] && String(savedFont.faces[0].dataUrl || '').startsWith('data:font') ? savedFont : null)
    );
    TP.settings.customFont = validFont || null;
    TP.settings.lock = TP.settings.lock || { enabled: false, passwordHash: '', passwordLength: 0 };
    if (!Array.isArray(TP.settings.installedApps)) {
      // Keep existing apps installed, but make the new white-noise app an
      // explicit App Store install.
      TP.settings.installedApps = Object.keys(TP.apps)
        .filter(key => !['whitenoise', 'delivery', 'wallet', 'shop'].includes(key));
      await TP.db.setMeta('settings', TP.settings);
    }
    if (TP.settings.homeOrder && !Array.isArray(TP.settings.homeOrder)) TP.settings.homeOrder = null;
    if (!Array.isArray(TP.settings.dockApps)) TP.settings.dockApps = ['contacts', 'weibo', 'cards', 'music'];
    if (!Array.isArray(TP.settings.forumFollowing)) TP.settings.forumFollowing = [];
    if (!Array.isArray(TP.settings.anniversaries)) TP.settings.anniversaries = [];
    if (!TP.settings.notify || typeof TP.settings.notify !== 'object') {
      TP.settings.notify = { background: false, keepAlive: 'silent', system: true, videoCall: true };
    }
    TP.settings.notify.keepAlive = ['silent', 'pip'].includes(TP.settings.notify.keepAlive) ? TP.settings.notify.keepAlive : 'silent';
    TP.settings.user = TP.settings.user || { name: '', bio: '', avatar: null };
    TP.settings.user.name = TP.settings.user.name === '林晚' ? '' : (TP.settings.user.name || '');
    if (saved && saved.user && saved.user.name === '林晚') {
      TP.settings.user = { name: '', bio: '', avatar: null };
    }
    delete TP.settings.appearance;
    delete TP.settings.homeQuote;
    applyTheme();
    return TP.settings;
  }

  async function updateSettings(patch) {
    TP.settings = deepMerge(TP.settings, patch);
    await TP.db.setMeta('settings', TP.settings);
    applyTheme();
    window.dispatchEvent(new CustomEvent('tp:settings'));
    return TP.settings;
  }

  const PROTECTED_APPS = new Set(['store']);
  function installedAppKeys() {
    const all = Object.keys(TP.apps);
    if (!Array.isArray(TP.settings.installedApps)) return all;
    return all.filter(key => PROTECTED_APPS.has(key) || TP.settings.installedApps.includes(key));
  }
  function isAppInstalled(key) {
    if (PROTECTED_APPS.has(key)) return !!TP.apps[key];
    return !!TP.apps[key] && installedAppKeys().includes(key);
  }
  async function setAppInstalled(key, installed) {
    if (!TP.apps[key]) return false;
    if (PROTECTED_APPS.has(key) && !installed) return false;
    const current = new Set(installedAppKeys());
    if (installed) current.add(key);
    else current.delete(key);
    for (const protectedKey of PROTECTED_APPS) if (TP.apps[protectedKey]) current.add(protectedKey);
    await updateSettings({ installedApps: Array.from(current) });
    return true;
  }

  function colorWithAlpha(hex, alpha) {
    const raw = String(hex || '').replace('#', '');
    const full = raw.length === 3 ? raw.split('').map(ch => ch + ch).join('') : raw;
    if (!/^[0-9a-f]{6}$/i.test(full)) return `rgba(27, 27, 34, ${alpha})`;
    const n = parseInt(full, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function effectiveTheme() {
    const mode = TP.settings ? TP.settings.theme : 'system';
    if (mode === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return mode;
  }

  function forceFontCss(css) {
    let source = String(css || '').trim();
    if (source && !source.includes('{')) source = `html, body, * { ${source} }`;
    const scoped = source.replace(/([^{}]+)\{/g, (match, selector) => {
      const sel = selector.trim();
      if (!sel || sel.startsWith('@')) return match;
      return `${sel} {`;
    });
    return scoped.replace(/([a-zA-Z-]+)\s*:\s*([^;{}]+)(;|(?=}))/g, (match, prop, value, end) => {
      const val = value.trim();
      if (!val || /!important/i.test(val)) return match;
      return `${prop}: ${val} !important${end === ';' ? ';' : ''}`;
    });
  }

  function applyTheme() {
    if (!TP.settings) return;
    const root = document.documentElement;
    const mode = effectiveTheme();
    root.dataset.theme = mode;
    root.dataset.statusStyle = 'uniform';
    root.dataset.iconStyle = 'uniform';
    root.dataset.themeMode = TP.settings.theme || 'system';
    const fontScale = Math.min(130, Math.max(80, Number(TP.settings.fontScale) || 100));
    root.style.setProperty('--font-scale', String(fontScale / 100));
    root.style.setProperty('--font-scale-inv', String(100 / fontScale));
    root.dataset.fontScale = String(fontScale);
    const customText = /^#[0-9a-f]{6}$/i.test(TP.settings.systemTextColor || '') ? TP.settings.systemTextColor : '';
    const homeText = customText || (TP.settings.wallpaper ? '#ffffff' : '#1b1b22');
    root.style.setProperty('--system-text', homeText);
    root.style.setProperty('--system-text-2', colorWithAlpha(homeText, 0.58));
    root.style.setProperty('--system-text-3', colorWithAlpha(homeText, 0.36));
    if (customText) {
      root.style.setProperty('--text', customText);
      root.style.setProperty('--text-2', colorWithAlpha(customText, 0.68));
      root.style.setProperty('--text-3', colorWithAlpha(customText, 0.46));
      root.dataset.customText = '1';
    } else {
      root.style.removeProperty('--text');
      root.style.removeProperty('--text-2');
      root.style.removeProperty('--text-3');
      delete root.dataset.customText;
    }
    delete root.dataset.style;
    if (TP.settings.wallpaper) {
      root.style.setProperty('--wallpaper-image', `url("${TP.settings.wallpaper}")`);
      root.classList.add('has-custom-wallpaper');
    } else {
      root.style.removeProperty('--wallpaper-image');
      root.classList.remove('has-custom-wallpaper');
    }
    const oldStyle = document.getElementById('customUserCss');
    if (oldStyle) oldStyle.remove();
    let fontStyle = document.getElementById('fontUserCss');
    if (TP.settings.fontCss && String(TP.settings.fontCss).trim()) {
      if (!fontStyle) {
        fontStyle = document.createElement('style');
        fontStyle.id = 'fontUserCss';
        document.head.appendChild(fontStyle);
      }
      fontStyle.textContent = forceFontCss(TP.settings.fontCss).replace(/<\/style/gi, '<\\/style');
    } else if (fontStyle) {
      fontStyle.remove();
    }
    let fileFontStyle = document.getElementById('fontFileCss');
    const uploadedFont = TP.settings.customFont;
    const fontFaces = uploadedFont ? (Array.isArray(uploadedFont.faces) && uploadedFont.faces.length
      ? uploadedFont.faces
      : [{ dataUrl: uploadedFont.dataUrl, format: uploadedFont.format }]).filter(face => face && face.dataUrl) : [];
    if (fontFaces.length) {
      if (!fileFontStyle) {
        fileFontStyle = document.createElement('style');
        fileFontStyle.id = 'fontFileCss';
        document.head.appendChild(fileFontStyle);
      }
      const faceRules = fontFaces.map(face => {
        const format = face.format === 'opentype' ? 'opentype' : 'truetype';
        return `@font-face { font-family: "TartUploadedFont"; src: url("${face.dataUrl}") format("${format}"); font-display: swap; }`;
      }).join('\n');
      fileFontStyle.textContent = `${faceRules}\nhtml body, html body * { font-family: "TartUploadedFont", -apple-system, "PingFang SC", sans-serif !important; }`;
    } else if (fileFontStyle) {
      fileFontStyle.remove();
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#0a0b10' : '#eceef5');
  }

  function watchColorScheme() {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => { if (TP.settings && TP.settings.theme === 'system') applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', handler);
    else mq.addListener(handler);
  }

  /* ---------- toasts & modals ---------- */
  function toast(message, options = {}) {
    const { type = '', duration = 2400, icon } = options;
    const root = $('#toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type ? 'toast-' + type : ''}`;
    const glyph = icon ? TP.icon(icon, 16) : (type === 'success' ? TP.icon('check', 16) : type === 'error' ? TP.icon('x', 16) : '');
    el.innerHTML = `${glyph}<span>${esc(message)}</span>`;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function lockBodyScroll() {
    const root = $('#screenRoot');
    if (root) root.classList.add('modal-open');
  }
  function unlockBodyScroll() {
    const root = $('#screenRoot');
    if (!root || !$('.modal-backdrop', $('#modalRoot'))) root && root.classList.remove('modal-open');
  }

  function modal(contentHtml, options = {}) {
    const { className = '', dismissible = true, onClose = null, type = 'sheet' } = options;
    const root = $('#modalRoot');
    const backdrop = document.createElement('div');
    backdrop.className = `modal-backdrop ${type === 'center' ? 'modal-center' : ''}`;
    backdrop.innerHTML = `<div class="modal-card ${className}" role="dialog" aria-modal="true">${contentHtml}</div>`;
    root.appendChild(backdrop);
    lockBodyScroll();
    requestAnimationFrame(() => backdrop.classList.add('open'));
    let closed = false;
    const close = (result) => {
      if (closed) return;
      closed = true;
      backdrop.classList.remove('open');
      // Stop the closing backdrop from swallowing taps on the page underneath.
      backdrop.style.pointerEvents = 'none';
      setTimeout(() => {
        backdrop.remove();
        unlockBodyScroll();
        if (onClose) onClose(result);
      }, 260);
      document.removeEventListener('keydown', onKey);
    };
    function onKey(e) {
      if (e.key === 'Escape' && dismissible) close(null);
    }
    document.addEventListener('keydown', onKey);
    if (dismissible) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close(null);
      });
    }
    backdrop.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => close(null));
    });
    return { el: backdrop, card: backdrop.querySelector('.modal-card'), close };
  }

  function sheet({ title = '', subtitle = '', body = '', footer = '', className = '', dismissible = true, onMount, onClose }) {
    const content = `
      <div class="sheet-grabber"></div>
      ${title || subtitle ? `<div class="sheet-heading">${title ? `<h3>${esc(title)}</h3>` : ''}${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>` : ''}
      <div class="sheet-body">${body}</div>
      ${footer ? `<div class="sheet-footer">${footer}</div>` : ''}
    `;
    const handle = modal(content, { className: `sheet-card ${className}`, dismissible, onClose });
    handle.card.classList.add('sheet');
    if (onMount) onMount(handle.card, handle);
    return handle;
  }

  function dialog({ title = '', message = '', confirmText = '确定', cancelText = '取消', danger = false, hideCancel = false }) {
    return new Promise(resolve => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        handle.close(value);
        resolve(value);
      };
      const handle = modal(`
        <div class="dialog">
          ${title ? `<h3>${esc(title)}</h3>` : ''}
          ${message ? `<p>${message}</p>` : ''}
          <div class="dialog-actions ${hideCancel ? 'single' : ''}">
            ${hideCancel ? '' : `<button class="btn btn-ghost" data-cancel>${esc(cancelText)}</button>`}
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${esc(confirmText)}</button>
          </div>
        </div>`, { type: 'center', dismissible: true, onClose: () => { if (!settled) { settled = true; resolve(false); } } });
      handle.card.querySelector('[data-confirm]').addEventListener('click', () => finish(true));
      const cancel = handle.card.querySelector('[data-cancel]');
      if (cancel) cancel.addEventListener('click', () => finish(false));
    });
  }

  function alert({ title = '', message = '', confirmText = '知道了' }) {
    return dialog({ title, message, confirmText, hideCancel: true });
  }

  function actionSheet({ title = '', options = [] }) {
    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        // Android Edge can leave the sheet's backdrop on screen during the
        // close transition; remove it immediately so it cannot cover the
        // composer or the chat back button.
        handle.el.remove();
        handle.close();
        resolve(value);
      };
      const body = `<div class="action-list">${options.map((o, i) => `
        <button class="action-item ${o.danger ? 'danger' : ''}" data-action-index="${i}" ${o.disabled ? 'disabled' : ''}>
          ${o.icon ? `<span class="action-icon">${TP.icon(o.icon, 20)}</span>` : ''}
          <span>${esc(o.label)}</span>
          ${o.sub ? `<small>${esc(o.sub)}</small>` : ''}
        </button>`).join('')}</div>
        <button class="action-cancel" data-action-cancel>取消</button>`;
      const handle = modal(body, {
        className: 'action-sheet',
        onClose: () => { if (!settled) { settled = true; resolve(null); } }
      });
      handle.card.classList.add('sheet');
      handle.card.insertAdjacentHTML('afterbegin', `<div class="sheet-grabber"></div>${title ? `<div class="sheet-heading"><h3>${esc(title)}</h3></div>` : ''}`);
      handle.el.querySelectorAll('[data-action-index]').forEach(btn => {
        btn.addEventListener('click', () => {
          const opt = options[Number(btn.dataset.actionIndex)];
          if (opt && !opt.disabled) finish(opt.value !== undefined ? opt.value : opt.label);
        });
      });
      handle.el.querySelector('[data-action-cancel]').addEventListener('click', () => finish(null));
    });
  }

  function pickAlbumPhoto() {
    return new Promise(async resolve => {
      const photos = (await TP.db.all('photos')).sort((a, b) => b.createdAt - a.createdAt);
      if (!photos.length) {
        toast('相册里还没有照片，请先去相册导入', { type: 'error' });
        resolve(null);
        return;
      }
      let settled = false;
      const finish = (value, handle) => {
        if (settled) return;
        settled = true;
        if (handle) handle.close();
        resolve(value);
      };
      const body = `<div class="album-pick-grid">
        ${photos.map(p => `<button class="album-pick-item" data-photo-url="${escAttr(p.dataUrl)}">
          <img src="${escAttr(p.dataUrl)}" alt="${escAttr(p.title || '相册照片')}" loading="lazy">
          <span>${esc(p.title || '未命名')}</span>
        </button>`).join('')}
      </div>`;
      const handle = sheet({
        title: '从相册选择',
        subtitle: '照片只在本机处理',
        body,
        footer: `<button class="btn btn-ghost btn-block" data-close-modal>取消</button>`,
        onClose: () => finish(null)
      });
      handle.card.querySelectorAll('[data-photo-url]').forEach(btn => {
        btn.addEventListener('click', () => finish(btn.dataset.photoUrl, handle));
      });
    });
  }

  /* ---------- files ---------- */
  function pickFiles({ accept = '*/*', multiple = false } = {}) {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.multiple = multiple;
      input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(input);
      let done = false;
      const cleanup = () => {
        setTimeout(() => input.remove(), 500);
      };
      input.addEventListener('change', () => {
        done = true;
        resolve(Array.from(input.files || []));
        cleanup();
      });
      input.addEventListener('cancel', () => {
        if (done) return;
        done = true;
        resolve([]);
        cleanup();
      });
      input.click();
    });
  }

  function readAsDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function dataURLToBlob(dataURL) {
    const parts = String(dataURL).split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
    const binary = atob(parts[1] || '');
    const bytesArr = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytesArr[i] = binary.charCodeAt(i);
    return new Blob([bytesArr], { type: mime });
  }

  function blobToDataURL(blob) {
    return readAsDataURL(blob);
  }

  function compressImage(file, { max = 1600, quality = 0.84 } = {}) {
    return new Promise(async (resolve, reject) => {
      const name = String(file?.name || '');
      const type = String(file?.type || '').toLowerCase();
      const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
      // Android Edge can hand back an empty MIME type for gallery files.
      // Accept known image extensions instead of silently dropping them.
      const knownExt = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext);
      if (!file || (!type.startsWith('image/') && !knownExt)) {
        reject(new Error('请选择图片文件'));
        return;
      }
      if (type === 'image/gif' || ext === 'gif') {
        readAsDataURL(file).then(resolve).catch(reject);
        return;
      }
      // iOS can OOM while decoding a full 12MP camera photo just to resize it.
      // createImageBitmap can downsample during decode and avoids the huge
      // intermediate bitmap on modern Safari / Chromium.
      if (typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(file, { resizeWidth: max, resizeQuality: 'high' });
          try {
            let width = bitmap.width;
            let height = bitmap.height;
            const scale = Math.min(1, max / Math.max(width, height));
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bitmap, 0, 0, width, height);
            let data;
            try { data = canvas.toDataURL('image/webp', quality); } catch (_) { data = canvas.toDataURL('image/jpeg', quality); }
            if (!data || data === 'data:,') data = canvas.toDataURL('image/jpeg', quality);
            resolve(data);
            return;
          } finally {
            if (bitmap && bitmap.close) bitmap.close();
          }
        } catch (_) {
          // Fall through to the regular Image path below.
        }
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          const scale = Math.min(1, max / Math.max(width, height));
          width = Math.round(width * scale);
          height = Math.round(height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
          let data;
          try {
            data = canvas.toDataURL('image/webp', quality);
          } catch (_) {
            data = canvas.toDataURL('image/jpeg', quality);
          }
          if (!data || data === 'data:,') data = canvas.toDataURL('image/jpeg', quality);
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  async function compressDataUrl(dataUrl, { max = 1600, quality = 0.84 } = {}) {
    if (!dataUrl) return '';
    try {
      const blob = dataURLToBlob(dataUrl);
      const type = blob.type || 'image/jpeg';
      const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
      const file = new File([blob], `background.${ext}`, { type });
      return await compressImage(file, { max, quality });
    } catch (_) {
      return dataUrl;
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      return ok;
    }
  }

  /* ---------- UI fragments ---------- */
  function navbar(title, { back = true, right = '', subtitle = '', className = '' } = {}) {
    return `<header class="app-navbar ${className}">
      <div class="nav-leading">${back ? `<button class="nav-back js-nav-back" aria-label="返回">${TP.icon('chevron-left', 26)}</button>` : ''}</div>
      <div class="nav-title">${subtitle ? `<small>${esc(subtitle)}</small>` : ''}<span>${esc(title)}</span></div>
      <div class="nav-actions">${right}</div>
    </header>`;
  }

  function emptyState(iconName, title, text = '', action = '') {
    return `<div class="empty-state">
      <div class="empty-icon">${TP.icon(iconName, 28)}</div>
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ''}
      ${action}
    </div>`;
  }

  function statusButton(iconName, label, { className = '', title = '' } = {}) {
    return `<button class="icon-btn ${className}" title="${escAttr(title || label)}" aria-label="${escAttr(label)}">${TP.icon(iconName, 21)}</button>`;
  }

  /* ---------- router ---------- */
  const router = {
    current: { name: 'home', params: {} },
    _token: 0,
    _destroyFns: [],
    _navBusy: false,
    _routeStack: [],
    async start() {
      if (!history.state || !history.state.tpRoute) {
        history.replaceState({ tpRoute: { name: 'home', params: {} }, tpDepth: 0 }, '');
      }
      const initial = history.state.tpRoute || { name: 'home', params: {} };
      await this.render(initial, { initial: true });
      window.addEventListener('popstate', (e) => {
        const route = (e.state && e.state.tpRoute) || { name: 'home', params: {} };
        // Hardware/browser back should consume one in-app level too.
        this._routeStack.pop();
        this.render(route, { back: true });
      });
    },
    go(route, { replace = false } = {}) {
      if (typeof route === 'string') route = { name: route, params: {} };
      if (!replace && this.current && this.current.name) {
        this._routeStack.push({ name: this.current.name, params: { ...(this.current.params || {}) } });
      }
      const state = { tp: true, tpRoute: route, tpDepth: (history.state && history.state.tpDepth || 0) + (replace ? 0 : 1) };
      if (replace) history.replaceState(state, '');
      else history.pushState(state, '');
      this.render(route, {});
    },
    back() {
      if (this.current.name === 'home') return;
      // Android Edge can fire two click events for one tap. Debounce so a single
      // tap never pops two history entries (often landing back on home).
      const now = Date.now();
      if (this._lastBackAt && now - this._lastBackAt < 600) return;
      this._lastBackAt = now;
      // Prefer the real browser history entry. Replacing the current entry
      // with the previous screen left two identical entries behind, which made
      // Android hardware back / edge-swipe appear to stay on the same page.
      if (history.length > 1) {
        history.back();
        return;
      }
      const previous = this._routeStack.pop();
      if (previous) {
        history.replaceState({
          tp: true,
          tpRoute: previous,
          tpDepth: Math.max(0, (history.state && history.state.tpDepth || 1) - 1)
        }, '');
        this.render(previous, { back: true });
      }
    },
    home() {
      if (this.current.name === 'home') return;
      history.pushState({ tp: true, tpRoute: { name: 'home', params: {} }, tpDepth: 0 }, '');
      this.render({ name: 'home', params: {} }, { back: true });
    },
    refresh() {
      return this.render(this.current, { silent: true });
    },
    async render(route, { back = false, initial = false, silent = false } = {}) {
      const token = ++this._token;
      const screen = TP.screens[route.name];
      if (!screen) {
        toast(`页面「${route.name}」暂未准备好`, { type: 'error' });
        return;
      }
      this.current = route;
      closeAllModals();
      const root = $('#screenRoot');
      if (!silent) root.classList.add('is-routing');
      try {
        const result = await screen.render(route.params || {}, route);
        if (token !== this._token) return;
        this._destroyFns.forEach(fn => { try { fn(); } catch (_) {} });
        this._destroyFns = [];
        const isHome = route.name === 'home';
        const status = result.status || screen.status || (isHome ? 'light' : 'auto');
        setStatusBar(status);
        document.body.classList.toggle('is-home-route', isHome);
        root.innerHTML = `<section class="page page-${route.name} ${isHome ? 'home-page' : 'app-page'}">
          <div class="page-inner">${result.html || ''}</div>
        </section>`;
        const page = root.firstElementChild;
        page.classList.add(back ? 'page-in' : initial ? 'page-initial' : 'page-in');
        const mountCtx = {
          setStatus: (style) => setStatusBar(style),
          onDestroy: (fn) => { if (typeof fn === 'function') this._destroyFns.push(fn); },
          refresh: () => this.refresh()
        };
        if (!silent) bindNavButtons(page);
        if (screen.mount) await screen.mount(page, route.params || {}, mountCtx);
        root.classList.remove('is-routing');
        if (!isHome) window.scrollTo(0, 0);
        // focus management
        if (!isHome) {
          const heading = page.querySelector('h1');
          if (heading) heading.setAttribute('tabindex', '-1');
        }
        window.dispatchEvent(new CustomEvent('tp:navigated', { detail: route }));
      } catch (err) {
        console.error('Render failed:', err);
        root.classList.remove('is-routing');
        root.innerHTML = `<section class="page app-page"><div class="error-page">${TP.icon('cloud', 34)}<h2>页面走丢了</h2><p>${esc(err.message || '未知错误')}</p><button class="btn btn-primary js-nav-back">返回</button></div></section>`;
        bindNavButtons(root);
      }
    }
  };

  function closeAllModals() {
    const root = $('#modalRoot');
    if (!root) return;
    $$('.modal-backdrop', root).forEach(el => el.remove());
    root.innerHTML = '';
    const screenRoot = $('#screenRoot');
    if (screenRoot) screenRoot.classList.remove('modal-open');
  }

  function bindNavButtons(root = document) {
    $$('.js-nav-back', root).forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => router.back());
    });
    $$('.js-go-home', root).forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => router.home());
    });
  }

  function setStatusBar(style) {
    const bar = $('#statusbar');
    if (!bar) return;
    bar.classList.toggle('status-light', style === 'light');
    bar.classList.toggle('status-dark', style === 'dark');
    bar.dataset.status = style || 'auto';
  }

  function startClock() {
    function update() {
      const el = $('#statusTime');
      if (el) el.textContent = formatTime(Date.now());
    }
    update();
    setInterval(update, 20000);
  }

  document.addEventListener('click', (e) => {
    const back = e.target.closest('[data-modal-close]');
    if (back) {
      const backdrop = back.closest('.modal-backdrop');
      if (backdrop) {
        backdrop.classList.remove('open');
        setTimeout(() => backdrop.remove(), 200);
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) window.dispatchEvent(new CustomEvent('tp:visible'));
  });

  const IS_IOS_SAFARI = /iP(hone|ad|od)/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (IS_IOS_SAFARI) {
    // iOS WebKit can crash on chat screens that stack many blur layers.
    // Disable backdrop blur inside chat views on iPhone/iPad for stability.
    document.documentElement.classList.add('ios-safe');
  }

  // iOS WebKit can crash when dozens of message bubbles each carry a
  // backdrop-filter. Custom glass bubble CSS is a common trigger, so strip
  // those properties before injecting user CSS on iOS.
  function sanitizeBubbleCss(css) {
    let source = String(css || '');
    // Strip the trailing junk that pasted templates often carry (";}" tails,
    // stray "}" or duplicated blocks) and hide comments from the property
    // injector below.
    source = source.replace(/\/\*[\s\S]*?\*\//g, '');
    source = source.replace(/\}\s*;\s*/g, '}');
    if (!IS_IOS_SAFARI) return source;
    source = source.replace(/(?:-webkit-)?backdrop-filter\s*:[^;{}]*(?:;|(?=\}))?/gi, '');
    source = source.replace(/(?:-webkit-)?filter\s*:\s*blur\([^;{}]*\)[^;{}]*(?:;|(?=\}))?/gi, '');
    return source;
  }

  TP.util = {
    $, $$, esc, escAttr, uid, deepMerge, sleep, clamp, random, randomInt, pick, debounce,
    formatTime, formatDate, formatDateFull, chatTime, relativeTime, todayLabel, greeting, bytes, isSameDay,
    sanitizeBubbleCss
  };
  TP.ui = {
    toast, modal, sheet, dialog, alert, actionSheet, avatar, appIconHTML, navbar, emptyState, closeAllModals, pickAlbumPhoto
  };
  TP.files = { pickFiles, readAsDataURL, dataURLToBlob, blobToDataURL, compressImage, compressDataUrl, downloadBlob, copyText };
  TP.theme = { loadSettings, updateSettings, applyTheme, effectiveTheme, watchColorScheme, DEFAULT_SETTINGS };
  TP.installed = {
    protectedApps: PROTECTED_APPS,
    all: () => Object.keys(TP.apps),
    installed: installedAppKeys,
    isInstalled: isAppInstalled,
    setInstalled: setAppInstalled
  };
  TP.router = router;
  TP.launch = (key) => {
    const app = TP.apps[key];
    if (!app) return;
    if (!isAppInstalled(key)) {
      toast(`${app.name} 已卸载，可在 App Store 重新安装`, { type: 'error' });
      router.go({ name: 'store', params: {} });
      return;
    }
    router.go({ name: app.route, params: {} });
  };
})();
