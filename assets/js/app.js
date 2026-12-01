(function () {
  const TP = window.TP;

  async function boot() {
    try {
      await TP.theme.loadSettings();
      TP.theme.watchColorScheme();
      await TP.seed.ensureSeed();
      if (TP.cardlib) {
        await TP.cardlib.ensureSystemEmoji();
        await TP.cardlib.ensureAllCharacterEmoji();
        await TP.cardlib.cleanupLegacyReplyOptions();
        await TP.cardlib.refreshDisabledGroups();
      }
      const locked = TP.lockScreen && TP.lockScreen.shouldLock();
      if (locked) {
        dismissBoot(0);
        await TP.lockScreen.show();
      }
      history.replaceState({ tp: true, tpRoute: { name: 'home', params: {} }, tpDepth: 0 }, '');
      await TP.router.start();
      setupRangeProgress();
      startStatusClock();
      setupGestures();
      setupKeyboardViewport();
      startProactiveHeartbeat();
      startAutoSocial();
      initMusicFloat();
      window.addEventListener('unhandledrejection', (e) => {
        console.error('Unhandled promise rejection:', e.reason);
      });
      if (!locked) dismissBoot(450);
      if (TP.announcement && TP.announcement.shouldShow()) {
        dismissBoot(0);
        await TP.announcement.show();
      }
      if (TP.anniversary) await TP.anniversary.maybeRemind();
      if (TP.mail) {
        await TP.mail.processDueReplies();
        TP.mail.maybeProactiveLetters();
        TP.mail.startLetterHeartbeat();
      }
      if (TP.notify) TP.notify.armAutoStart();
    } catch (err) {
      console.error('Boot failed:', err);
      let boot = document.getElementById('bootScreen');
      if (!boot) {
        boot = document.createElement('div');
        boot.id = 'bootScreen';
        boot.className = 'boot-screen';
        document.body.appendChild(boot);
      }
      boot.innerHTML = `<div class="boot-error">${TP.icon('cloud', 36)}<h2>世界没有打开</h2><p>${TP.util.esc(err.message || '浏览器存储不可用')}</p><button class="btn btn-primary" onclick="location.reload()">重试</button><small>如果使用无痕模式，IndexedDB 可能无法使用。</small></div>`;
    }
  }

  function dismissBoot(delay = 0) {
    setTimeout(() => {
      const boot = document.getElementById('bootScreen');
      if (boot) {
        boot.classList.add('done');
        setTimeout(() => boot.remove(), 600);
      }
    }, delay);
  }

  function startStatusClock() {
    const update = () => {
      const el = document.getElementById('statusTime');
      if (el) el.textContent = TP.util.formatTime(Date.now());
      const dateEl = document.getElementById('statusDate');
      if (dateEl) {
        dateEl.textContent = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short' }).format(new Date());
      }
    };
    update();
    setInterval(update, 15000);
  }

  function setupRangeProgress() {
    const sync = (input) => {
      if (!input || input.type !== 'range') return;
      const min = Number(input.min);
      const max = Number(input.max);
      const pct = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
      input.style.setProperty('--progress', `${pct}%`);
    };
    const syncAll = () => document.querySelectorAll('input[type="range"]').forEach(sync);
    document.addEventListener('input', (e) => sync(e.target));
    window.addEventListener('tp:navigated', () => setTimeout(syncAll, 60));
    let scheduled = false;
    const scheduleSync = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => { scheduled = false; syncAll(); });
    };
    new MutationObserver(scheduleSync).observe(document.body, { childList: true, subtree: true });
    setTimeout(syncAll, 120);
  }

  function initMusicFloat() {
    const el = document.createElement('div');
    el.id = 'musicFloat';
    el.className = 'music-float tart-glass collapsed';
    el.hidden = true;
    document.body.appendChild(el);
    let rendering = false;
    let expanded = false;
    let currentTrack = null;
    let position = null;
    try { position = JSON.parse(localStorage.getItem('tart_music_float_pos') || 'null'); } catch (_) { position = null; }
    if (position && Number.isFinite(position.left) && Number.isFinite(position.top)) {
      el.style.left = `${position.left}px`;
      el.style.top = `${position.top}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    }
    const savePosition = () => {
      if (!position) return;
      try { localStorage.setItem('tart_music_float_pos', JSON.stringify(position)); } catch (_) {}
    };
    const render = async () => {
      if (!TP.music || rendering) return;
      rendering = true;
      try {
        const inMusic = TP.router.current && TP.router.current.name === 'music';
        const player = TP.music.player;
        const track = player.queue[player.index];
        const audio = player.audio;
        let party = null;
        try { party = await TP.db.getMeta('listenParty', null); } catch (_) {}
        const together = !!(party && Array.isArray(party.contactIds) && party.contactIds.length);
        const show = !!track && !inMusic && (!!(audio && audio.src) || together);
        el.hidden = !show;
        if (!show) return;
        const playing = !!(audio && !audio.paused);
        currentTrack = track;
        el.classList.toggle('expanded', expanded);
        el.classList.toggle('collapsed', !expanded);
        el.innerHTML = `
          <button class="music-float-core" data-music-float="core" aria-label="${TP.util.escAttr(track.title || '音乐')}">
            <span class="music-float-cover" style="background-image:url('${TP.util.escAttr(track.cover || '')}')"></span>
            <span class="music-float-pulse ${playing ? 'playing' : ''}"></span>
          </button>
          <span class="music-float-bar">
            <button data-music-float="prev" aria-label="上一首">${TP.icon('prev', 17)}</button>
            <button data-music-float="toggle" aria-label="${playing ? '暂停' : '播放'}">${TP.icon(playing ? 'pause' : 'play', 18)}</button>
            <button data-music-float="next" aria-label="下一首">${TP.icon('next', 17)}</button>
          </span>`;
      } finally {
        rendering = false;
      }
    };
    let drag = null;
    let suppressClick = false;
    el.addEventListener('pointerdown', (e) => {
      const core = e.target.closest('[data-music-float="core"]');
      if (!core || e.pointerType === 'mouse' && e.button !== 0) return;
      const rect = el.getBoundingClientRect();
      drag = { startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top, moved: false };
      core.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      position = {
        left: Math.max(8, Math.min(window.innerWidth - width - 8, drag.left + dx)),
        top: Math.max(8, Math.min(window.innerHeight - height - 8, drag.top + dy))
      };
      el.style.left = `${position.left}px`;
      el.style.top = `${position.top}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });
    el.addEventListener('pointerup', () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      if (moved) { savePosition(); suppressClick = true; setTimeout(() => { suppressClick = false; }, 60); }
    });
    el.addEventListener('click', (e) => {
      if (suppressClick) return;
      const btn = e.target.closest('[data-music-float]');
      if (!btn) return;
      e.stopPropagation();
      if (btn.dataset.musicFloat === 'core') {
        expanded = !expanded;
        if (expanded && position) {
          const maxLeft = Math.max(8, window.innerWidth - 210 - 8);
          if (position.left > maxLeft) {
            position.left = maxLeft;
            el.style.left = `${position.left}px`;
            savePosition();
          }
        }
        el.classList.toggle('expanded', expanded);
        el.classList.toggle('collapsed', !expanded);
        return;
      }
      if (btn.dataset.musicFloat === 'prev') TP.music.prev();
      if (btn.dataset.musicFloat === 'next') TP.music.next();
      if (btn.dataset.musicFloat === 'toggle') TP.music.toggle();
      setTimeout(render, 60);
    });
    window.addEventListener('tp:music-state', render);
    window.addEventListener('tp:navigated', () => setTimeout(render, 80));
    window.addEventListener('tp:visible', render);
    window.addEventListener('resize', () => {
      if (!position) return;
      position.left = Math.max(8, Math.min(window.innerWidth - 60, position.left));
      position.top = Math.max(8, Math.min(window.innerHeight - 60, position.top));
      el.style.left = `${position.left}px`;
      el.style.top = `${position.top}px`;
    });
    setInterval(render, 3000);
    setTimeout(render, 500);
  }

  function startAutoSocial() {
    let running = false;
    setInterval(async () => {
      if (document.hidden || running) return;
      running = true;
      try {
        if (TP.momentsTab && TP.installed?.isInstalled('contacts')) {
          await TP.momentsTab.generateCharacterMoments();
        }
        if (TP.forum && TP.installed?.isInstalled('weibo')) {
          await TP.forum.generate();
          await TP.forum.interact();
        }
      } catch (err) {
        console.warn('Auto social skipped:', err);
      } finally {
        running = false;
      }
    }, 15 * 60 * 1000);
  }

  function startProactiveHeartbeat() {
    // One gentle heartbeat for the whole phone. A character with proactive mode
    // enabled may send a message while you are anywhere in the app.
    let checking = false;
    setInterval(async () => {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const [contacts, messages] = await Promise.all([TP.db.all('contacts'), TP.db.all('messages')]);
        const candidates = contacts.filter(c => c.behavior?.proactive);
        if (!candidates.length) return;
        const lastByContact = {};
        messages.forEach(m => {
          if (!lastByContact[m.contactId] || m.createdAt > lastByContact[m.contactId]) lastByContact[m.contactId] = m.createdAt;
        });
        const currentContact = TP.router.current.name === 'chat' ? TP.router.current.params.id : null;
        const eligible = candidates.filter(c => {
          const last = lastByContact[c.id];
          return last && Date.now() - last > 1000 * 60 * 3;
        });
        if (!eligible.length) return;
        // In an open chat, only the current character can act; elsewhere any of them can.
        const where = currentContact ? eligible.filter(c => c.id === currentContact) : eligible;
        if (!where.length) return;
        const chosen = where[Math.floor(Math.random() * where.length)];
        await TP.chatEngine.proactive(chosen.id);
      } catch (err) {
        console.warn('Proactive heartbeat skipped:', err);
      } finally {
        checking = false;
      }
    }, 75000);
  }

  function setupKeyboardViewport() {
    const root = document.documentElement;
    const vv = window.visualViewport;
    let timer = null;
    let forceOpen = false;
    let forcedHeight = 0;
    let fallbackTimer = null;
    const mobileLike = () => window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 760;
    const update = () => {
      const rawHeight = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      const layoutHeight = window.innerHeight || rawHeight;
      const keyboard = Math.max(0, layoutHeight - rawHeight - top);
      const open = forceOpen || keyboard > 110 || (vv && rawHeight < layoutHeight - 140);
      const minHeight = Math.min(layoutHeight, 320);
      const height = Math.max(minHeight, Math.min(layoutHeight, forcedHeight || rawHeight));
      root.style.setProperty('--vv-height', `${Math.round(height)}px`);
      root.style.setProperty('--vv-top', `${Math.round(top)}px`);
      root.style.setProperty('--keyboard-height', `${Math.round(keyboard)}px`);
      root.classList.toggle('keyboard-open', !!open);
    };
    const schedule = (delay = 60) => {
      clearTimeout(timer);
      timer = setTimeout(update, delay);
    };
    if (vv) {
      vv.addEventListener('resize', () => schedule(30));
      vv.addEventListener('scroll', () => schedule(30));
    }
    window.addEventListener('resize', () => schedule(60));
    document.addEventListener('focusin', (e) => {
      if (!e.target.closest('input, textarea, [contenteditable="true"]')) return;
      if (mobileLike()) {
        forceOpen = true;
        root.classList.add('keyboard-open');
        clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => {
          const active = document.activeElement;
          if (!active || !active.closest || !active.closest('input, textarea, [contenteditable="true"]')) return;
          const visible = vv ? vv.height : window.innerHeight;
          const layout = window.innerHeight || visible;
          const screenH = window.screen?.height || layout;
          // 键盘弹起但 WebKit 没有更新 visualViewport 时的兜底高度。
          if (!vv || (Math.abs(visible - layout) < 60 && layout > screenH * 0.72)) {
            forcedHeight = Math.round(layout * 0.58);
            update();
          }
        }, 720);
      }
      [260, 560, 900].forEach((delay) => {
        setTimeout(update, delay);
      });
    });
    document.addEventListener('focusout', (e) => {
      if (!e.target.closest('input, textarea, [contenteditable="true"]')) return;
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || !active.closest || !active.closest('input, textarea, [contenteditable="true"]')) {
          forceOpen = false;
          forcedHeight = 0;
          clearTimeout(fallbackTimer);
          update();
        }
      }, 260);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { forceOpen = false; forcedHeight = 0; schedule(120); }
    });
    update();
  }

  function setupGestures() {
    // Gentle iOS-like edge swipe back gesture, only outside modals.
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const shell = document.getElementById('siteShell');
    if (!shell) return;
    shell.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (document.querySelector('#modalRoot .modal-backdrop.open')) return;
      const rect = shell.getBoundingClientRect();
      if (e.clientX - rect.left > 26) return;
      if (TP.router.current.name === 'home') return;
      tracking = true;
      startX = e.clientX;
      startY = e.clientY;
    });
    shell.addEventListener('pointerup', (e) => {
      if (!tracking) return;
      tracking = false;
      const dx = e.clientX - startX;
      const dy = Math.abs(e.clientY - startY);
      if (dx > 76 && dy < 70) TP.router.back();
    });
    shell.addEventListener('pointercancel', () => { tracking = false; });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
