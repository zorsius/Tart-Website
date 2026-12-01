(function () {
  const TP = window.TP;
  const state = { audio: null, audioUrl: null, pipVideo: null, pipStream: null, armed: false };

  function cfg() {
    return TP.settings?.notify || { background: false, keepAlive: 'silent', system: true, videoCall: true };
  }

  function notificationSupported() {
    return typeof window.Notification !== 'undefined';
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
    if (state.audio) { try { state.audio.pause(); } catch (_) {} }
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
    stopKeepAlive();
    if (mode === 'silent') {
      try {
        state.audioUrl = silentWavUrl();
        const audio = new Audio(state.audioUrl);
        audio.loop = true; audio.volume = 0; audio.preload = 'auto';
        state.audio = audio;
        await audio.play().catch(() => {});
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
    const c = cfg();
    if (!c.background) { stopKeepAlive(); return; }
    if (c.system) {
      const permission = await requestPermission();
      if (permission === 'denied' || permission === 'unsupported') {
        TP.ui?.toast('系统通知权限未开启，仍会保持后台保活', { type: 'error', duration: 3000 });
      }
    }
    if (userGesture) await startKeepAlive(c.keepAlive);
    else if (c.keepAlive === 'silent') armAutoStart();
  }

  function armAutoStart() {
    if (state.armed) return;
    const c = cfg();
    if (!c.background || c.keepAlive !== 'silent') return;
    state.armed = true;
    const start = async () => {
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('keydown', start, true);
      if (cfg().background) await startKeepAlive('silent');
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

  function sendNotification(title, body, tag) {
    if (!notificationSupported() || Notification.permission !== 'granted') return false;
    try {
      const n = new Notification(title, { body, tag, icon: undefined, silent: false });
      n.onclick = () => { try { window.focus(); n.close(); } catch (_) {} };
      return true;
    } catch (_) { return false; }
  }

  function onRoleMessage(contact, message) {
    const c = cfg();
    if (!c.background || !c.system || !document.hidden) return;
    sendNotification(`${contact.name || '角色'} · Tart`, bodyOf(message), `tart-msg-${message.id}`);
  }

  function videoCallInvite(contact) {
    const c = cfg();
    if (!c.videoCall || !document.hidden) return;
    sendNotification(`${contact.name || '角色'} 邀请你视频通话`, '打开 Tart 查看视频通话邀请', `tart-call-${contact.id}-${Date.now()}`);
  }

  function readNoReply(contact) {
    sendNotification('Tart · 已读不回', `【${contact.name || '角色'}已读不回】`, `tart-read-${contact.id}-${Date.now()}`);
  }

  async function test() {
    const permission = await requestPermission();
    if (permission !== 'granted') { TP.ui?.toast('浏览器没有授予通知权限', { type: 'error' }); return; }
    sendNotification('Tart 通知测试', '如果你看到这条通知，系统通知已经开启。', `tart-test-${Date.now()}`);
    TP.ui?.toast('测试通知已发送', { type: 'success' });
  }

  TP.notify = { cfg, apply, armAutoStart, startKeepAlive, stopKeepAlive, requestPermission, notificationSupported, onRoleMessage, videoCallInvite, readNoReply, test };
})();
