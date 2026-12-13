(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  const TIMERS = [15, 30, 60, 90];

  const state = {
    audio: null,
    objectUrl: '',
    playing: false,
    trackId: '',
    trackName: '',
    timerMinutes: 0,
    timerId: null,
    endsAt: 0,
    tracks: [],
    loading: false
  };

  function emit() {
    window.dispatchEvent(new CustomEvent('tp:whitenoise-state', {
      detail: {
        playing: state.playing,
        trackId: state.trackId,
        trackName: state.trackName,
        timerMinutes: state.timerMinutes,
        endsAt: state.endsAt
      }
    }));
  }

  function stopTimer() {
    if (state.timerId) clearTimeout(state.timerId);
    state.timerId = null;
    state.endsAt = 0;
  }

  function armTimer() {
    stopTimer();
    if (!state.timerMinutes) return;
    state.endsAt = Date.now() + state.timerMinutes * 60 * 1000;
    state.timerId = setTimeout(() => stop(), state.timerMinutes * 60 * 1000);
  }

  function releaseObjectUrl() {
    if (state.objectUrl) {
      try { URL.revokeObjectURL(state.objectUrl); } catch (_) {}
      state.objectUrl = '';
    }
  }

  function ensureAudio() {
    if (state.audio) return state.audio;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'metadata';
    audio.setAttribute('playsinline', '');
    audio.hidden = true;
    // Keeping the element in the DOM is more reliable on iOS Safari.
    document.body.appendChild(audio);
    audio.addEventListener('error', () => {
      if (!state.audio?.src) return;
      if (!state.loading) TP.ui.toast('白噪音音频读取失败', { type: 'error' });
      stop();
    });
    state.audio = audio;
    return audio;
  }

  async function loadTracks() {
    state.tracks = (await TP.db.all('whitenoise').catch(() => []))
      .sort((a, b) => b.createdAt - a.createdAt);
    return state.tracks;
  }

  async function start(trackId = state.trackId) {
    const tracks = state.tracks.length ? state.tracks : await loadTracks();
    const track = tracks.find(t => t.id === trackId) || tracks[0];
    if (!track || !track.blob) {
      TP.ui.toast('请先导入一个 MP3 白噪音文件', { type: 'error' });
      return false;
    }
    if (state.playing && state.trackId === track.id) return true;
    stop();
    // White noise and music must never play together.
    const music = TP.music?.player?.audio;
    if (music && !music.paused) music.pause();
    const audio = ensureAudio();
    state.loading = true;
    state.objectUrl = URL.createObjectURL(track.blob);
    audio.src = state.objectUrl;
    try { audio.load(); } catch (_) {}
    try {
      await audio.play();
      state.trackId = track.id;
      state.trackName = track.name || '白噪音';
      state.playing = true;
      state.loading = false;
      armTimer();
      emit();
      return true;
    } catch (err) {
      state.loading = false;
      console.warn('White noise playback failed:', err);
      releaseObjectUrl();
      TP.ui.toast('白噪音播放失败，请换一个 MP3 文件', { type: 'error' });
      return false;
    }
  }

  function pause() {
    stopTimer();
    if (state.audio && state.playing) {
      try { state.audio.pause(); } catch (_) {}
    }
    state.playing = false;
    // Keep the object URL/track so the floating bar can resume it manually.
    emit();
  }

  function stop() {
    stopTimer();
    if (state.audio) {
      try { state.audio.pause(); } catch (_) {}
      state.audio.removeAttribute('src');
      try { state.audio.load(); } catch (_) {}
    }
    releaseObjectUrl();
    state.playing = false;
    state.loading = false;
    emit();
  }

  function toggle() {
    if (state.playing) { pause(); return false; }
    if (state.trackId) { start(state.trackId); return true; }
    return false;
  }

  async function stepTrack(direction) {
    const tracks = state.tracks.length ? state.tracks : await loadTracks();
    if (tracks.length < 2) return;
    let index = tracks.findIndex(t => t.id === state.trackId);
    if (index < 0) index = 0;
    index = (index + direction + tracks.length) % tracks.length;
    const next = tracks[index];
    const wasPlaying = state.playing;
    state.trackId = next.id;
    state.trackName = next.name || '白噪音';
    if (wasPlaying) await start(next.id);
    else emit();
  }

  function setTrack(trackId) {
    if (state.playing) start(trackId);
    else {
      const track = state.tracks.find(t => t.id === trackId);
      if (track) {
        state.trackId = track.id;
        state.trackName = track.name || '白噪音';
      }
      emit();
    }
  }

  function setTimer(minutes) {
    state.timerMinutes = Number(minutes) || 0;
    if (state.playing) armTimer();
    emit();
  }

  function getState() {
    return {
      playing: state.playing,
      trackId: state.trackId,
      trackName: state.trackName,
      timerMinutes: state.timerMinutes,
      endsAt: state.endsAt,
      remaining: state.endsAt ? Math.max(0, state.endsAt - Date.now()) : 0
    };
  }

  async function importFiles() {
    const files = await TP.files.pickFiles({ accept: 'audio/mpeg,.mp3,audio/mp3', multiple: true });
    if (!files.length) return 0;
    const rows = [];
    for (const file of files) {
      const name = String(file.name || '');
      if (!/\.mp3$/i.test(name) && !/mpeg|mp3/i.test(file.type || '')) continue;
      if (file.size > 30 * 1024 * 1024) {
        TP.ui.toast(`${name} 超过 30MB，已跳过`, { type: 'error', duration: 2600 });
        continue;
      }
      rows.push({
        id: TP.util.uid('noise'),
        name: name.replace(/\.mp3$/i, '').slice(0, 60) || '白噪音',
        blob: file,
        size: file.size,
        createdAt: Date.now() + rows.length
      });
    }
    if (rows.length) {
      await TP.db.bulkPut('whitenoise', rows);
      state.tracks = [];
      TP.ui.toast(`已导入 ${rows.length} 个白噪音`, { type: 'success' });
    } else if (files.length) {
      TP.ui.toast('没有可导入的 MP3 文件', { type: 'error' });
    }
    return rows.length;
  }

  async function removeTrack(trackId) {
    if (state.trackId === trackId) stop();
    await TP.db.remove('whitenoise', trackId);
    state.tracks = state.tracks.filter(t => t.id !== trackId);
    if (state.trackId === trackId) {
      state.trackId = '';
      state.trackName = '';
    }
    emit();
  }

  TP.whitenoise = {
    TIMERS, getState, loadTracks, importFiles, removeTrack,
    isPlaying: () => state.playing,
    hasActive: () => !!(state.trackId && state.objectUrl),
    start, stop, pause, toggle, setTrack, setTimer,
    next: () => stepTrack(1), prev: () => stepTrack(-1)
  };

  TP.screens.whitenoise = {
    async render() {
      const saved = await TP.db.getMeta('whitenoise', null).catch(() => null);
      const tracks = await loadTracks();
      if (saved?.trackId && tracks.some(t => t.id === saved.trackId)) {
        state.trackId = saved.trackId;
        state.trackName = tracks.find(t => t.id === saved.trackId).name || '白噪音';
      } else if (!state.trackId && tracks.length) {
        state.trackId = tracks[0].id;
        state.trackName = tracks[0].name || '白噪音';
      }
      const timer = Number(saved?.timerMinutes) || 0;
      state.timerMinutes = timer;
      const playing = state.playing;
      const timerLabel = timer ? `${timer} 分钟后关闭` : '未定时';
      const current = tracks.find(t => t.id === state.trackId);
      const html = `<div class="app-view whitenoise-view">
        ${TP.ui.navbar('白噪音', { back: true })}
        <div class="screen-scroll">
          <section class="whitenoise-hero">
            <span class="eyebrow">YOUR OWN SOUNDS</span>
            <h2>把世界调成静音</h2>
            <p>从手机文件导入 MP3 白噪音，文件只保存在本机。白噪音不会和音乐同时播放，离开此页后可在音乐悬浮栏继续开关。</p>
            <button class="btn btn-primary btn-block" id="noiseToggle" ${tracks.length ? '' : 'disabled'}>${TP.icon(playing ? 'pause' : 'play', 17)} ${playing ? '暂停白噪音' : '开始白噪音'}</button>
            <p class="form-hint" id="noiseStatus">${playing ? '正在播放 · ' + timerLabel : (tracks.length ? '已选择：' + esc(current?.name || '') : '还没有导入白噪音')}</p>
          </section>
          <section class="setting-group">
            <h2 class="group-title">导入本地白噪音</h2>
            <button class="btn btn-secondary btn-block" id="noiseImport">${TP.icon('upload', 17)} 从手机文件导入 MP3</button>
            <p class="group-note">支持一次选择多个 MP3，单个文件不超过 30MB；只保存音频文件，不会解码进内存。</p>
          </section>
          <section class="setting-group">
            <h2 class="group-title">我的白噪音</h2>
            ${tracks.length ? `<div class="theme-mode-grid">${tracks.map(t => `<div class="theme-mode-card ${state.trackId === t.id ? 'selected' : ''}" data-noise-track="${escAttr(t.id)}">
              <span class="material-copy"><strong>${esc(t.name)}</strong><small>${(t.size / 1024 / 1024).toFixed(1)} MB</small></span>
              <button class="text-action danger-text" data-noise-delete="${escAttr(t.id)}" aria-label="删除">${TP.icon('trash', 13)}</button>
            </div>`).join('')}</div>` : `<div class="sticker-loading">还没有白噪音，先导入一个 MP3。</div>`}
          </section>
          <section class="setting-group">
            <h2 class="group-title">定时关闭</h2>
            <div class="theme-mode-grid">
              ${TIMERS.map(m => `<button class="theme-mode-card ${timer === m ? 'selected' : ''}" data-noise-timer="${m}">
                <span class="material-copy"><strong>${m} 分钟</strong><small>到点自动暂停</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>`).join('')}
              <button class="theme-mode-card ${timer === 0 ? 'selected' : ''}" data-noise-timer="0">
                <span class="material-copy"><strong>不自动关闭</strong><small>手动暂停</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>
            </div>
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },

    mount(root, params, ctx) {
      const save = async () => {
        await TP.db.setMeta('whitenoise', {
          trackId: state.trackId,
          timerMinutes: state.timerMinutes
        }).catch(() => {});
      };
      const timerText = () => {
        if (!state.timerMinutes) return '未设定时';
        if (!state.endsAt) return `${state.timerMinutes} 分钟后关闭`;
        const left = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 60000));
        return `${left} 分钟后关闭`;
      };
      const refresh = () => {
        const btn = root.querySelector('#noiseToggle');
        if (btn) {
          btn.disabled = !state.tracks.length;
          btn.innerHTML = `${TP.icon(state.playing ? 'pause' : 'play', 17)} ${state.playing ? '暂停白噪音' : '开始白噪音'}`;
        }
        const status = root.querySelector('#noiseStatus');
        if (status) status.textContent = state.playing ? `正在播放 · ${timerText()}` : (state.tracks.length ? `已选择：${state.trackName || ''}` : '还没有导入白噪音');
      };
      root.querySelector('#noiseToggle').addEventListener('click', () => {
        if (state.playing) stop(); else start();
        refresh();
      });
      root.querySelector('#noiseImport').addEventListener('click', async () => {
        await importFiles();
        await loadTracks();
        TP.router.refresh();
      });
      root.querySelectorAll('[data-noise-track]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          if (e.target.closest('[data-noise-delete]')) return;
          setTrack(btn.dataset.noiseTrack);
          root.querySelectorAll('[data-noise-track]').forEach(b => b.classList.toggle('selected', b === btn));
          save();
          refresh();
        });
      });
      root.querySelectorAll('[data-noise-delete]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await removeTrack(btn.dataset.noiseDelete);
          await loadTracks();
          TP.router.refresh();
        });
      });
      root.querySelectorAll('[data-noise-timer]').forEach(btn => {
        btn.addEventListener('click', () => {
          setTimer(Number(btn.dataset.noiseTimer));
          root.querySelectorAll('[data-noise-timer]').forEach(b => b.classList.toggle('selected', b === btn));
          save();
          refresh();
        });
      });
      const onState = () => refresh();
      window.addEventListener('tp:whitenoise-state', onState);
      if (ctx) ctx.onDestroy(() => window.removeEventListener('tp:whitenoise-state', onState));
    }
  };
})();
