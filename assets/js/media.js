(function () {
  const TP = window.TP;
  const { esc, escAttr, uid, formatDate } = TP.util;

  /* ================= Photos ================= */
  let photoImageObserver = null;

  function hydratePhotoImages(container) {
    const images = Array.from(container.querySelectorAll('img[data-photo-src]'));
    if (!images.length) return;
    if (!('IntersectionObserver' in window)) {
      images.forEach(img => { img.src = img.dataset.photoSrc; img.removeAttribute('data-photo-src'); });
      return;
    }
    if (photoImageObserver) photoImageObserver.disconnect();
    const scrollRoot = container.closest('.screen-scroll');
    photoImageObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const img = entry.target;
        if (img.dataset.photoSrc) {
          img.src = img.dataset.photoSrc;
          img.removeAttribute('data-photo-src');
        }
        photoImageObserver?.unobserve(img);
      });
    }, { root: scrollRoot || null, rootMargin: '220px 0px' });
    images.forEach(img => photoImageObserver.observe(img));
  }

  function photoGroupsHTML(photos) {
    const groups = new Map();
    photos.forEach(photo => {
      const d = new Date(photo.createdAt);
      const key = `${d.getFullYear()}年${d.getMonth() + 1}月`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(photo);
    });
    return Array.from(groups.entries()).map(([label, list]) => `<section class="photo-group" data-photo-group>
      <h2 class="photo-group-title">${esc(label)}</h2>
      <div class="photo-grid">${list.map(photo => `<button class="photo-item" data-photo-id="${escAttr(photo.id)}" data-fav="${photo.favorite ? '1' : '0'}">
        <img data-photo-src="${escAttr(photo.dataUrl)}" alt="${escAttr(photo.title || '照片')}" loading="lazy" decoding="async">
        ${photo.favorite ? `<span class="photo-fav">${TP.icon('heart-fill', 13)}</span>` : ''}
      </button>`).join('')}</div>
    </section>`).join('');
  }

  const PHOTO_PAGE_SIZE = document.documentElement.classList.contains('low-power') ? 18 : 30;

  TP.screens.photos = {
    async render() {
      const [photos, total] = await Promise.all([
        TP.db.photosBefore(Number.POSITIVE_INFINITY, PHOTO_PAGE_SIZE),
        TP.db.count('photos')
      ]);
      photos.sort((a, b) => b.createdAt - a.createdAt);
      const html = `<div class="app-view photos-view">
        ${TP.ui.navbar('相册', { back: true, right: `<button class="nav-icon-btn" id="importPhotos" aria-label="导入照片">${TP.icon('plus', 22)}</button>` })}
        <div class="screen-scroll photos-scroll">
          <header class="photos-header">
            <div><span class="eyebrow">MY GALLERY</span><h1>所有照片</h1><p>${total} 张照片 · ${photos.filter(p => p.favorite).length} 张收藏已加载</p></div>
            <button class="photos-import-card" id="importPhotosHero">
              <span>${TP.icon('plus', 20)}</span>
              <strong>导入照片</strong>
            </button>
          </header>
          <div class="photos-tabs">
            <button class="active" data-photo-filter="all">全部</button>
            <button data-photo-filter="favorite">${TP.icon('heart', 14)} 收藏</button>
          </div>
          <div id="photoGroups">${photos.length ? photoGroupsHTML(photos) : TP.ui.emptyState('photos', '相册还是空的', '导入一些照片，把日子留在画面里。', `<button class="btn btn-primary btn-sm" id="emptyImportPhotos">导入照片</button>`)}</div>
          ${total > photos.length ? `<button class="btn btn-secondary btn-block" id="loadMorePhotos" data-oldest="${photos.length ? photos[photos.length - 1].createdAt : ''}">加载更多照片（剩余 ${total - photos.length} 张）</button>` : ''}
          <p class="photos-foot">照片仅保存在本机 · 支持从相册或本地文件导入</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root) {
      const importPhotos = async () => {
        const files = await TP.files.pickFiles({ accept: 'image/*', multiple: true });
        if (!files.length) return;
        let added = 0;
        TP.ui.toast(`正在处理 ${files.length} 张照片…`, { duration: 1600 });
        for (const file of files) {
          try {
            const dataUrl = await TP.files.compressImage(file, { max: 1800, quality: 0.84 });
            await TP.db.put('photos', {
              id: uid('photo'),
              title: file.name.replace(/\.[^.]+$/, '') || '未命名',
              dataUrl,
              createdAt: Date.now(),
              favorite: false
            });
            added++;
          } catch (_) { console.error('Photo import failed', file.name); }
        }
        if (added) {
          TP.ui.toast(`${added} 张照片已加入相册`, { type: 'success' });
          TP.router.refresh();
        } else {
          TP.ui.toast('没有照片被导入', { type: 'error' });
        }
      };
      hydratePhotoImages(root);
      root.querySelector('#importPhotos').addEventListener('click', importPhotos);
      root.querySelector('#importPhotosHero').addEventListener('click', importPhotos);
      root.querySelector('#emptyImportPhotos')?.addEventListener('click', importPhotos);

      root.querySelector('#loadMorePhotos')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        const oldest = Number(button.dataset.oldest) || Number.POSITIVE_INFINITY;
        const next = await TP.db.photosBefore(oldest, PHOTO_PAGE_SIZE);
        next.sort((a, b) => b.createdAt - a.createdAt);
        const container = root.querySelector('#photoGroups');
        if (container) {
          container.insertAdjacentHTML('beforeend', photoGroupsHTML(next));
          hydratePhotoImages(container);
        }
        const activeFilter = root.querySelector('[data-photo-filter].active')?.dataset.photoFilter;
        if (activeFilter === 'favorite') {
          next.forEach(photo => {
            if (photo.favorite) return;
            const el = root.querySelector(`[data-photo-id="${photo.id}"]`);
            if (el) el.hidden = true;
          });
        }
        const total = await TP.db.count('photos');
        const loaded = root.querySelectorAll('.photo-item').length;
        if (next.length && loaded < total) {
          button.dataset.oldest = next[next.length - 1].createdAt;
          button.textContent = `加载更多照片（剩余 ${total - loaded} 张）`;
          button.disabled = false;
        } else {
          button.remove();
        }
      });
      root.querySelectorAll('[data-photo-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          root.querySelectorAll('[data-photo-filter]').forEach(b => b.classList.toggle('active', b === btn));
          const filter = btn.dataset.photoFilter;
          root.querySelectorAll('[data-photo-group]').forEach(group => {
            let visible = 0;
            group.querySelectorAll('.photo-item').forEach(item => {
              const show = filter === 'all' || item.dataset.fav === '1';
              item.hidden = !show;
              if (show) visible++;
            });
            group.hidden = visible === 0;
          });
        });
      });
      // Delegated so photos appended by "加载更多照片" are clickable too.
      root.querySelector('#photoGroups')?.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-photo-id]');
        if (!btn) return;
        const photo = await TP.db.get('photos', btn.dataset.photoId);
        if (photo) openPhotoViewer(photo);
      });
    }
  };

  function openPhotoViewer(photo) {
    const handle = TP.ui.modal(`<div class="photo-viewer">
      <div class="photo-viewer-top"><span>${esc(formatDate(photo.createdAt, true))}</span><button class="photo-viewer-close" data-close-modal>${TP.icon('x', 22)}</button></div>
      <div class="photo-viewer-image"><img src="${escAttr(photo.dataUrl)}" alt="${escAttr(photo.title || '照片')}"></div>
      <div class="photo-viewer-info">
        <h3>${esc(photo.title || '未命名照片')}</h3>
        <p>${esc(formatDate(photo.createdAt, true))} · 仅保存在本机</p>
      </div>
      <div class="photo-viewer-actions">
        <button data-photo-action="favorite">${TP.icon(photo.favorite ? 'heart-fill' : 'heart', 20)}<span>${photo.favorite ? '取消收藏' : '收藏'}</span></button>
        <button data-photo-action="wallpaper">${TP.icon('phone', 20)}<span>设为壁纸</span></button>
        <button data-photo-action="download">${TP.icon('download', 20)}<span>保存</span></button>
        <button data-photo-action="delete" class="danger">${TP.icon('trash', 20)}<span>删除</span></button>
      </div>
    </div>`, { className: 'photo-viewer-card', type: 'center', onClose: () => TP.router.refresh() });

    const card = handle.card;
    card.querySelector('[data-photo-action="favorite"]').addEventListener('click', async () => {
      photo.favorite = !photo.favorite;
      await TP.db.put('photos', photo);
      card.querySelector('[data-photo-action="favorite"]').innerHTML = `${TP.icon(photo.favorite ? 'heart-fill' : 'heart', 20)}<span>${photo.favorite ? '取消收藏' : '收藏'}</span>`;
    });
    card.querySelector('[data-photo-action="wallpaper"]').addEventListener('click', async () => {
      await TP.theme.updateSettings({ wallpaper: photo.dataUrl });
      TP.ui.toast('已设为桌面壁纸', { type: 'success' });
    });
    card.querySelector('[data-photo-action="download"]').addEventListener('click', () => {
      const ext = (photo.dataUrl.match(/^data:image\/(\w+)/) || [])[1] || 'jpg';
      TP.files.downloadBlob(TP.files.dataURLToBlob(photo.dataUrl), `${photo.title || 'tart-photo'}.${ext === 'jpeg' ? 'jpg' : ext}`);
    });
    card.querySelector('[data-photo-action="delete"]').addEventListener('click', async () => {
      const ok = await TP.ui.dialog({ title: '删除这张照片？', message: '照片将从本机相册中永久删除。', confirmText: '删除', danger: true });
      if (!ok) return;
      await TP.db.remove('photos', photo.id);
      handle.close();
      TP.ui.toast('照片已删除');
    });
  }

  /* ================= Music ================= */
  const player = {
    audio: null,
    queue: [],
    index: -1,
    repeat: 'all',
    shuffle: false,
    objectUrls: {},
    imported: [],
    initialized: false
  };

  function audioEl() {
    if (!player.audio) player.audio = document.getElementById('audioEngine');
    return player.audio;
  }

  async function refreshQueue() {
    const imported = (await TP.db.all('music')).sort((a, b) => b.createdAt - a.createdAt);
    player.imported = imported;
    player.queue = imported.map(t => ({ ...t, kind: 'imported', cover: TP.art.cover(t.title, 1) }));
    if (player.index < 0 && player.queue.length) player.index = 0;
    if (player.index >= player.queue.length) player.index = Math.max(0, player.queue.length - 1);
    notifyMusicState();
    return player.queue;
  }

  function srcFor(track) {
    if (!track) return '';
    if (track.url) return track.url;
    if (!track.blob) return '';
    if (!player.objectUrls[track.id]) player.objectUrls[track.id] = URL.createObjectURL(track.blob);
    return player.objectUrls[track.id];
  }

  function loadTrack(index, { autoplay = true } = {}) {
    if (!player.queue.length) return;
    player.index = (index + player.queue.length) % player.queue.length;
    const track = player.queue[player.index];
    const audio = audioEl();
    // Revoke the previous blob URL so chatting with music on does not keep
    // allocating new audio buffers every time the track changes.
    Object.keys(player.objectUrls).forEach(id => {
      if (id === track.id) return;
      try { URL.revokeObjectURL(player.objectUrls[id]); } catch (_) {}
      delete player.objectUrls[id];
    });
    audio.src = srcFor(track);
    audio.load();
    if (!document.hidden) updateMusicUI();
    if (autoplay) {
      if (TP.whitenoise?.isPlaying?.()) TP.whitenoise.stop();
      audio.play().catch(err => {
        console.warn('Playback failed', err);
        if (err.name !== 'AbortError') TP.ui.toast('无法播放这个音频文件', { type: 'error' });
      });
    }
  }

  function togglePlay() {
    const audio = audioEl();
    if (!player.queue.length) return;
    if (player.index < 0) { loadTrack(0); return; }
    if (!audio.src) { loadTrack(player.index); return; }
    if (audio.paused) {
      if (TP.whitenoise?.isPlaying?.()) TP.whitenoise.stop();
      audio.play().catch(() => TP.ui.toast('无法播放这个音频文件', { type: 'error' }));
    } else audio.pause();
  }

  function nextTrack(manual = true) {
    if (!player.queue.length) return;
    if (player.shuffle) {
      let next = Math.floor(Math.random() * player.queue.length);
      if (player.queue.length > 1 && next === player.index) next = (next + 1) % player.queue.length;
      loadTrack(next);
    } else {
      loadTrack(player.index + 1);
    }
  }

  function prevTrack() {
    if (!player.queue.length) return;
    const audio = audioEl();
    if (audio.currentTime > 4) { audio.currentTime = 0; return; }
    if (player.shuffle) {
      let prev = Math.floor(Math.random() * player.queue.length);
      if (player.queue.length > 1 && prev === player.index) prev = (prev - 1 + player.queue.length) % player.queue.length;
      loadTrack(prev);
    } else loadTrack(player.index - 1);
  }

  function fmtDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  let lastMusicStateKey = '';
  function notifyMusicState() {
    const audio = audioEl();
    const trackId = player.queue[player.index]?.id || '';
    const key = `${trackId}|${player.index}|${audio && !audio.paused ? 'playing' : 'paused'}|${player.repeat}|${player.shuffle}|${player.queue.length}`;
    // Progress ticks should not rebuild the floating player or hit IndexedDB.
    if (key === lastMusicStateKey) return;
    lastMusicStateKey = key;
    window.dispatchEvent(new CustomEvent('tp:music-state'));
  }

  function updateMusicUI() {
    notifyMusicState();
    const root = document.querySelector('.music-view');
    if (!root) return;
    const track = player.queue[player.index];
    const audio = audioEl();
    const title = root.querySelector('#musicNowTitle');
    if (!title) return;
    if (track) {
      title.textContent = track.title;
      root.querySelector('#musicNowArtist').textContent = track.artist || '未知艺术家';
      const cover = root.querySelector('#musicCover');
      cover.style.backgroundImage = `url("${track.cover || ''}")`;
      cover.classList.add('loaded');
      const playIcon = audio.paused ? TP.icon('play', 25) : TP.icon('pause', 25);
      const asidePlay = root.querySelector('#musicPlayBtn');
      if (asidePlay) asidePlay.innerHTML = playIcon;
      const heroPlay = root.querySelector('#musicPlayHero');
      if (heroPlay) heroPlay.innerHTML = playIcon;
      root.classList.toggle('is-playing', !audio.paused);
    } else {
      title.textContent = '还没有音乐';
      root.querySelector('#musicNowArtist').textContent = '导入一首本地音乐开始';
      const asidePlay = root.querySelector('#musicPlayBtn');
      if (asidePlay) asidePlay.innerHTML = TP.icon('play', 25);
      const heroPlay = root.querySelector('#musicPlayHero');
      if (heroPlay) heroPlay.innerHTML = TP.icon('play', 25);
      root.classList.remove('is-playing');
    }
    const progress = root.querySelector('#musicProgress');
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    if (progress) {
      progress.value = duration ? (audio.currentTime / duration) * 100 : 0;
      progress.style.setProperty('--progress', `${progress.value}%`);
    }
    root.querySelector('#musicCurrentTime').textContent = fmtDuration(audio.currentTime || 0);
    root.querySelector('#musicDuration').textContent = fmtDuration(duration);
    root.querySelectorAll('[data-music-id]').forEach(row => {
      row.classList.toggle('playing', !!track && row.dataset.musicId === track.id);
    });
    root.querySelector('#musicRepeat').classList.toggle('active', player.repeat !== 'off');
    root.querySelector('#musicShuffle').classList.toggle('active', player.shuffle);
    root.querySelectorAll('[data-music-delete]').forEach(btn => {
      btn.hidden = !(player.imported.some(t => t.id === btn.dataset.musicDelete));
    });
  }

  function initAudioEvents() {
    if (player.initialized) return;
    const audio = audioEl();
    if (!audio) return;
    player.initialized = true;
    // Full UI sync (queries the music page DOM) — throttled, and skipped while backgrounded.
    ['play', 'pause', 'loadedmetadata', 'durationchange'].forEach(evt => {
      audio.addEventListener(evt, updateMusicUI);
    });
    let lastSync = 0;
    audio.addEventListener('timeupdate', () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastSync < 900) return;
      lastSync = now;
      updateMusicUI();
    });
    audio.addEventListener('ended', () => { advanceAfterEnd(); });
    audio.addEventListener('error', () => {
      if (!audio.src) return;
      // A decoded/load error while backgrounded should not silently kill the queue.
      if (player.lastErrorAt && Date.now() - player.lastErrorAt < 1500) return;
      player.lastErrorAt = Date.now();
      if (document.hidden) { advanceAfterEnd(); return; }
      TP.ui.toast('音频加载失败，请检查文件是否有效', { type: 'error' });
    });
    // Some mobile browsers throttle `ended` while backgrounded; this watchdog keeps the queue moving.
    let lastTickAt = 0;
    let lastTickTime = 0;
    setInterval(() => {
      if (document.hidden) return;
      const now = Date.now();
      const t = audio.currentTime || 0;
      lastTickAt = now;
      lastTickTime = t;
    }, 1000);
    setInterval(() => {
      if (!document.hidden) return;
      if (!audio.src || audio.paused) return;
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (!duration) return;
      if (duration - (audio.currentTime || 0) > 0.6) return;
      if (player.advancingAt && Date.now() - player.advancingAt < 2500) return;
      advanceAfterEnd();
    }, 2000);
  }

  // Shared by the `ended` event and the background watchdog.
  function advanceAfterEnd() {
    const audio = audioEl();
    const now = Date.now();
    if (player.advancingAt && now - player.advancingAt < 1200) return;
    player.advancingAt = now;
    if (!player.queue.length) return;
    if (player.repeat === 'one') {
      try { audio.currentTime = 0; } catch (_) {}
      audio.play().catch(() => {});
      return;
    }
    if (player.repeat === 'off' && !player.shuffle) {
      if (player.index >= player.queue.length - 1) {
        if (!document.hidden) updateMusicUI();
        return;
      }
      nextTrack();
      return;
    }
    const wasPlaying = !audio.paused || document.hidden;
    nextTrack();
    if (wasPlaying && audio.paused) {
      audio.play().catch(() => {
        // Backgrounded autoplay was blocked: retry once the page is visible again.
        player.pendingResume = true;
      });
    }
  }

  async function parseID3(file) {
    try {
      const buf = await file.slice(0, 256 * 1024).arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return {};
      const version = bytes[3];
      if (version !== 3 && version !== 4) return {};
      const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
      let pos = 10;
      const end = Math.min(bytes.length, 10 + size);
      const out = {};
      while (pos + 10 < end) {
        const frameId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
        if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
        const frameSize = version === 4
          ? ((bytes[pos + 4] & 0x7f) << 21) | ((bytes[pos + 5] & 0x7f) << 14) | ((bytes[pos + 6] & 0x7f) << 7) | (bytes[pos + 7] & 0x7f)
          : (bytes[pos + 4] << 24) | (bytes[pos + 5] << 16) | (bytes[pos + 6] << 8) | bytes[pos + 7];
        if (frameSize <= 0 || pos + 10 + frameSize > bytes.length) break;
        const payload = bytes.slice(pos + 10, pos + 10 + frameSize);
        if (['TIT2', 'TPE1', 'TALB'].includes(frameId) && payload.length > 1) {
          let enc = 'utf-8';
          const encByte = payload[0];
          if (encByte === 0) enc = 'windows-1252';
          if (encByte === 1) enc = 'utf-16';
          if (encByte === 2) enc = 'utf-16be';
          let text = payload.slice(1);
          // remove trailing nulls
          let endIdx = text.length;
          while (endIdx > 0 && text[endIdx - 1] === 0) endIdx--;
          text = text.slice(0, endIdx);
          try {
            const decoded = new TextDecoder(enc).decode(text).replace(/\0/g, '').trim();
            if (frameId === 'TIT2') out.title = decoded;
            if (frameId === 'TPE1') out.artist = decoded;
            if (frameId === 'TALB') out.album = decoded;
          } catch (_) {}
        }
        pos += 10 + frameSize;
      }
      return out;
    } catch (_) { return {}; }
  }

  function trackTitleFromName(name) {
    const base = name.replace(/\.[^.]+$/, '');
    const parts = base.split(/\s+-\s+|\s+—\s+/);
    if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
    return { artist: '未知艺术家', title: base.trim() || '未命名音频' };
  }

  TP.screens.music = {
    status: 'light',
    async render() {
      initAudioEvents();
      await refreshQueue();
      const current = player.queue[player.index];
      const imported = player.imported;
      const [contacts, party] = await Promise.all([TP.db.all('contacts'), TP.db.getMeta('listenParty', null)]);
      const partyContacts = party?.contactIds?.map(id => contacts.find(c => c.id === id)).filter(Boolean) || [];
      const html = `<div class="app-view music-view ${current && !audioEl().paused ? 'is-playing' : ''}">
        ${TP.ui.navbar('Tart音乐', { back: true, right: `<button class="nav-icon-btn" id="importMusic" aria-label="导入音乐">${TP.icon('plus', 22)}</button>` })}
        <div class="screen-scroll music-scroll">
          <section class="music-hero">
            <div class="music-ambient"></div>
            <div class="music-cover" id="musicCover" style="${current ? `background-image:url("${escAttr(current.cover || '')}")` : ''}">
              <div class="music-vinyl"><span></span></div>
              <span class="music-cover-label">TART SOUND</span>
              <div class="music-wave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
            </div>
            <div class="music-now-info">
              <span class="eyebrow">NOW PLAYING</span>
              <h1 id="musicNowTitle">${current ? esc(current.title) : '还没有音乐'}</h1>
              <p id="musicNowArtist">${current ? esc(current.artist || '未知艺术家') : '导入一首本地音乐开始'}</p>
            </div>
            <div class="music-progress-row">
              <span id="musicCurrentTime">0:00</span>
              <input type="range" id="musicProgress" min="0" max="100" step="0.1" value="0" style="--progress:0%">
              <span id="musicDuration">0:00</span>
            </div>
            <div class="music-controls">
              <button class="music-sub-btn ${player.shuffle ? 'active' : ''}" id="musicShuffle" aria-label="随机播放">${TP.icon('shuffle', 19)}</button>
              <button class="music-skip" id="musicPrev" aria-label="上一首">${TP.icon('prev', 26)}</button>
              <button class="music-play-main" id="musicPlayHero" aria-label="播放">${audioEl().paused ? TP.icon('play', 26) : TP.icon('pause', 26)}</button>
              <button class="music-skip" id="musicNext" aria-label="下一首">${TP.icon('next', 26)}</button>
              <button class="music-sub-btn ${player.repeat !== 'off' ? 'active' : ''}" id="musicRepeat" aria-label="循环模式">${TP.icon('repeat', 19)}<span class="repeat-one">${player.repeat === 'one' ? '1' : ''}</span></button>
            </div>
            <div class="listen-together-bar">
              <div class="listen-together-copy">
                <span class="listen-together-icon">${TP.icon('headphones', 18)}</span>
                <div><strong>一起听</strong><small>${partyContacts.length ? `${partyContacts.map(c => esc(c.name)).join('、')} 正在与你一起听` : '邀请一个或多个角色加入'}</small></div>
              </div>
              <div class="listen-together-people">
                ${partyContacts.slice(0, 4).map(c => TP.ui.avatar(c, 26, 'listen-mini-avatar')).join('')}
                ${partyContacts.length > 4 ? `<span class="listen-more">+${partyContacts.length - 4}</span>` : ''}
                <button class="listen-invite-btn" id="listenInviteBtn">${partyContacts.length ? '邀请' : '邀请角色'}</button>
              </div>
            </div>
            ${partyContacts.length ? `<button class="listen-leave-btn" id="listenLeaveBtn">结束一起听</button>` : ''}
          </section>

          <section class="music-section">
            <div class="section-head"><h2>播放列表</h2><span>${player.queue.length} 首</span></div>
            ${player.queue.length ? `<div class="music-list">
              ${player.queue.map((track, i) => `<div class="music-row ${current && current.id === track.id ? 'playing' : ''}" data-music-id="${escAttr(track.id)}" data-index="${i}">
                <button class="music-row-main" data-play-index="${i}">
                  <span class="music-row-index">${current && current.id === track.id ? '<span class="mini-eq"><i></i><i></i><i></i></span>' : String(i + 1).padStart(2, '0')}</span>
                  <span class="music-row-cover" style="background-image:url('${escAttr(track.cover)}')"></span>
                  <span class="music-row-copy"><strong>${esc(track.title)}</strong><small>${esc(track.artist || '未知艺术家')}</small></span>
                </button>
                <button class="music-row-more" data-music-delete="${escAttr(track.id)}" aria-label="删除">${TP.icon('trash', 16)}</button>
              </div>`).join('')}
            </div>` : `<div class="music-empty">${TP.icon('music-note', 30)}<h3>还没有音乐</h3><p>从本地导入 MP3、WAV 或 M4A 文件。</p><button class="btn btn-primary btn-sm" id="importMusicEmpty">导入音乐</button></div>`}
          </section>
          <div class="music-import-hint">
            ${TP.icon('file', 16)} 支持本地 MP3 / WAV / M4A / OGG 或网络音频 URL
          </div>
          <div class="settings-bottom-space"></div>
        </div>
        <input type="file" id="musicFileInput" accept="audio/*,.mp3,.wav,.m4a,.ogg" multiple style="position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none">
      </div>`;
      return { html };
    },
    async mount(root) {
      const audio = audioEl();
      await refreshQueue();
      const importInput = root.querySelector('#musicFileInput');
      async function importMusicFiles(files) {
        const list = Array.from(files || []);
        if (!list.length) return;
        let count = 0;
        let failed = 0;
        for (const file of list) {
          try {
            if (!file) continue;
            const name = file.name || '未命名音频';
            if (!String(file.type || '').startsWith('audio/') && !/\.(mp3|wav|m4a|ogg)$/i.test(name)) continue;
            const tags = await parseID3(file);
            const fallback = trackTitleFromName(name);
            // Store a Blob slice rather than the File object. Android Edge can
            // return File handles that fail structured cloning into IndexedDB.
            const blob = file.slice(0, file.size, file.type || 'audio/mpeg');
            await TP.db.put('music', {
              id: uid('music'),
              title: tags.title || fallback.title,
              artist: tags.artist || fallback.artist,
              album: tags.album || '',
              fileName: name,
              size: file.size,
              type: file.type || 'audio/mpeg',
              blob,
              createdAt: Date.now()
            });
            count++;
          } catch (err) {
            failed++;
            console.warn('Music import failed:', file?.name, err);
          }
        }
        if (count) {
          TP.ui.toast(`${count} 首音乐已加入播放列表${failed ? `，${failed} 首失败` : ''}`, { type: 'success' });
          await refreshQueue();
          TP.router.refresh();
        } else if (failed) {
          TP.ui.toast('音乐导入失败，可能是文件格式或存储空间不足', { type: 'error' });
        }
      }
      // Use the real file input in the music page. Dynamically-created inputs
      // are unreliable for multi-select audio pickers on Android Edge.
      importInput?.addEventListener('change', async () => {
        const files = Array.from(importInput.files || []);
        importInput.value = '';
        await importMusicFiles(files);
      });
      const importMusic = () => {
        if (!importInput) return;
        importInput.value = '';
        importInput.click();
      };
      const openMusicUrlImport = () => {
        const handle = TP.ui.sheet({
          title: '通过 URL 导入音乐',
          subtitle: '填写可直接播放的 MP3 / M4A / WAV / OGG 网络地址。',
          body: `<div class="form-stack">
            <label class="field"><span>音频 URL</span><input id="musicUrlInput" type="url" inputmode="url" placeholder="https://example.com/song.mp3" autocomplete="off"></label>
            <label class="field"><span>歌曲名（可选）</span><input id="musicUrlTitle" maxlength="60" placeholder="不填则使用链接文件名"></label>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveMusicUrl">导入</button>`
        });
        handle.card.querySelector('#saveMusicUrl').addEventListener('click', async () => {
          const raw = handle.card.querySelector('#musicUrlInput').value.trim();
          if (!raw) { TP.ui.toast('请填写音乐 URL', { type: 'error' }); return; }
          let parsed;
          try { parsed = new URL(raw, location.href); } catch (_) { TP.ui.toast('URL 格式不正确', { type: 'error' }); return; }
          if (!['http:', 'https:'].includes(parsed.protocol)) { TP.ui.toast('只支持 http 或 https 链接', { type: 'error' }); return; }
          let fallback = '网络音乐';
          try {
            const file = parsed.pathname.split('/').filter(Boolean).pop() || '';
            fallback = decodeURIComponent(file).replace(/\.[^.]+$/, '') || fallback;
          } catch (_) {}
          const title = handle.card.querySelector('#musicUrlTitle').value.trim() || fallback;
          await TP.db.put('music', {
            id: uid('music'),
            title,
            artist: '网络音乐',
            album: '',
            fileName: parsed.href,
            size: 0,
            type: 'audio/url',
            url: parsed.href,
            isUrl: true,
            createdAt: Date.now()
          });
          handle.close();
          TP.ui.toast('URL 音乐已加入播放列表', { type: 'success' });
          await refreshQueue();
          TP.router.refresh();
        });
      };
      root.querySelector('#importMusic').addEventListener('click', () => {
        TP.ui.actionSheet({
          title: '导入音乐',
          options: [
            { label: '从本地文件导入', icon: 'file', value: 'local' },
            { label: '通过 URL 链接导入', icon: 'globe', value: 'url' }
          ]
        }).then(value => {
          if (value === 'local') importMusic();
          if (value === 'url') openMusicUrlImport();
        });
      });
      root.querySelector('#importMusicEmpty')?.addEventListener('click', importMusic);
      root.querySelector('#listenInviteBtn')?.addEventListener('click', async () => {
        const contacts = await TP.db.all('contacts');
        if (!contacts.length) { TP.ui.toast('还没有角色，先在联系人里添加一位', { type: 'error' }); return; }
        await openListenInvite(contacts);
      });
      root.querySelector('#listenLeaveBtn')?.addEventListener('click', async () => {
        await TP.db.remove('meta', 'listenParty');
        TP.ui.toast('一起听已结束', { type: 'success' });
        TP.router.refresh();
      });

      root.querySelector('#musicPlayHero').addEventListener('click', togglePlay);
      root.querySelector('#musicPrev').addEventListener('click', prevTrack);
      root.querySelector('#musicNext').addEventListener('click', () => nextTrack());
      root.querySelector('#musicShuffle').addEventListener('click', () => {
        player.shuffle = !player.shuffle;
        updateMusicUI();
        TP.ui.toast(player.shuffle ? '随机播放已开启' : '随机播放已关闭', { duration: 1300 });
      });
      root.querySelector('#musicRepeat').addEventListener('click', () => {
        player.repeat = player.repeat === 'all' ? 'one' : player.repeat === 'one' ? 'off' : 'all';
        updateMusicUI();
        TP.ui.toast(player.repeat === 'all' ? '列表循环' : player.repeat === 'one' ? '单曲循环' : '不循环', { duration: 1300 });
      });
      root.querySelectorAll('[data-play-index]').forEach(btn => {
        btn.addEventListener('click', () => {
          const index = Number(btn.dataset.playIndex);
          if (index === player.index && audio.src) togglePlay();
          else loadTrack(index);
        });
      });
      root.querySelectorAll('[data-music-delete]').forEach(btn => {
        if (btn.hidden) return;
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const id = btn.dataset.musicDelete;
          const track = player.imported.find(t => t.id === id);
          if (!track) return;
          const ok = await TP.ui.dialog({ title: '从音乐库删除？', message: `「${track.title}」将从本机删除。`, confirmText: '删除', danger: true });
          if (!ok) return;
          if (player.queue[player.index]?.id === id) {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
          }
          if (player.objectUrls[id]) { URL.revokeObjectURL(player.objectUrls[id]); delete player.objectUrls[id]; }
          await TP.db.remove('music', id);
          await refreshQueue();
          TP.router.refresh();
        });
      });
      const progress = root.querySelector('#musicProgress');
      progress.addEventListener('input', () => {
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        if (duration) audio.currentTime = (Number(progress.value) / 100) * duration;
        progress.style.setProperty('--progress', `${progress.value}%`);
      });
      updateMusicUI();
      if (!audio.paused) root.querySelector('.music-view').classList.add('is-playing');
    }
  };

  async function openListenInvite(contacts) {
    const existing = await TP.db.getMeta('listenParty', null);
    const currentIds = new Set(existing?.contactIds || []);
    const handle = TP.ui.sheet({
      title: '邀请一起听',
      subtitle: '角色同意一起听的概率固定为 50%，可以同时邀请多位。',
      body: `<div class="listen-invite-list">${contacts.length ? contacts.map(c => `<label class="listen-invite-row"><span>${TP.ui.avatar(c, 38)}<strong>${esc(c.name)}</strong></span><input type="checkbox" value="${escAttr(c.id)}" ${currentIds.has(c.id) ? 'checked disabled' : ''}></label>`).join('') : '<p class="comment-empty">还没有角色，先去联系人里添加一位。</p>'}</div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="sendListenInvite">发出邀请</button>`
    });
    handle.card.querySelector('#sendListenInvite').addEventListener('click', async () => {
      const ids = Array.from(handle.card.querySelectorAll('.listen-invite-row input:checked:not(:disabled)')).map(input => input.value);
      if (!ids.length) { TP.ui.toast('请选择至少一位角色', { type: 'error' }); return; }
      const accepted = [];
      const acceptedIds = [];
      const declined = [];
      for (const id of ids) {
        const contact = contacts.find(c => c.id === id);
        if (!contact) continue;
        if (Math.random() < 0.5) { accepted.push(contact.name); acceptedIds.push(id); }
        else declined.push(contact.name);
      }
      if (accepted.length) {
        const party = {
          contactIds: Array.from(new Set([...(existing?.contactIds || []), ...acceptedIds])),
          trackId: player.queue[player.index]?.id || null,
          startedAt: existing?.startedAt || Date.now(),
          updatedAt: Date.now()
        };
        await TP.db.setMeta('listenParty', party);
        handle.close();
        TP.ui.toast(`${accepted.join('、')} 接受了邀请${declined.length ? `；${declined.join('、')} 婉拒了` : ''}`, { type: 'success', duration: 3200 });
        TP.router.refresh();
      } else {
        handle.close();
        TP.ui.toast(`${declined.join('、')} 这次没有接受邀请`, { duration: 2600 });
      }
    });
  }

  function resumeIfPending() {
    const audio = audioEl();
    if (!player.pendingResume) return;
    if (!audio || !audio.src) return;
    player.pendingResume = false;
    audio.play().catch(() => {});
  }

  TP.music = { player, refreshQueue, updateMusicUI, initAudioEvents, toggle: togglePlay, next: nextTrack, prev: prevTrack, resumeIfPending };
})();
