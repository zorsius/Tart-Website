(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  async function hashPin(pin) {
    const text = `tart-lock-v1::${String(pin)}`;
    try {
      if (window.crypto && crypto.subtle) {
        const bytes = new TextEncoder().encode(text);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return 'sha256:' + Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    // file:// 或非安全上下文的兼容回退（仅用于本地 PIN 校验）
    let h1 = 0x811c9dc5, h2 = 0x1000193;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
      h2 = Math.imul(h2 + code, 2246822519) >>> 0;
    }
    return `local:${h1.toString(16)}${h2.toString(16)}`;
  }

  function config() {
    return TP.settings?.lock || { enabled: false, passwordHash: '', passwordLength: 0 };
  }

  function shouldLock() {
    const lock = config();
    return !!(lock.enabled && lock.passwordHash && Number(lock.passwordLength) > 0);
  }

  function clockParts() {
    const now = new Date();
    return {
      time: new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(now),
      date: new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(now)
    };
  }

  function dotsHTML(len) {
    return Array.from({ length: Math.max(4, Math.min(8, Number(len) || 4)) }, () => '<span></span>').join('');
  }

  function keypadHTML() {
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'];
    return keys.map(key => {
      if (key === '') return '<span class="lock-key ghost"></span>';
      if (key === '⌫') return `<button class="lock-key action" data-lock-key="back" aria-label="删除">⌫</button>`;
      return `<button class="lock-key" data-lock-key="${key}">${key}</button>`;
    }).join('');
  }

  function backgroundStyle() {
    const bg = TP.settings.lockWallpaper || TP.settings.wallpaper;
    return bg ? `style="background-image:url('${escAttr(bg)}')"` : '';
  }

  async function show() {
    if (!shouldLock()) return false;
    const lock = config();
    const { time, date } = clockParts();
    const user = TP.settings.user;
    const displayName = (user.name || '').trim() || '欢迎回来';
    const overlay = document.createElement('div');
    overlay.className = 'lock-screen';
    overlay.id = 'lockScreen';
    overlay.innerHTML = `<div class="lock-bg" ${backgroundStyle()}></div>
      <div class="lock-veil"></div>
      <div class="lock-content">
        <header class="lock-topline"><span class="lock-brand">TART</span><span>PRIVATE SPACE</span></header>
        <div class="lock-clock"><strong id="lockClock">${esc(time)}</strong><span>${esc(date)}</span></div>
        <div class="lock-user-line">
          ${TP.ui.avatar(user, 54)}
          <div><strong>${esc(displayName)}</strong><small>输入密码以进入你的字卡世界</small></div>
        </div>
        <div class="lock-unlock-panel">
          <div class="lock-dots" id="lockDots">${dotsHTML(lock.passwordLength)}</div>
          <div class="lock-message" id="lockMessage" aria-live="polite"></div>
          <div class="lock-keypad">${keypadHTML()}</div>
          <button class="forgot-password" id="forgotLockPassword">忘记密码</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));
    const dots = overlay.querySelector('#lockDots');
    const message = overlay.querySelector('#lockMessage');
    const expectedLength = Number(lock.passwordLength) || 4;
    let input = '';
    let busy = false;
    let finished = false;

    function paintDots() {
      [...dots.children].forEach((dot, idx) => dot.classList.toggle('filled', idx < input.length));
    }
    function setMessage(text, isError = false) {
      message.textContent = text || '';
      message.classList.toggle('error', !!isError);
    }
    function finish() {
      if (finished) return;
      finished = true;
      overlay.classList.add('unlocking');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => {
        overlay.classList.remove('visible');
        setTimeout(() => { overlay.remove(); resolve(true); }, 300);
      }, 260);
    }
    let resolve;
    const result = new Promise(r => { resolve = r; });
    async function attempt() {
      if (busy || finished) return;
      if (!input) { setMessage('请输入密码', true); return; }
      busy = true;
      setMessage('正在验证…');
      const digest = await hashPin(input);
      if (digest === config().passwordHash) {
        setMessage('验证成功');
        finish();
      } else {
        busy = false;
        setMessage('密码不正确，请重试', true);
        if (navigator.vibrate) { try { navigator.vibrate([20, 40, 20]); } catch (_) {} }
        dots.classList.add('shake');
        setTimeout(() => {
          input = '';
          paintDots();
          dots.classList.remove('shake');
        }, 420);
      }
    }
    function pressKey(key) {
      if (busy || finished) return;
      if (key === 'back') {
        input = input.slice(0, -1);
        paintDots();
        setMessage('');
        return;
      }
      if (input.length >= expectedLength) return;
      input += String(key);
      setMessage('');
      paintDots();
      if (navigator.vibrate) { try { navigator.vibrate(6); } catch (_) {} }
      if (input.length === expectedLength) setTimeout(attempt, 140);
    }
    overlay.querySelectorAll('[data-lock-key]').forEach(btn => {
      btn.addEventListener('click', () => pressKey(btn.dataset.lockKey));
    });
    overlay.querySelector('#forgotLockPassword').addEventListener('click', async () => {
      if (finished || busy) return;
      busy = true;
      setMessage('正在清除锁屏密码…');
      await TP.theme.updateSettings({ lock: { enabled: false, passwordHash: '', passwordLength: 0, updatedAt: Date.now() } });
      setMessage('密码已清除，正在进入…');
      busy = false;
      finish();
    });
    function onKey(e) {
      if (/^[0-9]$/.test(e.key)) pressKey(e.key);
      else if (e.key === 'Backspace') pressKey('back');
      else if (e.key === 'Enter') attempt();
    }
    document.addEventListener('keydown', onKey);
    const timer = setInterval(() => {
      const now = clockParts();
      const t = overlay.querySelector('#lockClock');
      if (t) t.textContent = now.time;
    }, 15000);
    const cleanup = () => clearInterval(timer);
    overlay.addEventListener('transitionend', cleanup, { once: true });
    return result;
  }

  TP.lockScreen = { shouldLock, show, hashPin };
})();
