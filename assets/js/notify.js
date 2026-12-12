(function () {
  const TP = window.TP;
  const state = { audio: null, audioUrl: null, pipVideo: null, pipStream: null, armed: false, sw: null, alertCtx: null, lastSoundAt: 0, keepAliveTimer: null };
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function registerSW() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    if (state.sw) return Promise.resolve(state.sw);
    state.sw = navigator.serviceWorker.register('sw.js')
      .then(() => navigator.serviceWorker.ready)
      .catch(() => { state.sw = null; return null; });
    return state.sw;
  }

  function cfg() {
    return TP.settings?.notify || { background: false, keepAlive: 'silent', system: true, videoCall: true };
  }

  function notificationSupported() {
    return typeof window.Notification !== 'undefined' && ('serviceWorker' in navigator || typeof window.Notification === 'function');
  }

  async function requestPermission() {
    if (!notificationSupported()) return 'unsupported';
    try {
      if (Notification.permission === 'granted') return 'granted';
      if (Notification.permission === 'denied') return 'denied';
      return await Notification.requestPermission();
    } catch (_) {
      return 'denied';
    }
  }

  function silentWavUrl() {
    const sampleRate = 8000;
    const samples = sampleRate;
    const buffer = new ArrayBuffer(44 + samples * 2);
    const view = new DataView(buffer);
    const write = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); write(8, 'WAVE');
    write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, 'data'); view.setUint32(40, samples * 2, true);
    return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  }

  function stopKeepAlive() {
    if (state.keepAliveTimer) { clearInterval(state.keepAliveTimer); state.keepAliveTimer = null; }
    if (state.audio) {
      try { state.audio.pause(); } catch (_) {}
      try { state.audio.remove(); } catch (_) {}
    }
    if (state.audioUrl) { try { URL.revokeObjectURL(state.audioUrl); } catch (_) {} }
    state.audio = null; state.audioUrl = null;
    if (state.pipVideo) {
      try { if (document.pictureInPictureElement === state.pipVideo) document.exitPictureInPicture(); } catch (_) {}
      try { state.pipVideo.pause(); } catch (_) {}
      state.pipVideo.remove();
    }
    if (state.pipStream) { state.pipStream.getTracks().forEach(t => t.stop()); state.pipStream = null; }
    state.pipVideo = null;
  }

  async function startKeepAlive(mode) {
    primeAlertContext();
    stopKeepAlive();
    if (mode === 'silent') {
      try {
        state.audioUrl = silentWavUrl();
        const audio = new Audio(state.audioUrl);
        audio.loop = true;
        audio.volume = 0.001;
        audio.preload = 'auto';
        audio.setAttribute('playsinline', '');
        audio.style.cssText = 'position:fixed;left:-4px;top:-4px;width:1px;height:1px;opacity:0.01;pointer-events:none';
        document.body.appendChild(audio);
        state.audio = audio;
        await audio.play().catch(() => {});
        // Android Edge may pause the keepalive media when backgrounded. A
        // single low-frequency watchdog keeps the notification channel alive.
        state.keepAliveTimer = setInterval(() => {
          if (document.hidden && state.audio?.paused) state.audio.play().catch(() => {});
        }, 15000);
      } catch (_) {}
      return;
    }
    if (mode === 'pip') {
      if (!document.pictureInPictureEnabled || !HTMLVideoElement.prototype.requestPictureInPicture) {
        TP.ui?.toast('当前浏览器不支持画中画保活，已切换为静音音频', { type: 'error' });
        return startKeepAlive('silent');
      }
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 320; canvas.height = 180;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#202633'; ctx.fillRect(0, 0, 320, 180);
          ctx.fillStyle = '#e8edf4'; ctx.font = '22px serif'; ctx.fillText('Tart · 后台保活', 24, 94);
        }
        state.pipStream = canvas.captureStream(1);
        const video = document.createElement('video');
        video.muted = true; video.playsInline = true; video.autoplay = true;
        video.srcObject = state.pipStream;
        video.style.position = 'fixed'; video.style.width = '1px'; video.style.height = '1px'; video.style.opacity = '0.01';
        document.body.appendChild(video);
        state.pipVideo = video;
        await video.play().catch(() => {});
        await video.requestPictureInPicture().catch(() => {});
      } catch (_) {
        TP.ui?.toast('画中画启动失败，已改为静音音频保活', { type: 'error' });
        return startKeepAlive('silent');
      }
    }
  }

  async function apply({ userGesture = false } = {}) {
    if (userGesture) primeAlertContext();
    const c = cfg();
    if (!c.background) { stopKeepAlive(); return; }
    if (c.system) {
      const permission = await requestPermission();
      if (permission === 'denied' || permission === 'unsupported') {
        TP.ui?.toast('系统通知权限未开启，仍会保持后台保活', { type: 'error', duration: 3000 });
      }
    }
    if (userGesture) await registerSW();
    if (userGesture) await startKeepAlive(c.keepAlive);
    else {
      await registerSW();
      armAutoStart();
    }
  }

  function armAutoStart() {
    if (state.armed) return;
    const c = cfg();
    if (!c.background) return;
    state.armed = true;
    const mode = c.keepAlive === 'pip' ? 'pip' : 'silent';
    const start = async () => {
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('keydown', start, true);
      if (cfg().background) await startKeepAlive(cfg().keepAlive === 'pip' ? 'pip' : mode);
    };
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('keydown', start, true);
  }

  function bodyOf(message) {
    if (!message) return 'TA 发来一条新消息';
    if (message.type === 'sticker') return '[表情包]';
    if (message.type === 'image') return '[图片]';
    if (message.type === 'emoji') return message.text || '[emoji]';
    if (message.type === 'pat') return message.text || '拍了拍你';
    if (message.type === 'listen') return '邀请你一起听歌';
    return String(message.text || '新消息').replace(/\s+/g, ' ').slice(0, 100);
  }

  function primeAlertContext() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!state.alertCtx) state.alertCtx = new Ctx();
      if (state.alertCtx.state === 'suspended') state.alertCtx.resume().catch(() => {});
    } catch (_) {}
  }

  function playNotificationSound() {
    // iOS 使用系统通知自有提示音，网页不要叠加第二层声音。
    if (isIOS()) return;
    if (Date.now() - state.lastSoundAt < 700) return;
    state.lastSoundAt = Date.now();
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!state.alertCtx) state.alertCtx = new Ctx();
      const ctx = state.alertCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, start);
      osc.frequency.setValueAtTime(980, start + 0.12);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    } catch (_) {}
  }

  async function sendNotification(title, body, tag) {
    if (!notificationSupported() || Notification.permission !== 'granted') return false;
    const registration = await registerSW();
    const icon = registration ? new URL('assets/icons/tart-icon-192.png', registration.scope).href : 'assets/icons/tart-icon-192.png';
    const badge = registration ? new URL('assets/icons/tart-icon-32.png', registration.scope).href : 'assets/icons/tart-icon-32.png';
    if (registration && typeof registration.showNotification === 'function') {
      try {
        await registration.showNotification(title, {
          body,
          tag,
          renotify: true,
          silent: false,
          vibrate: [120, 80, 120],
          icon,
          badge,
          data: { url: './' }
        });
        playNotificationSound();
        return true;
      } catch (_) {}
    }
    try {
      const n = new Notification(title, { body, tag, icon, silent: false });
      n.onclick = () => { try { window.focus(); n.close(); } catch (_) {} };
      playNotificationSound();
      return true;
    } catch (_) { return false; }
  }

  function isActiveChat(contact) {
    const route = TP.router?.current;
    return !document.hidden && route?.name === 'chat' && route.params?.id === contact.id;
  }

  function onRoleMessage(contact, message) {
    const c = cfg();
    if (!c.background || !c.system) return;
    if (isActiveChat(contact)) return;
    sendNotification(`${contact.name || '角色'} · Tart`, bodyOf(message), `tart-msg-${message.id}`);
  }

  function videoCallInvite(contact) {
    const c = cfg();
    if (!c.videoCall) return;
    if (isActiveChat(contact)) return;
    sendNotification(`${contact.name || '角色'} 邀请你视频通话`, '打开 Tart 查看视频通话邀请', `tart-call-${contact.id}-${Date.now()}`);
  }

  function readNoReply(contact) {
    sendNotification('Tart · 已读不回', `【${contact.name || '角色'}已读不回】`, `tart-read-${contact.id}-${Date.now()}`);
  }

  async function init() {
    await registerSW();
    if (cfg().background) armAutoStart();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !state.audio || !cfg().background) return;
    if (state.audio.paused) state.audio.play().catch(() => {});
  });

  async function test() {
    const permission = await requestPermission();
    if (permission !== 'granted') { TP.ui?.toast('浏览器没有授予通知权限', { type: 'error' }); return; }
    await registerSW();
    await sendNotification('Tart 通知测试', '如果你看到这条通知，系统通知已经开启。', `tart-test-${Date.now()}`);
    TP.ui?.toast('测试通知已发送', { type: 'success' });
  }

  TP.notify = { cfg, apply, init, armAutoStart, startKeepAlive, stopKeepAlive, requestPermission, notificationSupported, onRoleMessage, videoCallInvite, readNoReply, test };
})();
