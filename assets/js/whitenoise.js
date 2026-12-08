(function () {
  const TP = window.TP;
  const { esc } = TP.util;

  // Audio is streamed from A Soft Murmur's public preview files. One <audio>
  // element is reused, so the browser buffers only the current track.
  const BASE = 'https://st1.asoftmurmur.com/assets/p/content';
  const TYPES = [
    { key: 'rain', name: '雨声', desc: '连续的雨幕，适合专注', file: 'rain/glue-rain.mp4' },
    { key: 'waves', name: '海浪', desc: '缓慢起伏，适合放松', file: 'waves/glue-waves.mp4' },
    { key: 'wind', name: '风声', desc: '空旷的风，适合阅读', file: 'wind/glue-wind.mp4' },
    { key: 'fire', name: '篝火', desc: '细碎的火焰声，适合睡前', file: 'fire/glue-fire.mp4' },
    { key: 'whitenoise', name: '白噪音', desc: '均匀明亮，屏蔽环境音', file: 'whitenoise/glue-whitenoise.mp4' },
    { key: 'brownnoise', name: '棕噪音', desc: '低沉厚实，适合入睡', file: 'brownnoise/glue-brownnoise.mp4' },
    { key: 'birds', name: '鸟鸣', desc: '清晨林间的鸟声', file: 'birds/glue-birds.mp4' },
    { key: 'stream', name: '溪流', desc: '流动的水声', file: 'stream/glue-stream.mp4' }
  ];
  const TIMERS = [15, 30, 60, 90];

  const state = {
    audio: null,
    playing: false,
    type: 'rain',
    timerMinutes: 0,
    timerId: null,
    endsAt: 0,
    loading: false,
    mode: 'remote',
    ctx: null,
    sourceNode: null,
    gainNode: null
  };

  function emit() {
    window.dispatchEvent(new CustomEvent('tp:whitenoise-state', {
      detail: { playing: state.playing, type: state.type, timerMinutes: state.timerMinutes, endsAt: state.endsAt }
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

  function ensureAudio() {
    if (state.audio) return state.audio;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.referrerPolicy = 'no-referrer';
    audio.setAttribute('playsinline', '');
    audio.addEventListener('ended', () => {
      // loop should handle this; restart if a browser ends the stream.
      if (state.playing) audio.play().catch(() => {});
    });
    audio.addEventListener('error', () => {
      if (!state.loading) TP.ui.toast('白噪音加载失败，请检查网络', { type: 'error' });
      stop();
    });
    state.audio = audio;
    return audio;
  }

  function sourceFor(type) {
    const item = TYPES.find(t => t.key === type) || TYPES[0];
    return `${BASE}/${item.file}`;
  }

  function startLocal(type) {
    stop();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    try {
      const ctx = new Ctx();
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let brown = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        let sample = white;
        if (type === 'pink' || type === 'brownnoise' || type === 'rain' || type === 'stream') {
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
        } else if (type === 'brownnoise') {
          brown = (brown + white * 0.02) * 0.998;
          sample = brown * 3.2;
        }
        data[i] = Math.max(-1, Math.min(1, sample * 0.6));
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      source.connect(gain).connect(ctx.destination);
      source.start();
      state.ctx = ctx;
      state.sourceNode = source;
      state.gainNode = gain;
      state.mode = 'local';
      state.playing = true;
      armTimer();
      emit();
      TP.ui.toast('在线音源不可用，已切换为本地白噪音', { type: 'default', duration: 2600 });
      return true;
    } catch (_) {
      stop();
      return false;
    }
  }

  async function start(type = state.type) {
    state.type = TYPES.some(t => t.key === type) ? type : TYPES[0].key;
    if (state.playing && state.audio && state.audio.src) {
      // same type already playing
      if (state.audio.src === sourceFor(state.type)) return true;
    }
    stop();
    // White noise and music must never play together.
    const music = TP.music?.player?.audio;
    if (music && !music.paused) music.pause();
    const audio = ensureAudio();
    state.loading = true;
    state.mode = 'remote';
    audio.src = sourceFor(state.type);
    try { audio.load(); } catch (_) {}
    try {
      await audio.play();
      state.playing = true;
      state.loading = false;
      armTimer();
      emit();
      return true;
    } catch (err) {
      state.loading = false;
      state.lastError = `${err?.name || 'Error'}: ${err?.message || ''}`;
      console.warn('White noise playback failed:', state.lastError, audio.error);
      return startLocal(state.type);
    }
  }

  function stop() {
    stopTimer();
    if (state.audio) {
      try { state.audio.pause(); } catch (_) {}
      state.audio.removeAttribute('src');
      try { state.audio.load(); } catch (_) {}
    }
    if (state.sourceNode) {
      try { state.sourceNode.stop(); } catch (_) {}
      try { state.sourceNode.disconnect(); } catch (_) {}
    }
    if (state.ctx) {
      try { state.ctx.close(); } catch (_) {}
    }
    state.sourceNode = null;
    state.ctx = null;
    state.gainNode = null;
    state.playing = false;
    state.loading = false;
    emit();
  }

  function toggle() {
    if (state.playing) { stop(); return false; }
    start(state.type);
    return true;
  }

  function setType(type) {
    const next = TYPES.some(t => t.key === type) ? type : TYPES[0].key;
    if (state.playing && next !== state.type) {
      state.type = next;
      start(next);
    } else {
      state.type = next;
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
      type: state.type,
      mode: state.mode,
      timerMinutes: state.timerMinutes,
      endsAt: state.endsAt,
      lastError: state.lastError || '',
      remaining: state.endsAt ? Math.max(0, state.endsAt - Date.now()) : 0
    };
  }

  TP.whitenoise = {
    TYPES, TIMERS, getState,
    isPlaying: () => state.playing,
    start, stop, toggle, setType, setTimer
  };

  TP.screens.whitenoise = {
    async render() {
      const saved = await TP.db.getMeta('whitenoise', null).catch(() => null);
      const type = TYPES.some(t => t.key === saved?.type) ? saved.type : state.type;
      const timer = Number(saved?.timerMinutes) || 0;
      state.type = type;
      state.timerMinutes = timer;
      const playing = state.playing;
      const timerLabel = timer ? `${timer} 分钟后关闭` : '未定时';
      const html = `<div class="app-view whitenoise-view">
        ${TP.ui.navbar('白噪音', { back: true })}
        <div class="screen-scroll">
          <section class="whitenoise-hero">
            <span class="eyebrow">A SOFT MURMUR</span>
            <h2>把世界调成静音</h2>
            <p>环境音来自 A Soft Murmur。白噪音不会和音乐同时播放；离开此页后可在音乐悬浮栏继续开关。</p>
            <button class="btn btn-primary btn-block" id="noiseToggle">${TP.icon(playing ? 'pause' : 'play', 17)} ${playing ? '暂停白噪音' : '开始白噪音'}</button>
            <p class="form-hint" id="noiseStatus">${playing ? '正在播放 · ' + timerLabel : '未播放'}</p>
          </section>
          <section class="setting-group">
            <h2 class="group-title">声音类型</h2>
            <div class="theme-mode-grid">
              ${TYPES.map(t => `<button class="theme-mode-card ${type === t.key ? 'selected' : ''}" data-noise-type="${t.key}">
                <span class="material-copy"><strong>${esc(t.name)}</strong><small>${esc(t.desc)}</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>`).join('')}
            </div>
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
          <p class="form-hint">${TP.icon('shield', 14)} 音频由 asoftmurmur.com 提供，只在播放时联网；不下载、不缓存整首音频。</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },

    mount(root, params, ctx) {
      const save = async () => {
        await TP.db.setMeta('whitenoise', { type: state.type, timerMinutes: state.timerMinutes }).catch(() => {});
      };
      const timerText = () => {
        if (!state.timerMinutes) return '未设定时';
        if (!state.endsAt) return `${state.timerMinutes} 分钟后关闭`;
        const left = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 60000));
        return `${left} 分钟后关闭`;
      };
      const refresh = () => {
        const btn = root.querySelector('#noiseToggle');
        if (btn) btn.innerHTML = `${TP.icon(state.playing ? 'pause' : 'play', 17)} ${state.playing ? '暂停白噪音' : '开始白噪音'}`;
        const status = root.querySelector('#noiseStatus');
        if (status) status.textContent = state.playing ? `正在播放 · ${timerText()}` : '未播放';
      };
      root.querySelector('#noiseToggle').addEventListener('click', () => {
        if (state.playing) stop(); else start(state.type);
        refresh();
      });
      root.querySelectorAll('[data-noise-type]').forEach(btn => {
        btn.addEventListener('click', () => {
          setType(btn.dataset.noiseType);
          root.querySelectorAll('[data-noise-type]').forEach(b => b.classList.toggle('selected', b === btn));
          save();
          refresh();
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

