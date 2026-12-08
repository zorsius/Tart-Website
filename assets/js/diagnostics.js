(function () {
  const TP = window.TP || (window.TP = {});
  const KEY = 'tart_diag_v1';
  const MAX = 60;
  const MAX_TEXT = 900;
  let entries = [];

  try { entries = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (_) { entries = []; }

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const clean = (value) => {
    let text = '';
    if (value instanceof Error) text = value.stack || value.message || String(value);
    else if (typeof value === 'string') text = value;
    else {
      try { text = JSON.stringify(value); } catch (_) { text = String(value); }
    }
    return String(text || '').slice(0, MAX_TEXT);
  };

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX))); } catch (_) {}
  }

  function add(type, detail) {
    entries.push({ t: Date.now(), type: String(type), detail: clean(detail) });
    if (entries.length > MAX) entries = entries.slice(-MAX);
    persist();
  }

  function snapshot() {
    return entries.slice().reverse();
  }

  function clear() {
    entries = [];
    try { localStorage.removeItem(KEY); } catch (_) {}
  }

  add('boot', {
    build: (window.__TART_BUILD__ || document.documentElement.dataset.build || ''),
    ua: navigator.userAgent,
    iosSafe: document.documentElement.classList.contains('ios-safe'),
    screen: `${screen.width}x${screen.height}@${window.devicePixelRatio || 1}`,
    memory: navigator.deviceMemory || null,
    cores: navigator.hardwareConcurrency || null,
    route: TP.router?.current || null
  });

  window.addEventListener('error', (e) => {
    add('error', {
      message: e.message,
      source: e.filename,
      line: e.lineno,
      column: e.colno,
      stack: e.error?.stack || ''
    });
  });

  window.addEventListener('unhandledrejection', (e) => {
    add('rejection', e.reason?.stack || e.reason?.message || String(e.reason));
  });

  window.addEventListener('tp:navigated', (e) => {
    add('route', e.detail || TP.router?.current || '');
  });

  window.addEventListener('pagehide', () => add('pagehide', { route: TP.router?.current?.name || '' }));
  window.addEventListener('pageshow', (e) => add('pageshow', { persisted: !!e.persisted, route: TP.router?.current?.name || '' }));
  document.addEventListener('visibilitychange', () => add('visibility', document.visibilityState));

  const originalError = console.error;
  console.error = function (...args) {
    add('console.error', args.map(clean).join(' '));
    originalError.apply(console, args);
  };

  function panel() {
    const old = document.getElementById('tartDiagPanel');
    if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'tartDiagPanel';
    wrap.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;max-height:62vh;background:rgba(20,20,24,.96);color:#e8e8ee;border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:10px;font:10px/1.45 monospace;overflow:auto;box-shadow:0 8px 30px rgba(0,0,0,.35)';
    const rows = snapshot().slice(0, 20).map(item => {
      const time = new Date(item.t).toLocaleTimeString('zh-CN', { hour12: false });
      return `${time} [${item.type}] ${esc(item.detail)}`;
    }).join('\n');
    wrap.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:7px">
      <strong style="flex:1">Tart 诊断日志（最近 20 条）</strong>
      <button data-diag-copy style="padding:4px 8px;border-radius:7px;background:#3a6df0;color:#fff;border:0">复制</button>
      <button data-diag-close style="padding:4px 8px;border-radius:7px;background:#444;color:#fff;border:0">关闭</button>
      <button data-diag-clear style="padding:4px 8px;border-radius:7px;background:#6b2b2b;color:#fff;border:0">清空</button>
    </div><pre style="margin:0;white-space:pre-wrap;word-break:break-word">${rows || '暂无日志'}</pre>`;
    document.body.appendChild(wrap);
    wrap.querySelector('[data-diag-close]').onclick = () => wrap.remove();
    wrap.querySelector('[data-diag-clear]').onclick = () => { clear(); wrap.remove(); };
    wrap.querySelector('[data-diag-copy]').onclick = async () => {
      const text = snapshot().map(item => `${new Date(item.t).toISOString()} [${item.type}] ${item.detail}`).join('\n');
      try { await navigator.clipboard.writeText(text); } catch (_) {}
    };
  }

  TP.diag = { add, snapshot, clear, panel };

  // Auto-open when the URL has ?diag=1, and keep a visible floating button so
  // the log can always be reopened after a reload.
  let button = null;
  function showButton() {
    if (button || !document.body) return;
    button = document.createElement('button');
    button.id = 'tartDiagButton';
    button.type = 'button';
    button.textContent = '日志';
    button.style.cssText = 'position:fixed;right:6px;bottom:96px;z-index:99998;padding:5px 7px;border-radius:8px;border:0;background:rgba(30,30,36,.82);color:#fff;font:10px/1.2 sans-serif;opacity:.72';
    button.addEventListener('click', panel);
    document.body.appendChild(button);
  }

  // Always available: the URL may not keep query parameters (GitHub Pages,
  // in-app browsers, home-screen shortcuts), so the log button is permanent
  // but tiny. Opening the panel is still a manual tap.
  const start = () => showButton();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  if (/[?&]diag=1(?:&|$)/.test(location.search) || location.hash === '#diag') {
    setTimeout(panel, 900);
  }
})();
