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
      startBackgroundTicks();
      initMusicFloat();
      window.addEventListener('unhandledrejection', (e) => {
        console.error('Unhandled promise rejection:', e.reason);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        if (TP.music && TP.music.resumeIfPending) TP.music.resumeIfPending();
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
      if (TP.notify) {
        TP.notify.init();
        TP.notify.armAutoStart();
      }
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
    let floatMode = 'music';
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
      if (TP.settings && TP.settings.musicFloatEnabled === false) {
        el.hidden = true;
        el.dataset.signature = '';
        return;
      }
      // Do not hydrate the floating player while the page is backgrounded. This
      // avoids 3-second DB reads and DOM writes that make Android more likely
      // to kill the page while another app is in front.
      if (document.hidden) return;
      // Never touch the DOM while the user is typing: rebuilding the float on
      // every tick can blur the chat input / dismiss the keyboard mid-message.
      if (document.documentElement.classList.contains('keyboard-open')) return;
      rendering = true;
      try {
        const inMusic = TP.router.current && TP.router.current.name === 'music';
        const player = TP.music.player;
        const track = player.queue[player.index];
        const audio = player.audio;
        const noisePlaying = !!TP.whitenoise?.isPlaying?.();
        const noiseActive = noisePlaying || !!TP.whitenoise?.hasActive?.();
        // Avoid a DB read every 3 seconds when there is nothing to show.
        if (!track && !noiseActive) {
          el.hidden = true;
          el.dataset.signature = '';
          return;
        }
        let party = null;
        try { party = await TP.db.getMeta('listenParty', null); } catch (_) {}
        const together = !!(party && Array.isArray(party.contactIds) && party.contactIds.length);
        const musicShow = !!track && (!!(audio && audio.src) || together);
        const show = !inMusic && (musicShow || noiseActive);
        if (!show) el.dataset.signature = '';
        el.hidden = !show;
        if (!show) return;
        const musicAvailable = !!track && (!!(audio && audio.src) || together);
        const musicPlaying = !!(audio && !audio.paused);
        floatMode = noisePlaying || (noiseActive && !musicPlaying) ? 'noise' : (musicAvailable ? 'music' : 'noise');
        const playing = floatMode === 'noise' ? noisePlaying : !!(audio && !audio.paused);
        const title = floatMode === 'noise' ? '白噪音' : (track?.title || '音乐');
        const signature = `${floatMode}|${track ? track.id : 'noise'}|${playing}|${noisePlaying}|${noiseActive}|${expanded}`;
        el.classList.toggle('expanded', expanded);
        el.classList.toggle('collapsed', !expanded);
        if (currentTrack && el.dataset.signature === signature) return;
        currentTrack = floatMode === 'noise' ? { id: 'noise', title: '白噪音' } : track;
        el.dataset.signature = signature;
        // Update in place so capture-mode pointer listeners on the float stay valid.
        let core = el.querySelector('[data-music-float="core"]');
        if (!core) {
          core = document.createElement('button');
          core.className = 'music-float-core';
          core.dataset.musicFloat = 'core';
          core.innerHTML = `<span class="music-float-note">${TP.icon('music-note', 25)}</span><span class="music-float-pulse"></span>`;
          el.appendChild(core);
        }
        el.setAttribute('aria-label', title);
        core.setAttribute('aria-label', title);
        const pulse = core.querySelector('.music-float-pulse');
        if (pulse) pulse.classList.toggle('playing', playing);
        let bar = el.querySelector('.music-float-bar');
        if (!bar) {
          bar = document.createElement('span');
          bar.className = 'music-float-bar';
          el.appendChild(bar);
        }
        const parts = [
          `<button data-music-float="prev" aria-label="上一首">${TP.icon('prev', 17)}</button>`,
          `<button data-music-float="toggle" aria-label="${playing ? '暂停' : '播放'}">${TP.icon(playing ? 'pause' : 'play', 18)}</button>`,
          `<button data-music-float="next" aria-label="下一首">${TP.icon('next', 17)}</button>`
        ];
        bar.innerHTML = parts.join('');
        el.classList.toggle('noise-only', floatMode === 'noise');
      } finally {
        rendering = false;
      }
    };
    let drag = null;
    let suppressClick = false;
    el.addEventListener('pointerdown', (e) => {
      if (expanded) return;
      const core = e.target.closest('[data-music-float="core"]');
      if (!core || e.pointerType === 'mouse' && e.button !== 0) return;
      const rect = el.getBoundingClientRect();
      drag = { startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top, moved: false, pointerId: e.pointerId, core };
      try { core.setPointerCapture(e.pointerId); } catch (_) {}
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
    const endDrag = () => {
      if (!drag) return;
      const moved = drag.moved;
      try { drag.core.releasePointerCapture?.(drag.pointerId); } catch (_) {}
      drag = null;
      if (moved) { savePosition(); suppressClick = true; setTimeout(() => { suppressClick = false; }, 60); }
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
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
        el.dataset.signature = '';
        setTimeout(render, 40);
        return;
      }
      if (btn.dataset.musicFloat === 'prev') {
        if (floatMode === 'noise') TP.whitenoise?.prev?.();
        else { if (TP.whitenoise?.isPlaying?.()) TP.whitenoise.pause(); TP.music.prev(); }
      }
      if (btn.dataset.musicFloat === 'next') {
        if (floatMode === 'noise') TP.whitenoise?.next?.();
        else { if (TP.whitenoise?.isPlaying?.()) TP.whitenoise.pause(); TP.music.next(); }
      }
      if (btn.dataset.musicFloat === 'toggle') {
        if (floatMode === 'noise') TP.whitenoise?.toggle();
        else TP.music.toggle();
      }
      setTimeout(render, 60);
    });
    window.addEventListener('tp:music-state', render);
    window.addEventListener('tp:whitenoise-state', render);
    window.addEventListener('tp:settings', render);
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

  const TICK_META = 'backgroundTicks';
  const tickRange = (minValue, maxValue, minLimit, maxLimit, minDefault, maxDefault) => {
    let min = Math.round(Number(minValue) || minDefault);
    let max = Math.round(Number(maxValue) || maxDefault);
    min = Math.max(minLimit, Math.min(60, min));
    max = Math.max(Math.max(min, 60), Math.min(maxLimit, max));
    return { min, max };
  };
  const nextTickDelay = (min, max) => TP.util.randomInt(min, max) * 60 * 1000;

  async function tickState() {
    return (await TP.db.getMeta(TICK_META, null)) || { contacts: {}, momentsDue: 0, forumDue: 0 };
  }

  async function resetBackgroundTick(kind, id = '') {
    const state = await tickState();
    if (kind === 'contact') {
      if (state.contacts && state.contacts[id]) {
        delete state.contacts[id];
        await TP.db.setMeta(TICK_META, state);
      }
      return;
    }
    if (kind === 'moments') {
      state.momentsDue = 0;
      await TP.db.setMeta(TICK_META, state);
      return;
    }
    if (kind === 'forum') {
      state.forumDue = 0;
      await TP.db.setMeta(TICK_META, state);
    }
  }

  async function runBackgroundTicks() {
    const state = await tickState();
    state.contacts = state.contacts || {};
    const now = Date.now();
    const ios = document.documentElement.classList.contains('ios-safe');
    // On iPhone, running proactive chat + moments + forum + mail in the same
    // tick can create a large transient memory spike. Do at most one heavy
    // task per tick; the others stay due and run on a later minute.
    let heavyBudget = ios ? 1 : 4;
    let changed = false;

    const contacts = await TP.db.all('contacts');
    const activeIds = new Set(contacts.filter(c => c.behavior?.proactive).map(c => c.id));
    for (const id of Object.keys(state.contacts)) {
      if (!activeIds.has(id)) { delete state.contacts[id]; changed = true; }
    }
    for (const contact of contacts) {
      if (!contact.behavior?.proactive) continue;
      const { min, max } = tickRange(contact.behavior.proactiveIntervalMin, contact.behavior.proactiveIntervalMax, 30, 1440, 30, 60);
      const entry = state.contacts[contact.id];
      if (!entry || !entry.due) {
        state.contacts[contact.id] = { due: now + nextTickDelay(min, max) };
        changed = true;
        continue;
      }
      if (now < entry.due) continue;
      if (ios && heavyBudget <= 0) {
        state.contacts[contact.id] = { due: now + 60 * 1000, last: entry.last || 0 };
        changed = true;
        continue;
      }
      try {
        await TP.chatEngine.proactive(contact.id);
      } catch (err) {
        console.warn('Background proactive tick failed:', err);
      }
      heavyBudget--;
      state.contacts[contact.id] = { due: now + nextTickDelay(min, max), last: now };
      changed = true;
    }

    if (TP.money) {
      try { await TP.money.processDelivery(); } catch (err) { console.warn('Delivery tick failed:', err); }
      try { await TP.money.processGifts(); } catch (err) { console.warn('Gift delivery tick failed:', err); }
      try { await TP.money.maybeCharacterGift(contacts); } catch (err) { console.warn('Character gift tick failed:', err); }
      for (const contact of contacts) {
        try { await TP.money.maybeCharacterTransfer(contact); } catch (err) { console.warn('Character transfer tick failed:', err); }
      }
    }

    // User locked chats: occasional paper notes and unlock requests. This is
    // checked by the existing minute ticker, so no per-chat timers are added.
    const locks = await TP.db.all('locks').catch(() => []);
    for (const lock of locks) {
      if (lock.lockedBy !== 'user' || lock.status !== 'active') continue;
      if (!lock.noteDue) { lock.noteDue = now + TP.util.randomInt(10, 25) * 60 * 1000; changed = true; }
      if (lock.noteDue && now >= lock.noteDue) {
        try { await TP.chatEngine.sendUserLockNote(lock.targetContactId); } catch (err) { console.warn('User-lock note failed:', err); }
        lock.noteDue = now + TP.util.randomInt(10, 25) * 60 * 1000;
        changed = true;
      }
      if (!lock.unlockDue) { lock.unlockDue = now + TP.util.randomInt(30, 90) * 60 * 1000; changed = true; }
      if (lock.unlockDue && now >= lock.unlockDue && !lock.unlockRequestPending) {
        if (Math.random() * 100 < 45) {
          try {
            await TP.chatEngine.requestUserLockUnlock(lock.id);
            lock.unlockRequestPending = true;
            lock.unlockRequestedAt = Date.now();
          } catch (err) { console.warn('User-lock request failed:', err); }
        }
        lock.unlockDue = now + TP.util.randomInt(30, 90) * 60 * 1000;
        changed = true;
      }
      await TP.db.put('locks', lock);
    }

    if (TP.installed?.isInstalled('contacts') && TP.momentsTab) {
      const { min, max } = tickRange(TP.settings.momentsIntervalMin, TP.settings.momentsIntervalMax, 30, 1440, 30, 60);
      if (!state.momentsDue) {
        state.momentsDue = now + nextTickDelay(min, max);
        changed = true;
      } else if (now >= state.momentsDue) {
        if (ios && heavyBudget <= 0) {
          state.momentsDue = now + 60 * 1000;
          changed = true;
        } else {
          try { await TP.momentsTab.generateCharacterMoments(); } catch (err) { console.warn('Moments tick failed:', err); }
          heavyBudget--;
          state.momentsDue = now + nextTickDelay(min, max);
          changed = true;
        }
      }
    }

    if (TP.installed?.isInstalled('weibo') && TP.forum) {
      const { min, max } = tickRange(TP.settings.forumIntervalMin, TP.settings.forumIntervalMax, 30, 1440, 30, 60);
      if (!state.forumDue) {
        state.forumDue = now + nextTickDelay(min, max);
        changed = true;
      } else if (now >= state.forumDue) {
        if (ios && heavyBudget <= 0) {
          state.forumDue = now + 60 * 1000;
          changed = true;
        } else {
          try { await TP.forum.generate(); } catch (err) { console.warn('Forum tick failed:', err); }
          try { await TP.forum.interact(); } catch (err) { console.warn('Forum interaction tick failed:', err); }
          heavyBudget--;
          state.forumDue = now + nextTickDelay(min, max);
          changed = true;
        }
      }
    }

    if (TP.mail) {
      if (!state.mailDue) {
        state.mailDue = now + nextTickDelay(30, 60);
        changed = true;
      } else if (now >= state.mailDue) {
        if (ios && heavyBudget <= 0) {
          state.mailDue = now + 60 * 1000;
          changed = true;
        } else {
          try { await TP.mail.processDueReplies(); } catch (err) { console.warn('Mail reply tick failed:', err); }
          try { await TP.mail.maybeProactiveLetters(); } catch (err) { console.warn('Mail tick failed:', err); }
          heavyBudget--;
          state.mailDue = now + nextTickDelay(30, 60);
          changed = true;
        }
      }
    }

    if (changed) await TP.db.setMeta(TICK_META, state);
  }

  function startBackgroundTicks() {
    let running = false;
    const check = async () => {
      const android = document.documentElement.classList.contains('android-safe');
      // Android Edge should keep producing role messages and system
      // notifications while backgrounded. iOS remains suspended to protect
      // WebKit memory.
      if ((document.hidden && !android) || running) return;
      const ios = document.documentElement.classList.contains('ios-safe');
      const route = TP.router?.current?.name || '';
      // A minute tick while a chat is open used to compete with message images,
      // avatars and syncing. Defer it until the user leaves the conversation.
      if (ios && (route === 'chat' || route === 'groupChat')) return;
      running = true;
      try { await runBackgroundTicks(); }
      catch (err) { console.warn('Background tick skipped:', err); }
      finally { running = false; }
    };
    const ios = document.documentElement.classList.contains('ios-safe');
    // Give the home screen and fonts/images time to settle after a Safari
    // reload before starting proactive/forum/moments work.
    setTimeout(check, ios ? 20000 : 3500);
    setInterval(check, 60 * 1000);
    window.addEventListener('tp:visible', () => setTimeout(check, ios ? 8000 : 300));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(check, ios ? 8000 : 300); });
  }

  function setupKeyboardViewport() {
    const root = document.documentElement;
    const vv = window.visualViewport;
    let timer = null;
    let forceOpen = false;
    let forcedHeight = 0;
    let fallbackTimer = null;
    const mobileLike = () => window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 760;
    const activeEditor = () => {
      const active = document.activeElement;
      return active && active.closest && active.closest('input, textarea, [contenteditable="true"]');
    };
    const resetKeyboardState = () => {
      forceOpen = false;
      forcedHeight = 0;
      clearTimeout(fallbackTimer);
      root.classList.remove('keyboard-open');
      root.style.setProperty('--keyboard-height', '0px');
      root.style.setProperty('--vv-height', `${window.innerHeight || 0}px`);
      root.style.setProperty('--vv-top', '0px');
    };
    const update = () => {
      const editor = activeEditor();
      const rawHeight = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      const layoutHeight = window.innerHeight || rawHeight;
      const keyboard = Math.max(0, layoutHeight - rawHeight - top);
      if (!editor) {
        resetKeyboardState();
        return;
      }
      const open = forceOpen || keyboard > 110 || (vv && rawHeight < layoutHeight - 140);
      const minHeight = Math.min(layoutHeight, 320);
      const height = Math.max(minHeight, Math.min(layoutHeight, forcedHeight || rawHeight));
      root.style.setProperty('--vv-height', `${Math.round(height)}px`);
      // Positive offsetTop means the visual viewport scrolled down while the
      // keyboard is open; align the chat window to it. Negative or stale
      // offsets are ignored so the composer cannot jump to the top.
      // Any positive offset means the visual viewport has scrolled while an
      // editor is focused; align to it even if the keyboard-height estimate is
      // temporarily small. Negative offsets are always ignored.
      const visibleTop = editor && top > 0 ? Math.min(top, 600) : 0;
      root.style.setProperty('--vv-top', `${Math.round(visibleTop)}px`);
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
        // Mobile Safari sometimes scrolls the document when focusing an input.
        // Keep the app shell at the top before applying keyboard geometry.
        try { window.scrollTo(0, 0); } catch (_) {}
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
      if (document.hidden) {
        // Android Edge can keep the old visualViewport height and focused
        // input after returning from background, leaving a blank keyboard
        // area. Drop focus and the stale keyboard state while hidden.
        const active = activeEditor();
        if (active && active.blur) active.blur();
        resetKeyboardState();
      } else {
        if (!activeEditor()) resetKeyboardState();
        schedule(120);
      }
    });
    window.addEventListener('pagehide', () => {
      const active = activeEditor();
      if (active && active.blur) active.blur();
      resetKeyboardState();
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

  TP.backgroundTicks = { run: runBackgroundTicks, reset: resetBackgroundTick };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
