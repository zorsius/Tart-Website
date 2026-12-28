(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;
  const { navbar } = TP.ui;

  const tint = {
    rose: ['#f4a3b6', '#da6f8d'],
    blue: ['#82b6f4', '#4f7fd3'],
    green: ['#89d0a4', '#449c6a'],
    amber: ['#edbd7e', '#c98a45'],
    violet: ['#bba7ef', '#8066c8'],
    gray: ['#b9bdc6', '#747985'],
    teal: ['#81d2cc', '#3c9795'],
    ink: ['#7d8795', '#3b4655']
  };

  function iconTile(name, color = 'gray', size = 30) {
    const [a, b] = tint[color] || tint.gray;
    return `<span class="setting-icon" style="--tint-a:${a};--tint-b:${b};width:${size}px;height:${size}px">${TP.icon(name, Math.round(size * 0.56))}</span>`;
  }

  function validFontBytes(input) {
    const data = input instanceof Uint8Array ? input : new Uint8Array(input || []);
    if (data.byteLength < 4) return false;
    const tag = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, false);
    return tag === 0x00010000 || tag === 0x74727565 || tag === 0x4f54544f || tag === 0x74746366;
  }

  async function inflateZipEntry(bytes) {
    if (!window.DecompressionStream) throw new Error('当前浏览器不支持解压此 zip，请直接选择 .ttf 文件');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZipFontEntries(buffer) {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let eocd = -1;
    const min = Math.max(0, buffer.byteLength - 65557);
    for (let i = buffer.byteLength - 22; i >= min; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('这个 zip 无法识别');
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder('utf-8');
    const entries = [];
    for (let i = 0; i < count && p + 46 <= buffer.byteLength; i++) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      const flags = view.getUint16(p + 8, true);
      const method = view.getUint16(p + 10, true);
      const compSize = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const name = decoder.decode(bytes.slice(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      if (flags & 1 || !/\.(ttf|otf)$/i.test(name) || /(^|\/)__MACOSX\//.test(name)) continue;
      if (view.getUint32(localOffset, true) !== 0x04034b50) continue;
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = bytes.slice(start, start + compSize);
      let data;
      if (method === 0) data = compressed;
      else if (method === 8) data = await inflateZipEntry(compressed);
      else continue;
      if (validFontBytes(data)) entries.push({ data, fileName: name.split('/').pop(), path: name });
    }
    if (!entries.length) throw new Error('zip 里没有找到可用的 .ttf / .otf 字体文件');
    return entries;
  }

  function pickFontFamilyName(entries) {
    const names = entries.map(entry => entry.fileName.replace(/\.(ttf|otf|woff2?)$/i, ''));
    const stripped = names.map(name => name.replace(/-\d+(\.\d+)?(-[\w-]+)?$/i, '').replace(/-normal$/i, ''));
    const counts = new Map();
    stripped.forEach(name => counts.set(name, (counts.get(name) || 0) + 1));
    const best = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    return (best ? best[0] : names[0] || '本地字体').trim();
  }

  async function readFontFiles(files) {
    const list = Array.from(files || []).filter(Boolean);
    if (!list.length) return null;
    const entries = [];
    for (const file of list) {
      if (!/\.(ttf|otf|zip)$/i.test(file.name || '')) throw new Error('请选择 .ttf、.otf 或 .zip 字体文件');
      if (file.size > 40 * 1024 * 1024) throw new Error('单个字体文件不能超过 40 MB');
      const buffer = await file.arrayBuffer();
      if (/\.zip$/i.test(file.name)) {
        const zipEntries = await readZipFontEntries(buffer);
        zipEntries.forEach(entry => entries.push({ ...entry, source: file.name }));
      } else {
        const data = new Uint8Array(buffer);
        if (!validFontBytes(data)) throw new Error(`${file.name} 不是有效的 TTF / OTF 字体文件`);
        entries.push({ data, fileName: file.name, path: file.name, source: file.name });
      }
    }
    const totalBytes = entries.reduce((sum, entry) => sum + entry.data.byteLength, 0);
    if (totalBytes > 60 * 1024 * 1024) throw new Error('字体体积过大（超过 60 MB），请改用 CSS 链接方式');
    const faces = [];
    for (const entry of entries) {
      const ext = /\.otf$/i.test(entry.fileName) ? 'otf' : 'ttf';
      const mime = ext === 'otf' ? 'font/otf' : 'font/ttf';
      const dataUrl = await TP.files.blobToDataURL(new Blob([entry.data], { type: mime }));
      faces.push({
        fileName: entry.fileName,
        format: ext === 'otf' ? 'opentype' : 'truetype',
        size: entry.data.byteLength,
        dataUrl
      });
    }
    faces.sort((a, b) => a.fileName.localeCompare(b.fileName, 'en', { numeric: true }));
    return {
      name: pickFontFamilyName(entries),
      faces,
      size: totalBytes,
      fileCount: faces.length
    };
  }

  // 清空数据但保留公用系统 emoji 字卡；分组、角色与其余字卡全部清除。
  async function clearAllDataKeepSystemEmoji({ resetSettings = false } = {}) {
    const stores = ['contacts', 'messages', 'photos', 'music', 'whitenoise', 'moments', 'letters', 'weibo', 'worldbook', 'stickers', 'divinations', 'locks', 'netizens', 'groups'];
    for (const store of stores) await TP.db.clear(store);
    const cards = await TP.db.all('cards');
    for (const card of cards) {
      const keep = card.system === true && card.scope !== 'character';
      if (!keep) {
        await TP.db.remove('cards', card.id);
        continue;
      }
      if (card.groupId) {
        card.groupId = null;
        await TP.db.put('cards', card);
      }
    }
    await TP.db.clear('cardGroups');
    await TP.db.remove('meta', 'momentsCover');
    await TP.db.remove('meta', 'listenParty');
    if (resetSettings) await TP.db.remove('meta', 'settings');
    await TP.db.setMeta('seeded_v2', true);
    await TP.db.setMeta('systemEmojiV4', false);
    if (TP.cardlib) await TP.cardlib.ensureSystemEmoji();
    await TP.db.setMeta('characterEmojiV2', true);
  }

  async function cleanupChatHistory() {
    const messageCount = await TP.db.count('messages');
    if (!messageCount) { TP.ui.toast('没有聊天记录可以清理', { type: 'default' }); return; }
    const ok = await TP.ui.dialog({ title: '清空所有角色聊天记录？', message: `将删除 ${messageCount} 条聊天与群聊消息。角色、字卡、朋友圈、论坛、信件不会被删除。`, confirmText: '清空聊天记录', danger: true });
    if (!ok) return;
    await TP.db.clear('messages');
    TP.ui.toast('聊天记录已清空', { type: 'success' });
    TP.router.refresh();
  }

  async function cleanupInvalidCards() {
    const cards = await TP.db.all('cards');
    const invalid = cards.filter(card => {
      if (card.kind !== 'sticker' && card.kind !== 'avatar') return false;
      const src = card.dataUrl;
      return !src || typeof src !== 'string' || !src.startsWith('data:image');
    });
    if (!invalid.length) { TP.ui.toast('没有发现无效的图片字卡', { type: 'success' }); return; }
    const ok = await TP.ui.dialog({ title: '清理无效字卡？', message: `发现 ${invalid.length} 张图片已丢失的表情包 / 头像 / 贴纸卡。清理后角色不会再抽到这些灰卡。`, confirmText: '清理', danger: true });
    if (!ok) return;
    for (const card of invalid) await TP.db.remove('cards', card.id);
    TP.ui.toast(`已清理 ${invalid.length} 张无效图片字卡`, { type: 'success' });
    TP.router.refresh();
  }

  async function cleanupOrphanImages() {
    const [stickers, cards, messageRefs, contacts] = await Promise.all([
      TP.db.all('stickers'), TP.db.all('cards'), TP.db.messageImageRefs(), TP.db.all('contacts')
    ]);
    const refs = new Set();
    const add = value => { if (typeof value === 'string' && value) refs.add(value); };
    for (const card of cards) add(card.dataUrl);
    for (const value of messageRefs) add(value);
    for (const contact of contacts) { add(contact.avatar); add(contact.chatBg); }
    add(TP.settings.wallpaper); add(TP.settings.lockWallpaper);
    const orphans = stickers.filter(item => item.dataUrl && !refs.has(item.dataUrl));
    if (!orphans.length) { TP.ui.toast('没有发现孤立图片', { type: 'success' }); return; }
    const bytes = orphans.reduce((sum, item) => sum + (item.dataUrl?.length || 0), 0);
    const ok = await TP.ui.dialog({ title: '清理孤立图片？', message: `发现 ${orphans.length} 个已没有卡片、消息或设置引用的图片数据，约 ${TP.util.bytes(bytes)}。清理后无法恢复。`, confirmText: '清理', danger: true });
    if (!ok) return;
    for (const item of orphans) await TP.db.remove('stickers', item.id);
    TP.ui.toast(`已清理 ${orphans.length} 个孤立图片，释放约 ${TP.util.bytes(bytes)}`, { type: 'success' });
    TP.router.refresh();
  }

  async function cleanupTranslations() {
    const ok = await TP.ui.dialog({ title: '清理 AI 翻译缓存？', message: '将清除所有消息的翻译结果，原文和聊天记录不会删除。', confirmText: '清理缓存', danger: true });
    if (!ok) return;
    try {
      const count = await TP.db.clearTranslations();
      TP.ui.toast(count ? `已清理 ${count} 条翻译缓存` : '没有 AI 翻译缓存', { type: count ? 'success' : 'default' });
      TP.router.refresh();
    } catch (err) {
      console.warn('Clear translation cache failed:', err);
      TP.ui.toast('翻译缓存清理失败，请重试', { type: 'error' });
    }
  }

  async function resetChatBeautify() {
    const ok = await TP.ui.dialog({ title: '重置所有美化？', message: '所有角色的聊天气泡 CSS 和聊天背景会恢复初始状态。角色、聊天记录、字卡、朋友圈和论坛内容不会删除。', confirmText: '重置美化', danger: true });
    if (!ok) return;
    const contacts = await TP.db.all('contacts');
    for (const contact of contacts) {
      let changed = false;
      if (contact.chatBg) { delete contact.chatBg; changed = true; }
      if (contact.bubbleCss) { delete contact.bubbleCss; changed = true; }
      if (changed) await TP.db.put('contacts', contact);
    }
    await TP.theme.updateSettings({ fontCss: '' });
    TP.ui.toast('所有聊天美化已恢复初始状态', { type: 'success' });
    TP.router.refresh();
  }

  function row({ label, sub = '', icon, color = 'gray', value = '', right = '', attrs = '', chevron = true, danger = false }) {
    return `<button class="setting-row ${danger ? 'is-danger' : ''}" ${attrs}>
      ${icon ? iconTile(icon, color) : ''}
      <span class="setting-main"><span class="setting-label">${esc(label)}</span>${sub ? `<span class="setting-sub">${esc(sub)}</span>` : ''}</span>
      <span class="setting-tail">${value ? `<span class="setting-value">${esc(value)}</span>` : ''}${right}${chevron ? TP.icon('chevron-right', 17) : ''}</span>
    </button>`;
  }

  function toggleRow({ label, sub = '', icon, color = 'gray', id, checked = false }) {
    return `<label class="setting-row toggle-row">
      ${icon ? iconTile(icon, color) : ''}
      <span class="setting-main"><span class="setting-label">${esc(label)}</span>${sub ? `<span class="setting-sub">${esc(sub)}</span>` : ''}</span>
      <span class="toggle"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span class="toggle-track"></span></span>
    </label>`;
  }

  function group(title, rows, note = '') {
    return `<section class="setting-group">
      ${title ? `<h2 class="group-title">${esc(title)}</h2>` : ''}
      <div class="list-group">${rows.join('')}</div>
      ${note ? `<p class="group-note">${esc(note)}</p>` : ''}
    </section>`;
  }

  const themeNames = { system: '跟随系统', light: '日间', dark: '夜间' };

  /* ---------------- Settings home ---------------- */
  TP.screens.settings = {
    async render() {
      const [contacts, messages, worldbookCount] = await Promise.all([
        TP.db.count('contacts'),
        TP.db.count('messages'),
        TP.db.count('worldbook')
      ]);
      const s = TP.settings;
      const aiValue = [s.api.enabled && s.api.apiKey ? 'AI 已启用' : s.api.enabled ? '缺少 API 密钥' : 'AI 未启用', s.translateEnabled ? '翻译开' : '翻译关'].join(' · ');
      const html = `<div class="app-view settings-view">
        ${navbar('设置', { back: true })}
        <div class="screen-scroll" id="settingsScroll">
          <button class="profile-card tart-glass" data-edit-profile>
            <span class="profile-glow"></span>
            ${TP.ui.avatar(s.user, 68, 'profile-avatar')}
            <span class="profile-copy">
              <span class="profile-kicker">MY LITTLE WORLD</span>
              <strong>${esc(s.user.name || '未命名用户')}</strong>
              <small>${esc(s.user.bio || '点击这里，写下属于你的资料。')}</small>
            </span>
            <span class="profile-edit">${TP.icon('edit', 16)}</span>
          </button>

          ${group('个性化', [
            row({ label: '美化设置', sub: '显示模式、背景与自定义样式', icon: 'palette', color: 'violet', value: themeNames[s.theme] || '跟随系统', attrs: 'data-nav="appearance"' }),
            row({ label: 'AI 设置', sub: `API、世界书与 AI 翻译 · ${worldbookCount} 条世界设定`, icon: 'sparkles', color: 'blue', value: aiValue, attrs: 'data-nav="ai"' }),
            row({ label: '功能概览', sub: '当前 Tart 网站全部功能一览', icon: 'compass', color: 'amber', attrs: 'data-nav="features"' }),
            row({ label: '使用指南', sub: '第一次来到这里，可以先看看', icon: 'help', color: 'teal', attrs: 'data-nav="guide"' })
          ])}

          ${group('数据', [
            row({ label: '查看存储', sub: `${contacts} 位角色 · ${messages} 条消息`, icon: 'database', color: 'green', attrs: 'data-nav="storage"' }),
            row({ label: '导入 / 导出备份', sub: '把整个网站的数据打包带走，或从备份恢复', icon: 'download', color: 'rose', attrs: 'data-nav="backup"' })
          ])}

          ${group('锁屏与隐私', [
            row({ label: '锁屏', sub: s.lock?.enabled ? '进入网站时需要输入自定义密码' : '开启后，下次进入网站需要输入密码', icon: 'lock', color: 'blue', value: s.lock?.enabled ? '已开启' : '未开启', attrs: 'data-nav="lock"' }),
            row({ label: '通知', sub: '后台消息、系统通知与后台保活', icon: 'bell', color: 'amber', value: s.notify?.background ? '已开启' : '未开启', attrs: 'data-nav="notify"' }),
            row({ label: '隐私与安全', sub: '聊天数据本地保存，AI 只用于翻译与论坛网友', icon: 'shield', color: 'teal', attrs: 'data-action="privacy"' })
          ])}

          ${group('关于', [
            row({ label: 'Tart网站公告', icon: 'megaphone', color: 'amber', attrs: 'data-nav="announcement"', chevron: true }),
            row({ label: '诊断日志', sub: '查看闪退前最后的页面和错误记录', icon: 'help', color: 'blue', attrs: 'data-action="diagnostics"' }),
            row({ label: '关于 Tart', value: 'v2.0.0', icon: 'sparkles', color: 'rose', attrs: 'data-action="about"' })
          ])}
          <p class="settings-footnote">TART · A QUIET WORLD FOR YOUR CARDS<br>所有数据保存在浏览器本地 IndexedDB 中</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;

      return { html };
    },
    async mount(root) {
      root.querySelector('[data-edit-profile]').addEventListener('click', openProfileEditor);
      root.querySelectorAll('[data-nav]').forEach(btn => {
        btn.addEventListener('click', () => TP.router.go({ name: btn.dataset.nav, params: {} }));
      });
      root.querySelector('[data-action="privacy"]').addEventListener('click', () => {
        TP.ui.sheet({
          title: '隐私与安全',
          body: `<div class="prose-card">
            <p><strong>你的数据，只属于你。</strong></p>
            <p>Tart 不需要注册账号，也不会把聊天、信件、照片或音乐上传到任何服务器。所有内容都保存在当前浏览器的 IndexedDB 本地数据库中。</p>
            <p>第三方 AI 接口只在你主动使用「AI 翻译」、生成「Tart论坛网友发言」或引用世界书背景时被调用。普通角色聊天、群聊、信件回信与主动消息完全在本地从字卡抽取。API 密钥只保存在本机。</p>
            <p>清理浏览器网站数据会删除全部内容，建议定期在「导入 / 导出备份」中导出 JSON 备份。</p>
          </div>`,
          footer: `<button class="btn btn-primary btn-block" data-close-modal>知道了</button>`
        });
      });
      root.querySelector('[data-action="diagnostics"]')?.addEventListener('click', () => {
        if (TP.diag?.panel) TP.diag.panel();
        else TP.ui.toast('诊断日志尚未加载', { type: 'error' });
      });
      root.querySelector('[data-action="about"]').addEventListener('click', () => {
        TP.ui.sheet({
          title: 'Tart',
          subtitle: '一个只属于你的私人字卡世界',
          body: `<div class="about-card">
            <div class="about-mark">t</div>
            <p>写字卡、认识角色、聊天、逛论坛。把喜欢的东西，留在自己的小世界里。</p>
            <div class="about-meta"><span>版本</span><span>2.0.0</span></div>
            <div class="about-meta"><span>存储</span><span>本地 IndexedDB</span></div>
            <div class="about-meta"><span>界面</span><span>iOS 主屏 / 微信 / 微博灵感</span></div>
            <div class="about-meta"><span>AI 用途</span><span>翻译 · 论坛网友 · 世界书</span></div>
          </div>`,
          footer: `<button class="btn btn-primary btn-block" data-close-modal>好</button>`
        });
      });
    }
  };

  function openProfileEditor() {
    let avatar = TP.settings.user.avatar;
    const body = `<div class="form-stack">
      <div class="avatar-editor">
        <button class="avatar-edit-wrap" id="profileAvatarBtn">${TP.ui.avatar(TP.settings.user, 84)}<span>更换</span></button>
        <div><strong>${esc(TP.settings.user.name || '还未填写昵称')}</strong><p class="muted">头像会显示在朋友圈、聊天和论坛中。</p></div>
      </div>
      <label class="field"><span>昵称</span><input id="profileName" maxlength="20" value="${escAttr(TP.settings.user.name || '')}" placeholder="你的名字"></label>
      <label class="field"><span>签名</span><textarea id="profileBio" rows="3" maxlength="100" placeholder="写一句只属于你的话">${esc(TP.settings.user.bio || '')}</textarea></label>
    </div>`;
    const handle = TP.ui.sheet({
      title: '编辑我的资料',
      body,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveProfile">保存</button>`
    });
    handle.card.querySelector('#profileAvatarBtn').addEventListener('click', async () => {
      const action = await TP.ui.actionSheet({
        title: '更换头像',
        options: [
          { label: '从相册选择', icon: 'photos', value: 'album' },
          { label: '使用本地图片', icon: 'file', value: 'file' }
        ]
      });
      let dataUrl = null;
      if (action === 'album') dataUrl = await TP.ui.pickAlbumPhoto();
      if (action === 'file') {
        const files = await TP.files.pickFiles({ accept: 'image/*' });
        if (files[0]) {
          try { dataUrl = await TP.files.compressImage(files[0], { max: 480, quality: 0.86 }); }
          catch (err) { TP.ui.toast(err.message || '图片处理失败', { type: 'error' }); }
        }
      }
      if (dataUrl) {
        avatar = dataUrl;
        handle.card.querySelector('.avatar-edit-wrap').innerHTML = TP.ui.avatar({ ...TP.settings.user, avatar }, 84) + '<span>更换</span>';
      }
    });
    handle.card.querySelector('#saveProfile').addEventListener('click', async () => {
      const name = handle.card.querySelector('#profileName').value.trim();
      const bio = handle.card.querySelector('#profileBio').value.trim();
      await TP.theme.updateSettings({ user: { name, bio, avatar } });
      handle.close();
      TP.ui.toast('资料已更新', { type: 'success' });
      TP.router.refresh();
    });
  }

  TP.openProfileEditor = openProfileEditor;

  /* ---------------- Appearance ---------------- */
  TP.screens.appearance = {
    async render() {
      const s = TP.settings;
      const themes = [
        { k: 'system', name: '跟随系统', desc: '随设备自动切换' },
        { k: 'light', name: '日间模式', desc: '明亮柔和的浅色' },
        { k: 'dark', name: '夜间模式', desc: '低亮度深色界面' }
      ];
      const textColors = [
        { k: '#1b1b22', name: '墨黑' },
        { k: '#4f4f59', name: '雾灰' },
        { k: '#ffffff', name: '白色' },
        { k: '#7a3e4a', name: '酒红' },
        { k: '#3f6b58', name: '松绿' },
        { k: '#4d6f88', name: '雾蓝' },
        { k: '#6b5a8e', name: '暮紫' }
      ];
      const currentTextColor = s.systemTextColor || 'auto';
      const isPresetText = currentTextColor === 'auto' || textColors.some(c => c.k === currentTextColor);
      const html = `<div class="app-view appearance-view">
        ${navbar('美化设置', { back: true })}
        <div class="screen-scroll">
          <section class="appearance-hero">
            <span class="eyebrow">MAKE IT YOURS</span>
            <h2>只留下你喜欢的质感</h2>
            <p>显示模式点击后立即切换；背景与文字颜色在点击底部按钮后应用。图标和底部软件栏统一为半透明白底黑色设计。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">显示模式</h2>
            <div class="theme-mode-grid" data-choice-group="theme">
              ${themes.map(t => `<button class="theme-mode-card ${s.theme === t.k ? 'selected' : ''}" data-theme-choice="${t.k}">
                <span class="theme-mode-swatch theme-${t.k}"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>${t.name}</strong><small>${t.desc}</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>`).join('')}
            </div>
            <p class="group-note">跟随系统会随手机或电脑的浅色 / 深色外观自动切换。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">APP 选择器方向</h2>
            <div class="theme-mode-grid">
              ${['left', 'right'].map(side => `<button class="theme-mode-card ${(s.appWheelSide || 'left') === side ? 'selected' : ''}" data-wheel-side="${side}">
                <span class="app-wheel-side-preview ${side}"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>${side === 'left' ? '左侧' : '右侧'}</strong><small>以屏幕最${side === 'left' ? '左' : '右'}侧为中心旋转</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>`).join('')}
            </div>
            <p class="group-note">决定主屏 APP 选择器转盘的旋转圆心位置。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">聊天窗口美化</h2>
            <div class="theme-mode-grid chat-skin-grid">
              <button class="theme-mode-card ${(s.chatSkin || 'default') === 'default' ? 'selected' : ''}" data-chat-skin="default">
                <span class="chat-skin-preview default-skin"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>初始页面美化</strong><small>当前清爽的聊天气泡与输入栏</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>
              <button class="theme-mode-card ${s.chatSkin === 'ios6' ? 'selected' : ''}" data-chat-skin="ios6">
                <span class="chat-skin-preview ios6-skin"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>仿 iOS6</strong><small>蓝色玻璃顶栏、胶囊输入栏和经典气泡</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>
              <button class="theme-mode-card ${s.chatSkin === 'pink' ? 'selected' : ''}" data-chat-skin="pink">
                <span class="chat-skin-preview pink-skin"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>仿 iOS6 · 粉色</strong><small>浅粉顶栏和输入栏，粉色己方气泡</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>
              <button class="theme-mode-card ${s.chatSkin === 'sms' ? 'selected' : ''}" data-chat-skin="sms">
                <span class="chat-skin-preview sms-skin"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>仿 iOS 短信</strong><small>透明顶栏、黑色背景和磨砂玻璃气泡</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>
              <button class="theme-mode-card ${s.chatSkin === 'liquid' ? 'selected' : ''}" data-chat-skin="liquid">
                <span class="chat-skin-preview liquid-skin"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>Tart Online</strong><small>白色液态玻璃顶栏、漫画气泡与方形拍立得头像</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>
            </div>
            <p class="group-note">同时作用于角色聊天和群聊；角色填写过自定义气泡 CSS 时仍优先显示自定义气泡。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">全局字体大小</h2>
            <div class="behavior-range">
              <div class="behavior-range-top"><span><strong>调整网站全部文字</strong><small>80% – 130%</small></span><output id="fontScaleOut">${s.fontScale || 100}%</output></div>
              <input type="range" id="fontScaleInput" min="80" max="130" step="5" value="${s.fontScale || 100}" style="--progress:${(((s.fontScale || 100) - 80) / 50) * 100}%">
            </div>
            <p class="group-note">保存后全站文字与界面会按比例缩放。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">系统文字颜色</h2>
            <div class="system-text-palette" data-choice-group="text">
              <button class="text-color-option ${currentTextColor === 'auto' ? 'selected' : ''}" data-text-color="auto">
                <span class="text-color-dot text-color-auto"></span><small>自动</small>
              </button>
              ${textColors.map(c => `<button class="text-color-option ${currentTextColor === c.k ? 'selected' : ''}" data-text-color="${c.k}" style="--swatch:${c.k}">
                <span class="text-color-dot"></span><small>${c.name}</small>
              </button>`).join('')}
              <label class="text-color-option text-color-custom ${!isPresetText ? 'selected' : ''}">
                <input type="color" id="systemTextColorPicker" value="${isPresetText ? '#7a3e4a' : currentTextColor}" aria-label="自定义系统文字颜色">
                <span class="text-color-dot text-color-picker-dot" style="--swatch:${isPresetText ? '#7a3e4a' : currentTextColor}"></span><small>自定义</small>
              </label>
            </div>
            <p class="group-note">自动会在白色初始背景上使用深色文字；选择颜色后会应用到系统文字。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">自定义背景</h2>
            <div class="wallpaper-card">
              <div class="wallpaper-preview ${s.wallpaper ? 'has-image' : ''}" id="wallpaperPreview" ${s.wallpaper ? `style="background-image:url('${escAttr(s.wallpaper)}')"` : ''}>
                ${s.wallpaper ? '' : '<span>默认晚霞</span>'}
              </div>
              <div class="wallpaper-actions">
                <button class="btn btn-secondary btn-sm" id="wallpaperAlbum">${TP.icon('photos', 16)} 从相册选择</button>
                <button class="btn btn-secondary btn-sm" id="wallpaperFile">${TP.icon('file', 16)} 本地文件</button>
                <button class="btn btn-ghost btn-sm danger-text" id="wallpaperClear" ${s.wallpaper ? '' : 'hidden'}>恢复默认</button>
              </div>
            </div>
          </section>

          <section class="setting-group">
            <h2 class="group-title">锁屏背景</h2>
            <div class="wallpaper-card">
              <div class="wallpaper-preview lock-preview ${s.lockWallpaper ? 'has-image' : ''}" id="lockWallpaperPreview" ${s.lockWallpaper ? `style="background-image:url('${escAttr(s.lockWallpaper)}')"` : ''}>
                ${s.lockWallpaper ? '' : '<span>默认锁屏背景</span>'}
              </div>
              <div class="wallpaper-actions">
                <button class="btn btn-secondary btn-sm" id="lockWallpaperAlbum">${TP.icon('photos', 16)} 从相册选择</button>
                <button class="btn btn-secondary btn-sm" id="lockWallpaperFile">${TP.icon('file', 16)} 本地文件</button>
                <button class="btn btn-ghost btn-sm danger-text" id="lockWallpaperClear" ${s.lockWallpaper ? '' : 'hidden'}>恢复默认</button>
              </div>
            </div>
            <p class="group-note">只用于开启锁屏后的密码界面。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">音乐悬浮栏</h2>
            ${toggleRow({
              label: '显示音乐悬浮栏',
              sub: '关闭后自动隐藏；需要再次手动开启才会显示',
              icon: 'headphones',
              color: 'blue',
              id: 'musicFloatEnabled',
              checked: s.musicFloatEnabled !== false
            })}
            <p class="group-note">只影响聊天等页面右下角的音乐悬浮栏，不会停止音乐播放。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">导入本地字体</h2>
            <div class="font-css-card font-file-card">
              <div class="font-file-info">
                <span class="font-file-icon">${TP.icon('file', 18)}</span>
                <div><strong id="customFontName">${s.customFont?.name ? esc(s.customFont.name) : '还没有导入字体'}</strong><small id="customFontFile">${s.customFont?.fileCount ? `${esc(s.customFont.fileCount)} 个字体分片 · ${((Number(s.customFont.size) || 0) / 1024).toFixed(0)} KB` : '支持多选 .ttf / .otf，或直接选择包含全部分片的 .zip'}</small></div>
              </div>
              <div class="wallpaper-actions">
                <button class="btn btn-secondary btn-sm" id="importFontFile">${TP.icon('upload', 16)} 选择字体文件</button>
                <button class="btn btn-ghost btn-sm danger-text" id="clearFontFile" ${s.customFont ? '' : 'hidden'}>移除字体</button>
              </div>
            </div>
            <p class="group-note">字体文件只保存在本机浏览器；整个 zip 里的所有分片会合并成同一字体家族。移除后恢复默认字体。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">字体自定义 CSS</h2>
            <div class="font-css-card">
              <textarea id="fontCss" spellcheck="false" placeholder="/* 可以只写属性，例如：\nfont-family: "Songti SC", serif;\nletter-spacing: 0.5px;\n\n也可以写完整规则：\nbody, .bubble, .chat-title { font-family: Georgia, serif; }\n*/">${esc(s.fontCss || '')}</textarea>
              <div class="font-css-preview"><strong>字体预览</strong><p>这是你和他们之间的共同小世界。</p></div>
              <div class="css-editor-actions">
                <span class="css-hint">只作用于本机 · 保存后全站字体生效</span>
                <button class="btn btn-ghost btn-sm" id="clearFontCss">恢复默认</button>
              </div>
            </div>
            <p class="group-note">可直接粘贴 font-family 等属性，也可写完整 CSS 选择器。留空保存会恢复网站默认字体。</p>
          </section>

          <section class="appearance-save">
            <p>${TP.icon('check', 14)} 显示模式已可即时切换；点击保存后，其余外观设置会立即应用在主屏幕。</p>
            <button class="btn btn-primary btn-block" id="saveAppearance">保存并应用此美化</button>
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      const draft = {
        theme: TP.settings.theme || 'system',
        systemTextColor: TP.settings.systemTextColor || 'auto',
        chatSkin: ['ios6', 'pink', 'sms', 'liquid'].includes(TP.settings.chatSkin) ? TP.settings.chatSkin : 'default',
        fontScale: TP.settings.fontScale || 100,
        appWheelSide: TP.settings.appWheelSide === 'right' ? 'right' : 'left',
        wallpaper: TP.settings.wallpaper,
        lockWallpaper: TP.settings.lockWallpaper,
        musicFloatEnabled: TP.settings.musicFloatEnabled !== false,
        fontCss: TP.settings.fontCss || ''
      };
      const musicFloatToggle = root.querySelector('#musicFloatEnabled');
      if (musicFloatToggle) {
        musicFloatToggle.addEventListener('change', () => {
          draft.musicFloatEnabled = musicFloatToggle.checked;
        });
      }
      const select = (selector, activeAttr, value) => {
        root.querySelectorAll(selector).forEach(el => el.classList.toggle('selected', el.dataset[activeAttr] === value));
      };
      root.querySelectorAll('[data-theme-choice]').forEach(btn => {
        btn.addEventListener('click', async () => {
          draft.theme = btn.dataset.themeChoice;
          select('[data-theme-choice]', 'themeChoice', draft.theme);
          await TP.theme.updateSettings({ theme: draft.theme });
        });
      });
      root.querySelectorAll('[data-wheel-side]').forEach(btn => {
        btn.addEventListener('click', () => {
          draft.appWheelSide = btn.dataset.wheelSide === 'right' ? 'right' : 'left';
          select('[data-wheel-side]', 'wheelSide', draft.appWheelSide);
        });
      });
      root.querySelectorAll('[data-chat-skin]').forEach(btn => {
        btn.addEventListener('click', async () => {
          draft.chatSkin = ['ios6', 'pink', 'sms', 'liquid'].includes(btn.dataset.chatSkin) ? btn.dataset.chatSkin : 'default';
          select('[data-chat-skin]', 'chatSkin', draft.chatSkin);
          // Apply immediately so a cached preview/back button cannot leave the
          // selection showing the old iOS6 skin after saving.
          await TP.theme.updateSettings({ chatSkin: draft.chatSkin });
          TP.ui.toast(draft.chatSkin === 'liquid' ? '已切换 Tart Online 聊天美化' : draft.chatSkin === 'pink' ? '已切换粉色 iOS6 皮肤' : draft.chatSkin === 'ios6' ? '已切换仿 iOS6 皮肤' : draft.chatSkin === 'sms' ? '已切换仿 iOS 短信皮肤' : '已切换初始聊天美化', { type: 'success', duration: 1400 });
        });
      });
      const fontScaleInput = root.querySelector('#fontScaleInput');
      const fontScaleOut = root.querySelector('#fontScaleOut');
      fontScaleInput?.addEventListener('input', () => {
        draft.fontScale = Number(fontScaleInput.value);
        fontScaleOut.textContent = `${draft.fontScale}%`;
        fontScaleInput.style.setProperty('--progress', `${((draft.fontScale - 80) / 50) * 100}%`);
      });
      root.querySelector('#clearFontCss')?.addEventListener('click', () => { root.querySelector('#fontCss').value = ''; });
      root.querySelector('#importFontFile')?.addEventListener('click', async () => {
        const files = await TP.files.pickFiles({ accept: '.ttf,.otf,.zip,font/ttf,font/otf,application/zip', multiple: true });
        if (!files.length) return;
        const infoEl = root.querySelector('#customFontFile');
        const nameEl = root.querySelector('#customFontName');
        const clearBtn = root.querySelector('#clearFontFile');
        if (nameEl) nameEl.textContent = '正在读取字体…';
        try {
          const font = await readFontFiles(files);
          await TP.theme.updateSettings({ customFont: font });
          if (nameEl) nameEl.textContent = font.name;
          if (infoEl) infoEl.textContent = `${font.fileCount} 个字体分片 · ${(font.size / 1024).toFixed(0)} KB`;
          if (clearBtn) clearBtn.hidden = false;
          TP.ui.toast(`字体「${font.name}」已应用（${font.fileCount} 个分片）`, { type: 'success', duration: 2800 });
        } catch (err) {
          if (nameEl) nameEl.textContent = TP.settings.customFont ? TP.settings.customFont.name : '还没有导入字体';
          TP.ui.toast(err.message || '字体导入失败', { type: 'error' });
        }
      });
      root.querySelector('#clearFontFile')?.addEventListener('click', async () => {
        await TP.theme.updateSettings({ customFont: { dataUrl: '', name: '', fileName: '', format: '', size: 0, faces: [] } });
        const nameEl = root.querySelector('#customFontName');
        if (nameEl) nameEl.textContent = '还没有导入字体';
        const fileEl = root.querySelector('#customFontFile');
        if (fileEl) fileEl.textContent = '支持多选 .ttf / .otf，或直接选择包含全部分片的 .zip';
        const clearBtn = root.querySelector('#clearFontFile');
        if (clearBtn) clearBtn.hidden = true;
        TP.ui.toast('已恢复默认字体', { type: 'success' });
      });
      const textPicker = root.querySelector('#systemTextColorPicker');
      const customTextOption = root.querySelector('.text-color-custom');
      const selectTextColor = (value, custom = false) => {
        root.querySelectorAll('[data-text-color], .text-color-custom').forEach(el => el.classList.remove('selected'));
        if (custom) customTextOption.classList.add('selected');
        else {
          const active = root.querySelector(`[data-text-color="${value}"]`);
          if (active) active.classList.add('selected');
        }
        if (custom && textPicker) customTextOption.style.setProperty('--swatch', value);
      };
      root.querySelectorAll('[data-text-color]').forEach(btn => {
        btn.addEventListener('click', () => {
          draft.systemTextColor = btn.dataset.textColor;
          selectTextColor(draft.systemTextColor);
        });
      });
      if (textPicker) {
        textPicker.addEventListener('input', () => {
          draft.systemTextColor = textPicker.value;
          selectTextColor(textPicker.value, true);
          const dot = customTextOption.querySelector('.text-color-picker-dot');
          if (dot) dot.style.setProperty('--swatch', textPicker.value);
        });
      }
      const preview = root.querySelector('#wallpaperPreview');
      const clearBtn = root.querySelector('#wallpaperClear');
      const updateWallpaper = (url) => {
        draft.wallpaper = url;
        if (url) {
          preview.style.backgroundImage = `url("${url}")`;
          preview.classList.add('has-image');
          preview.innerHTML = '';
          clearBtn.hidden = false;
        } else {
          preview.style.backgroundImage = '';
          preview.classList.remove('has-image');
          preview.innerHTML = '<span>默认晚霞</span>';
          clearBtn.hidden = true;
        }
      };
      root.querySelector('#wallpaperAlbum').addEventListener('click', async () => {
        const dataUrl = await TP.ui.pickAlbumPhoto();
        if (dataUrl) updateWallpaper(dataUrl);
      });
      root.querySelector('#wallpaperFile').addEventListener('click', async () => {
        const files = await TP.files.pickFiles({ accept: 'image/*' });
        if (!files[0]) return;
        try {
          const dataUrl = await TP.files.compressImage(files[0], { max: 2000, quality: 0.86 });
          updateWallpaper(dataUrl);
        } catch (err) { TP.ui.toast(err.message || '图片处理失败', { type: 'error' }); }
      });
      clearBtn.addEventListener('click', () => updateWallpaper(null));

      const lockPreview = root.querySelector('#lockWallpaperPreview');
      const lockClear = root.querySelector('#lockWallpaperClear');
      const updateLockWallpaper = (url) => {
        draft.lockWallpaper = url;
        if (url) {
          lockPreview.style.backgroundImage = `url("${url}")`;
          lockPreview.classList.add('has-image');
          lockPreview.innerHTML = '';
          lockClear.hidden = false;
        } else {
          lockPreview.style.backgroundImage = '';
          lockPreview.classList.remove('has-image');
          lockPreview.innerHTML = '<span>默认锁屏背景</span>';
          lockClear.hidden = true;
        }
      };
      root.querySelector('#lockWallpaperAlbum').addEventListener('click', async () => {
        const dataUrl = await TP.ui.pickAlbumPhoto();
        if (dataUrl) updateLockWallpaper(dataUrl);
      });
      root.querySelector('#lockWallpaperFile').addEventListener('click', async () => {
        const files = await TP.files.pickFiles({ accept: 'image/*' });
        if (!files[0]) return;
        try {
          updateLockWallpaper(await TP.files.compressImage(files[0], { max: 2000, quality: 0.86 }));
        } catch (err) { TP.ui.toast(err.message || '图片处理失败', { type: 'error' }); }
      });
      lockClear.addEventListener('click', () => updateLockWallpaper(null));

      root.querySelector('#saveAppearance').addEventListener('click', async () => {
        await TP.theme.updateSettings({
          theme: draft.theme,
          systemTextColor: draft.systemTextColor,
          chatSkin: draft.chatSkin,
          fontScale: draft.fontScale,
          appWheelSide: draft.appWheelSide,
          wallpaper: draft.wallpaper,
          lockWallpaper: draft.lockWallpaper,
          musicFloatEnabled: draft.musicFloatEnabled,
          fontCss: root.querySelector('#fontCss').value.trim()
        });
        TP.ui.toast('美化设置已保存并应用', { type: 'success' });
        setTimeout(() => TP.router.home(), 320);
      });
    }
  };

  /* ---------------- Lock screen ---------------- */
  TP.screens.lock = {
    async render() {
      const lock = TP.settings.lock || { enabled: false, passwordHash: '' };
      const html = `<div class="app-view lock-settings-view">
        ${navbar('锁屏', { back: true })}
        <div class="screen-scroll">
          <section class="lock-settings-hero">
            <div class="lock-settings-icon">${TP.icon('lock', 27)}</div>
            <span class="eyebrow">PRIVATE ENTRY</span>
            <h2>给世界加一道门</h2>
            <p>开启后，下一次进入网站需要先输入自定义数字密码；忘记密码可在锁屏界面直接清除。</p>
          </section>
          <form id="lockForm" class="form-card">
            <label class="toggle-row inline-toggle">
              <span><strong>开启锁屏</strong><small>密码只在当前浏览器本地保存</small></span>
              <span class="toggle"><input type="checkbox" id="lockEnabled" ${lock.enabled ? 'checked' : ''}><span class="toggle-track"></span></span>
            </label>
            <div id="lockPinFields" ${lock.enabled ? '' : 'hidden'}>
              <div class="form-stack">
                <label class="field">
                  <span>自定义密码 <em>4–8 位数字</em></span>
                  <input id="lockPin" type="password" inputmode="numeric" maxlength="8" placeholder="${lock.passwordHash ? '不修改请留空' : '输入 4–8 位数字密码'}" autocomplete="new-password">
                </label>
                <label class="field">
                  <span>再次输入密码</span>
                  <input id="lockPinConfirm" type="password" inputmode="numeric" maxlength="8" placeholder="再次输入密码" autocomplete="new-password">
                </label>
                <p class="form-hint">${TP.icon('shield', 14)} 密码仅保存在本机 IndexedDB 中。开启后下次进入网站生效。</p>
              </div>
            </div>
            <div class="form-actions">
              <button type="submit" class="btn btn-primary">保存密码</button>
            </div>
            ${lock.enabled ? `<p class="lock-current-note">${TP.icon('lock', 13)} 锁屏已开启 · 忘记密码可以在锁屏界面点击「忘记密码」清除</p>` : ''}
          </form>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      const toggle = root.querySelector('#lockEnabled');
      const fields = root.querySelector('#lockPinFields');
      const pin = root.querySelector('#lockPin');
      const confirmPin = root.querySelector('#lockPinConfirm');
      const setNumeric = (input) => {
        input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 8); });
      };
      setNumeric(pin);
      setNumeric(confirmPin);
      toggle.addEventListener('change', () => { fields.hidden = !toggle.checked; });
      root.querySelector('#lockForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const enabled = toggle.checked;
        if (!enabled) {
          await TP.theme.updateSettings({ lock: { enabled: false, passwordHash: '', passwordLength: 0, updatedAt: Date.now() } });
          TP.ui.toast('锁屏已关闭，密码已清除', { type: 'success' });
          TP.router.refresh();
          return;
        }
        const existing = TP.settings.lock?.passwordHash || '';
        const nextPin = pin.value.trim();
        const nextConfirm = confirmPin.value.trim();
        let hash = existing;
        let length = Number(TP.settings.lock?.passwordLength) || 0;
        if (nextPin || nextConfirm) {
          if (!/^\d{4,8}$/.test(nextPin)) { TP.ui.toast('密码必须是 4–8 位数字', { type: 'error' }); return; }
          if (nextPin !== nextConfirm) { TP.ui.toast('两次输入的密码不一致', { type: 'error' }); return; }
          hash = await TP.lockScreen.hashPin(nextPin);
          length = nextPin.length;
        }
        if (!hash || !length) { TP.ui.toast('请先设置自定义密码', { type: 'error' }); pin.focus(); return; }
        await TP.theme.updateSettings({ lock: { enabled: true, passwordHash: hash, passwordLength: length, updatedAt: Date.now() } });
        TP.ui.toast('锁屏密码已保存，下次进入网站时生效', { type: 'success', duration: 3000 });
        TP.router.refresh();
      });
    }
  };

  /* ---------------- Notifications ---------------- */
  TP.screens.notify = {
    async render() {
      const n = TP.settings.notify || { background: false, keepAlive: 'silent', system: true, videoCall: true };
      const supported = typeof window.Notification !== 'undefined';
      return {
        html: `<div class="app-view notify-view">
          ${navbar('通知', { back: true })}
          <div class="screen-scroll">
            <section class="notify-hero">
              <span class="notify-orb">${TP.icon('bell', 24)}</span>
              <div><span class="eyebrow">STAY IN TOUCH</span><h2>让消息找到你</h2><p>在页面切到后台时，继续接收角色消息提醒。通知需要浏览器授权，且不会上传任何数据。</p></div>
            </section>
            <form id="notifyForm" class="form-card">
              <label class="toggle-row inline-toggle">
                <span><strong>开启后台消息通知</strong><small>切到后台时，角色消息可触发浏览器通知</small></span>
                <span class="toggle"><input type="checkbox" id="notifyBackground" ${n.background ? 'checked' : ''}><span class="toggle-track"></span></span>
              </label>
              <div id="notifyOptions" ${n.background ? '' : 'hidden'}>
                <label class="field"><span>后台保活模式</span>
                  <select id="notifyKeepAlive">
                    <option value="silent" ${n.keepAlive === 'silent' ? 'selected' : ''}>持续播放静音音频模式</option>
                    <option value="pip" ${n.keepAlive === 'pip' ? 'selected' : ''}>画中画模式</option>
                  </select>
                  <small>静音音频兼容性更好；画中画会在系统中显示一个很小的保活窗口。</small>
                </label>
                <label class="toggle-row inline-toggle">
                  <span><strong>系统提示通知</strong><small>使用浏览器通知提醒新的角色消息</small></span>
                  <span class="toggle"><input type="checkbox" id="notifySystem" ${n.system ? 'checked' : ''}><span class="toggle-track"></span></span>
                </label>
                <label class="toggle-row inline-toggle">
                  <span><strong>视频通话邀请通知</strong><small>允许视频通话邀请触发通知</small></span>
                  <span class="toggle"><input type="checkbox" id="notifyVideoCall" ${n.videoCall ? 'checked' : ''}><span class="toggle-track"></span></span>
                </label>
              </div>
              <p class="form-hint">${TP.icon('shield', 14)} ${supported ? '浏览器通知权限会在保存时请求。iPhone / iPad 需要先把网站添加到主屏幕；安卓后台保活受系统省电策略影响，不能保证页面完全关闭后仍持续运行。' : '当前浏览器不支持系统通知，仅可使用后台保活。'}</p>
              <div class="notify-actions"><button type="button" class="btn btn-secondary" id="testNotify">${TP.icon('bell', 15)} 测试通知</button><button type="submit" class="btn btn-primary">保存通知设置</button></div>
            </form>
            <div class="settings-bottom-space"></div>
          </div>
        </div>`
      };
    },
    mount(root) {
      const bg = root.querySelector('#notifyBackground');
      const options = root.querySelector('#notifyOptions');
      bg.addEventListener('change', () => { options.hidden = !bg.checked; });
      root.querySelector('#testNotify').addEventListener('click', async () => {
        if (!TP.notify) return;
        await TP.notify.test();
      });
      root.querySelector('#notifyForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const notify = {
          background: bg.checked,
          keepAlive: root.querySelector('#notifyKeepAlive').value,
          system: root.querySelector('#notifySystem').checked,
          videoCall: root.querySelector('#notifyVideoCall').checked
        };
        // Must run while the submit click is still the active user gesture (iOS PWA).
        if (notify.system && TP.notify) await TP.notify.requestPermission();
        await TP.theme.updateSettings({ notify });
        if (TP.notify) await TP.notify.apply({ userGesture: true });
        TP.ui.toast(notify.background ? '通知设置已保存，正在尝试启动后台保活' : '通知设置已保存', { type: 'success' });
        TP.router.refresh();
      });
    }
  };

  /* ---------------- Site information ---------------- */
  TP.screens.announcement = {
    async render() {
      const content = TP.announcement ? TP.announcement.contentHTML() : '';
      return { html: `<div class="app-view announcement-page-view">${navbar('Tart网站公告', { back: true })}<div class="screen-scroll announcement-page-scroll">${content}<div class="settings-bottom-space"></div></div></div>` };
    }
  };
  TP.screens.disclaimer = {
    async render() {
      return { html: `<div class="app-view info-empty-view">${navbar('Tart网站免责声明', { back: true })}<div class="screen-scroll info-empty-body"></div></div>` };
    }
  };

  /* ---------------- World book ---------------- */
  TP.screens.worldbook = {
    async render() {
      const entries = (await TP.db.all('worldbook')).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
      const html = `<div class="app-view worldbook-view">
        ${navbar('世界书', { back: true, right: `<button class="nav-text-btn" id="addWorldEntry">${TP.icon('plus', 17)} 新条目</button>` })}
        <div class="screen-scroll">
          <div class="worldbook-intro">
            <span class="worldbook-stars">${TP.icon('sparkles', 22)}</span>
            <div><h2>给论坛网友一个共同的世界</h2><p>世界书只保存条目标题与世界观内容，仅供 Tart论坛的网友 AI 生成发言和评论时作为背景参考；角色聊天、群聊和角色回复不会读取世界书。</p></div>
          </div>
          ${entries.length ? `<div class="worldbook-list">${entries.map(entry => `
            <article class="world-entry ${entry.enabled ? '' : 'disabled'}" data-entry-id="${escAttr(entry.id)}">
              <div class="world-entry-top">
                <div><h3>${esc(entry.title)}</h3></div>
                <label class="toggle toggle-sm"><input type="checkbox" class="entry-toggle" ${entry.enabled ? 'checked' : ''}><span class="toggle-track"></span></label>
              </div>
              <p>${esc(entry.content)}</p>
              <div class="world-entry-actions">
                <button class="text-action" data-edit-entry>${TP.icon('edit', 15)} 编辑</button>
                <button class="text-action danger-text" data-delete-entry>${TP.icon('trash', 15)} 删除</button>
              </div>
            </article>`).join('')}</div>` : TP.ui.emptyState('book', '世界书还是空白', '写下第一条设定，让它成为论坛网友共同的世界背景。', `<button class="btn btn-primary btn-sm" id="emptyAddWorld">添加第一条</button>`)}
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      const openEditor = (entry = null) => {
        const body = `<div class="form-stack">
          <label class="field"><span>条目标题</span><input id="worldTitle" maxlength="40" placeholder="例如：海边的旧居" value="${escAttr(entry ? entry.title : '')}"></label>
          <label class="field"><span>世界观内容</span><textarea id="worldContent" rows="8" maxlength="2000" placeholder="写下论坛网友需要知道的世界观、地点、人物关系或背景设定……">${esc(entry ? entry.content : '')}</textarea></label>
          <label class="toggle-row inline-toggle"><span><strong>用于论坛网友背景</strong><small>关闭后不会提供给网友 AI 参考</small></span><span class="toggle"><input type="checkbox" id="worldEnabled" ${!entry || entry.enabled ? 'checked' : ''}><span class="toggle-track"></span></span></label>
        </div>`;
        const handle = TP.ui.sheet({
          title: entry ? '编辑世界条目' : '新的世界条目',
          subtitle: '只写标题和世界观内容；仅供论坛网友 AI 生成发言时参考。',
          body,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveWorldEntry">保存</button>`
        });
        handle.card.querySelector('#saveWorldEntry').addEventListener('click', async () => {
          const title = handle.card.querySelector('#worldTitle').value.trim();
          const content = handle.card.querySelector('#worldContent').value.trim();
          if (!title || !content) { TP.ui.toast('标题和内容不能为空', { type: 'error' }); return; }
          const row = {
            id: entry ? entry.id : TP.util.uid('wbk'),
            title,
            content,
            enabled: handle.card.querySelector('#worldEnabled').checked,
            createdAt: entry ? entry.createdAt : Date.now(),
            updatedAt: Date.now()
          };
          await TP.db.put('worldbook', row);
          handle.close();
          TP.router.refresh();
          TP.ui.toast(entry ? '条目已更新' : '新条目已加入世界书', { type: 'success' });
        });
      };
      root.querySelector('#addWorldEntry')?.addEventListener('click', () => openEditor());
      root.querySelector('#emptyAddWorld')?.addEventListener('click', () => openEditor());
      root.querySelectorAll('.world-entry').forEach(card => {
        const id = card.dataset.entryId;
        card.querySelector('[data-edit-entry]').addEventListener('click', async () => {
          const entry = await TP.db.get('worldbook', id);
          if (entry) openEditor(entry);
        });
        card.querySelector('[data-delete-entry]').addEventListener('click', async () => {
          const entry = await TP.db.get('worldbook', id);
          const ok = await TP.ui.dialog({ title: '删除这条设定？', message: `「${entry.title}」将不再作为论坛网友的世界观背景。`, confirmText: '删除', danger: true });
          if (!ok) return;
          await TP.db.remove('worldbook', id);
          TP.router.refresh();
          TP.ui.toast('条目已删除');
        });
        card.querySelector('.entry-toggle').addEventListener('change', async (e) => {
          const entry = await TP.db.get('worldbook', id);
          entry.enabled = e.target.checked;
          entry.updatedAt = Date.now();
          await TP.db.put('worldbook', entry);
          card.classList.toggle('disabled', !entry.enabled);
        });
      });
    }
  };

  TP.worldbook = {
    async buildContext() {
      const entries = (await TP.db.all('worldbook')).filter(e => e.enabled && e.title && e.content);
      if (!entries.length) return '';
      // 只提供给论坛网友 AI 作为世界观背景，最多 8 条。
      return entries.slice(0, 8).map(e => `【${e.title}】${e.content}`).join('\n');
    }
  };

  /* ---------------- AI settings ---------------- */
  TP.screens.ai = {
    async render() {
      const api = TP.settings.api;
      const worldCount = await TP.db.count('worldbook');
      const html = `<div class="app-view ai-view">
        ${navbar('AI 设置', { back: true })}
        <div class="screen-scroll">
          <section class="api-hero ai-hero">
            <div class="api-orb">${TP.icon('sparkles', 28)}</div>
            <div class="api-copy">
              <span class="eyebrow">AI · LIMITED USE</span>
              <h2>只用于三件小事</h2>
              <p>AI 仅用于角色气泡的中文翻译、Tart论坛里网友的发言与评论，以及为网友提供共同背景的世界书。世界书只供论坛网友 AI 参考，角色聊天、群聊、角色回复、来信回信、角色朋友圈与角色论坛内容都不会读取世界书，也不调用 AI。</p>
            </div>
            <span class="status-chip ${api.enabled && api.apiKey ? 'on' : ''}" id="apiStatusChip">${api.enabled && api.apiKey ? 'AI 已启用' : api.enabled ? '缺少密钥' : 'AI 未启用'}</span>
          </section>

          <section class="setting-group">
            <h2 class="group-title">AI 世界书</h2>
            <div class="list-group">
              ${row({ label: '世界书', sub: `${worldCount} 条设定，为论坛网友提供共同世界背景`, icon: 'book', color: 'amber', attrs: 'data-nav="worldbook"' })}
            </div>
          </section>

          <form id="apiForm" class="form-card" autocomplete="off">
            <label class="field">
              <span>接口地址 <em>Base URL</em></span>
              <input id="apiBaseUrl" type="url" placeholder="https://api.openai.com/v1" value="${escAttr(api.baseUrl || '')}" autocomplete="off">
              <small>将自动补全 /chat/completions。支持 OpenAI 兼容接口，如 DeepSeek、OpenRouter、Ollama 等。</small>
            </label>
            <label class="field">
              <span>API 密钥 <em>API Key</em></span>
              <div class="password-field">
                <input id="apiKey" type="password" placeholder="sk-..." value="${escAttr(api.apiKey || '')}" autocomplete="new-password">
                <button type="button" class="password-toggle" id="apiKeyToggle" aria-label="显示密钥">${TP.icon('eye', 18)}</button>
              </div>
              <small>密钥仅保存在本机 IndexedDB 中，不会发送到除你填写的接口以外的任何地方。</small>
            </label>
            <label class="field">
              <span>模型名称 <em>Model</em></span>
              <input id="apiModel" placeholder="例如：deepseek-chat / gpt-4o-mini" value="${escAttr(api.model || '')}" autocomplete="off">
            </label>
            <label class="field">
              <span>创造力 <em>Temperature</em> <b id="tempValue">${Number(api.temperature || 0.85).toFixed(2)}</b></span>
              <input id="apiTemperature" type="range" min="0" max="1.5" step="0.05" value="${Number(api.temperature || 0.85)}">
              <small>影响论坛网友的语气与翻译的自由度。</small>
            </label>
            <label class="toggle-row inline-toggle api-toggle">
              <span><strong>启用 AI 服务</strong><small>需要有效 API 密钥；关闭后论坛网友会保持安静</small></span>
              <span class="toggle"><input type="checkbox" id="apiEnabled" ${api.enabled ? 'checked' : ''}><span class="toggle-track"></span></span>
            </label>
            <label class="toggle-row inline-toggle api-toggle">
              <span><strong>AI 翻译</strong><small>长按角色文字气泡，可将内容翻译成中文</small></span>
              <span class="toggle"><input type="checkbox" id="aiTranslateEnabled" ${TP.settings.translateEnabled ? 'checked' : ''}><span class="toggle-track"></span></span>
            </label>
            <div class="form-actions">
              <button type="button" class="btn btn-secondary" id="testApi">${TP.icon('signal', 16)} 测试连接</button>
              <button type="submit" class="btn btn-primary">保存设置</button>
            </div>
            <div id="apiTestResult" class="api-test-result" hidden></div>
          </form>

          <section class="info-card small">
            <h3>${TP.icon('shield', 16)} 关于 AI 与跨域</h3>
            <p>浏览器会直接从本页面请求你填写的接口。如果接口不允许 CORS，请求会失败。AI 只会在你主动翻译、生成论坛网友发言或评论时收到相应文字；世界书仅随论坛网友 AI 请求发送。</p>
            <p>角色回复永远只从字卡库抽取。若字卡库里只有系统自带的 emoji、或只有头像等非对话素材，角色不会生成任何文字，只会发送「字卡未添加」提示。</p>
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      const form = root.querySelector('#apiForm');
      const temp = root.querySelector('#apiTemperature');
      temp.addEventListener('input', () => { root.querySelector('#tempValue').textContent = Number(temp.value).toFixed(2); });
      root.querySelector('#apiKeyToggle').addEventListener('click', () => {
        const keyInput = root.querySelector('#apiKey');
        const isPassword = keyInput.type === 'password';
        keyInput.type = isPassword ? 'text' : 'password';
        root.querySelector('#apiKeyToggle').innerHTML = TP.icon(isPassword ? 'eye-off' : 'eye', 18);
      });
      root.querySelector('#apiEnabled').addEventListener('change', (e) => {
        root.querySelector('#apiStatusChip').classList.toggle('on', e.target.checked);
        root.querySelector('#apiStatusChip').textContent = e.target.checked ? 'AI 已启用' : 'AI 未启用';
      });
      root.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => TP.router.go({ name: btn.dataset.nav, params: {} })));
      const readValues = () => ({
        baseUrl: root.querySelector('#apiBaseUrl').value.trim(),
        apiKey: root.querySelector('#apiKey').value.trim(),
        model: root.querySelector('#apiModel').value.trim(),
        temperature: Number(temp.value),
        enabled: root.querySelector('#apiEnabled').checked
      });
      root.querySelector('#testApi').addEventListener('click', async () => {
        const vals = readValues();
        if (!vals.baseUrl || !vals.model || !vals.apiKey) { TP.ui.toast('请先填写接口地址、API 密钥与模型名称', { type: 'error' }); return; }
        const resultBox = root.querySelector('#apiTestResult');
        resultBox.hidden = false;
        resultBox.className = 'api-test-result pending';
        resultBox.textContent = '正在连接……';
        if (!TP.ai) { resultBox.className = 'api-test-result error'; resultBox.textContent = 'AI 模块尚未加载，请刷新页面重试。'; return; }
        try {
          const reply = await TP.ai.test(vals);
          resultBox.className = 'api-test-result success';
          resultBox.innerHTML = `<strong>连接成功</strong><p>${esc(reply.slice(0, 160) || '接口返回了空内容。')}</p>`;
        } catch (err) {
          resultBox.className = 'api-test-result error';
          resultBox.innerHTML = `<strong>连接失败</strong><p>${esc(err.message || '请检查接口地址、密钥与跨域设置。')}</p>`;
        }
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const vals = readValues();
        if (vals.enabled && (!vals.baseUrl || !vals.model)) {
          TP.ui.toast('启用前请填写接口地址与模型名称', { type: 'error' });
          return;
        }
        await TP.theme.updateSettings({
          api: vals,
          translateEnabled: root.querySelector('#aiTranslateEnabled').checked
        });
        TP.ui.toast('AI 设置已保存', { type: 'success' });
      });
    }
  };
  // 旧书签兼容
  TP.screens.api = TP.screens.ai;

  /* ---------------- Storage ---------------- */
  TP.screens.storage = {
    async render() {
      const storeNames = ['contacts', 'messages', 'photos', 'music', 'whitenoise', 'moments', 'letters', 'cards', 'cardGroups', 'weibo', 'worldbook', 'stickers', 'divinations', 'netizens', 'groups'];
      const counts = {};
      // Counting is cheap; loading every message/photo/card just to estimate
      // per-store sizes can exhaust an iPhone WebView. The browser's storage
      // estimate still provides the overall usage below.
      // Serialize counts on mobile instead of opening 15 concurrent
      // transactions; concurrent IndexedDB transactions were one source of
      // the iOS "internal error" crash on the storage page.
      for (const name of storeNames) {
        counts[name] = await TP.db.count(name).catch(() => 0);
      }
      let estimate = { usage: 0, quota: 0 };
      try { estimate = await navigator.storage.estimate(); } catch (_) {}
      let persisted = false;
      try { persisted = await navigator.storage.persisted(); } catch (_) {}
      const usage = estimate.usage || 0;
      const quota = estimate.quota || 0;
      const percent = quota ? Math.min(100, (usage / quota) * 100) : 0;
      const labels = { contacts: '角色', messages: '消息', photos: '相册', music: '音乐', whitenoise: '白噪音', moments: '朋友圈', letters: '信件', cards: '字卡', cardGroups: '字卡分组', groups: '群聊', weibo: '论坛动态', worldbook: '世界书', stickers: '贴纸', divinations: '占卜记录', netizens: '论坛网友' };
      const html = `<div class="app-view storage-view">
        ${navbar('存储', { back: true, right: `<button class="nav-text-btn" id="refreshStorage">${TP.icon('refresh', 16)} 刷新</button>` })}
        <div class="screen-scroll">
          <section class="storage-hero">
            <div class="storage-ring" style="--p:${percent.toFixed(1)}"><div><strong>${percent < 1 && percent > 0 ? '<1' : percent.toFixed(1)}%</strong><span>已使用</span></div></div>
            <div class="storage-summary">
              <span class="eyebrow">LOCAL · INDEXEDDB</span>
              <h2>${TP.util.bytes(usage)} <small>/ ${quota ? TP.util.bytes(quota) : '未知配额'}</small></h2>
              <p>${persisted ? '已获得持久存储权限，浏览器不会自动清理数据。' : '尚未申请持久存储。浏览器在空间紧张时可能清理数据，建议导出备份。'}</p>
              <button class="btn btn-secondary btn-sm" id="persistStorage">${persisted ? TP.icon('check', 15) + ' 已持久化' : TP.icon('shield', 15) + ' 申请持久存储'}</button>
            </div>
          </section>

          <section class="setting-group">
            <h2 class="group-title">内容占用</h2>
            <div class="storage-table">
              ${storeNames.map(name => `<div class="storage-line"><span>${labels[name]}</span><span>${counts[name]} 项</span><strong>—</strong></div>`).join('')}
            </div>
            <p class="group-note">IndexedDB 的实际配额通常为可用磁盘空间的一部分，可容纳大量文字、照片与音频。定期导出备份更安心。</p>
          </section>

          <section class="setting-group">
            <div class="list-group">
              ${row({ label: '导出全部数据', sub: '包含聊天、图片、音乐与设置', icon: 'download', color: 'blue', attrs: 'data-nav="backup"' })}
              ${row({ label: '导入备份', sub: '从 JSON 文件恢复', icon: 'upload', color: 'green', attrs: 'data-nav="backup"' })}
            </div>
          </section>

          <section class="setting-group danger-zone">
            <h2 class="group-title">空间清理</h2>
            <div class="list-group">
              ${row({ label: '清空角色聊天记录', sub: '删除全部聊天与群聊消息，不删除角色和字卡', icon: 'message', color: 'rose', attrs: 'data-cleanup="chat"', danger: true })}
              ${row({ label: '清理无效字卡', sub: '清理图片已丢失的表情包 / 头像 / 贴纸卡', icon: 'cards', color: 'rose', attrs: 'data-cleanup="cards"' })}
              ${row({ label: '清理孤立图片', sub: '清理没有卡片、消息或设置引用的图片数据', icon: 'photos', color: 'rose', attrs: 'data-cleanup="images"' })}
              ${row({ label: '清理 AI 翻译缓存', sub: '清空所有消息的翻译结果，释放存储空间', icon: 'globe', color: 'blue', attrs: 'data-cleanup="translations"' })}
              ${row({ label: '重置所有美化', sub: '恢复聊天气泡、背景和自定义 CSS，不删除内容', icon: 'sparkles', color: 'violet', attrs: 'data-cleanup="beautify"' })}
            </div>
          </section>

          <section class="setting-group danger-zone">
            <h2 class="group-title">危险操作</h2>
            <div class="list-group">
              ${row({ label: '清空所有数据', sub: '不可撤销；系统 emoji 字卡会保留', icon: 'trash', color: 'rose', attrs: 'data-action="clear-all"', danger: true })}
            </div>
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      root.querySelector('#refreshStorage').addEventListener('click', () => TP.router.refresh());
      root.querySelector('#persistStorage').addEventListener('click', async () => {
        try {
          const granted = await navigator.storage.persist();
          TP.ui.toast(granted ? '已获得持久存储权限' : '浏览器未授予持久存储权限', { type: granted ? 'success' : 'error' });
          if (granted) TP.router.refresh();
        } catch (_) { TP.ui.toast('当前浏览器不支持申请持久存储', { type: 'error' }); }
      });
      root.querySelectorAll('[data-nav="backup"]').forEach(el => el.addEventListener('click', () => TP.router.go({ name: 'backup', params: {} })));
      const cleanupActions = { chat: cleanupChatHistory, cards: cleanupInvalidCards, images: cleanupOrphanImages, translations: cleanupTranslations, beautify: resetChatBeautify };
      root.querySelectorAll('[data-cleanup]').forEach(el => el.addEventListener('click', () => {
        const action = cleanupActions[el.dataset.cleanup];
        if (action) {
          Promise.resolve().then(() => action()).catch(err => {
            console.warn('Cleanup action failed:', err);
            TP.ui.toast('清理操作失败，请重试', { type: 'error' });
          });
        }
      }));
      root.querySelector('[data-action="clear-all"]').addEventListener('click', async () => {
        const ok = await TP.ui.dialog({ title: '清空所有数据？', message: '聊天、角色、信件、照片、音乐、自建字卡与动态都会被永久删除；系统自带的 emoji 字卡会保留。建议先导出备份。', confirmText: '继续', danger: true });
        if (!ok) return;
        const final = await TP.ui.dialog({ title: '最后确认', message: '这个操作不可撤销。确定要清空这个字卡世界吗？系统自带的 emoji 字卡不会被删除。', confirmText: '全部清空', danger: true });
        if (!final) return;
        await clearAllDataKeepSystemEmoji();
        TP.ui.toast('数据已清空，系统 emoji 字卡已保留', { type: 'success' });
        setTimeout(() => location.reload(), 600);
      });
    }
  };

  /* ---------------- Features overview ---------------- */
  TP.screens.features = {
    async render() {
      const sections = [
        ['主屏幕与 App Store', '白色初始背景、无顶部个人资料入口、右上角 Tart&Home、圆润马卡龙软件图标、倒数日 / 音乐 / 相册毛玻璃小组件、底部软件栏、长按拖拽排序、右上角 − 卸载；日历软件可选择在一起的第一天并每天自动计算。'],
        ['字卡库', '公用字卡与每位角色的专属字卡库；文字 / 表情包 / 头像 / 拍一拍 / emoji / 备注六类；头像支持相册与本地 .jpg / .png；分组需手动创建，JSON 导入只读取字卡文字内容；分组与单张字卡均可禁用；搜索、查重、批量管理与删除。'],
        ['聊天与角色行为', '微信式聊天；文字、表情包、拍一拍、emoji 与备注均从字卡库按类选择，系统 emoji 不算可用回复素材；可调回复条数 / 速度、表情包概率与张数、拍一拍、emoji 同现 / 单独出现、角色来电 / 视频与拒绝概率、换头像 / 改备注同意概率、拾取聊天记录、已读不回、朋友圈发布、主动寄信、撤回与拒绝群聊概率；正在输入会显示输入栏上方胶囊；每个角色只能使用公用库与自己的专属库；字卡库为空时只发送「字卡未添加」提示。'],
        ['通话', '聊天内提供语音通话与视频通话；视频通话可随时打开或关闭本地相机。'],
        ['群聊', '联系人内可创建群聊、邀请已有角色；角色按各自拒绝加入群聊概率决定是否加入。群聊支持成员文字回复与群聊消息列表。'],
        ['朋友圈', '仅用户与角色可发布；用户可自行输入图文，角色按行为概率从字卡库随机挑选内容发布。'],
        ['Tart论坛', '仿推特 UI；发现 / 关注；发布、评论、点赞、转发、收藏、关注；角色 / 网友 / 用户个人主页；网友发言 50%、每种互动 30% 且由 AI 控制；角色发言与五类互动概率可在角色主页分别调整（10%–30%）。'],
        ['一起听', '音乐 App 可邀请一位或多位角色一起听，角色固定 50% 接受；聊天中角色也会按概率发出一起听邀请。'],
        ['AI', '仅用于中文翻译、Tart论坛网友发言 / 评论以及网友的世界书背景；需要在「设置 → AI 设置」填写接口、模型与 API 密钥；角色回复、群聊、回信与角色论坛内容不会调用 AI。'],
        ['音乐 / 相册 / 信箱 / 心灵求索', '本地音乐导入与播放、相册收藏与壁纸、角色主动来信与寄出后 5 小时回信、塔罗与雷诺曼占卜记录。'],
        ['设置与安全', '点击即生效的跟随系统 / 日间 / 夜间显示模式、系统文字颜色色板、本机 .ttf/.zip 字体导入、统一的半透明白底黑色图标与底部软件栏、主屏与锁屏自定义背景、自定义 CSS、4–8 位数字锁屏密码、通知与后台保活、系统通知、视频通话邀请通知、备份导入导出（仅 .json）与网站公告。'],
        ['存储', '所有角色、字卡、聊天、相册、音乐、论坛、朋友圈、锁屏与设置均存储在浏览器本地 IndexedDB；清理浏览器数据会删除全部内容，建议定期备份。']
      ];
      return {
        html: `<div class="app-view features-view">
          ${navbar('功能概览', { back: true })}
          <div class="screen-scroll">
            <section class="guide-hero features-hero">
              <span class="guide-eyebrow">TART · FEATURE MAP</span>
              <h1>功能概览</h1>
              <p>这里是当前 Tart 网站的功能地图。每一项都可以在相应的 App 或设置中找到。</p>
              <div class="guide-chips"><span>本地优先</span><span>AI 需 API 密钥</span><span>角色与字卡系统</span><span>仿推特论坛</span></div>
            </section>
            <div class="feature-overview-grid">
              ${sections.map(([title, text], i) => `<article class="feature-overview-card"><span class="feature-index">${String(i + 1).padStart(2, '0')}</span><div><h2>${esc(title)}</h2><p>${esc(text)}</p></div></article>`).join('')}
            </div>
            <div class="settings-bottom-space"></div>
          </div>
        </div>`
      };
    }
  };

  /* ---------------- Guide ---------------- */
  TP.screens.guide = {
    async render() {
      return {
        html: `<div class="app-view guide-view">
          ${navbar('使用指南', { back: true })}
          <div class="screen-scroll">
            <section class="guide-hero">
              <span class="guide-eyebrow">WELCOME TO</span>
              <h1>Tart</h1>
              <p>一个从空白开始的私人字卡世界。你添加角色、写字卡、聊天、逛论坛，所有内容只保存在自己的浏览器里。</p>
              <div class="guide-chips"><span>本地存储</span><span>AI 只用于翻译与论坛网友</span><span>无内置角色与照片</span></div>
            </section>
            <div class="guide-steps">
              <article class="guide-card"><span class="guide-number">01</span><div><h2>从空白开始</h2><p>在「Tart联系人 → 加好友」添加角色，或在「角色档案」里填写姓名、性别、年龄、性格、外貌和背景故事。主屏幕没有预设角色、照片或用户资料。</p></div></article>
              <article class="guide-card"><span class="guide-number">02</span><div><h2>聊天与朋友圈</h2><p>联系人底部有「聊天 / 加好友 / 朋友圈」三个标签。聊天全部采用微信式界面，长按角色气泡还能引用、复制或翻译。</p></div></article>
              <article class="guide-card"><span class="guide-number">03</span><div><h2>字卡与论坛</h2><p>在字卡库添加字卡，Tart论坛里的角色会随机拿起字卡发言；网友有固定 50% 的发言概率，角色概率可在其论坛角色主页调整。</p></div></article>
              <article class="guide-card"><span class="guide-number">04</span><div><h2>主屏幕与 App Store</h2><p>长按软件或桌面空白处进入编辑模式，可以拖拽图标排序；点击图标右上角的 − 卸载，之后可随时在 App Store 安装回来。</p></div></article>
              <article class="guide-card"><span class="guide-number">05</span><div><h2>AI 设置</h2><p>OpenAI 兼容接口、世界书与 AI 翻译开关都在「设置 → AI 设置」。AI 不会被用于普通角色聊天或信件回复。</p></div></article>
              <article class="guide-card"><span class="guide-number">06</span><div><h2>锁屏与备份</h2><p>在「设置 → 锁屏」设置 4–8 位数字密码，锁屏界面可点击「忘记密码」清除。数据保存在浏览器 IndexedDB，请定期在「设置 → 导入/导出备份」备份。</p></div></article>
            </div>
            <section class="guide-shortcuts">
              <h2>小提示</h2>
              <div><kbd>长按</kbd><span>主屏幕：排序 / 卸载软件</span></div>
              <div><kbd>长按</kbd><span>角色气泡：引用、复制、删除或翻译</span></div>
              <div><kbd>双击</kbd><span>朋友圈封面：更换背景</span></div>
              <div><kbd>刷新</kbd><span>论坛顶部：生成角色与网友的新动态</span></div>
            </section>
            <button class="btn btn-primary btn-block" id="guideHome">回到主屏幕</button>
            <button class="btn btn-ghost btn-block danger-text" id="reseed">清空全部内容并重新开始</button>
            <p class="guide-foot">TART · A QUIET PLACE FOR YOUR CARDS</p>
          </div>
        </div>`
      };
    },
    mount(root) {
      root.querySelector('#guideHome').addEventListener('click', () => TP.router.home());
      root.querySelector('#reseed').addEventListener('click', async () => {
        const ok = await TP.ui.dialog({ title: '清空全部内容并重新开始？', message: '当前角色、聊天、自建字卡、照片、论坛内容与设置都会被清除；系统自带的 emoji 字卡会保留。这个操作不可撤销。', confirmText: '全部清空', danger: true });
        if (!ok) return;
        await clearAllDataKeepSystemEmoji({ resetSettings: true });
        location.reload();
      });
    }
  };
})();
