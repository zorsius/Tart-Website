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

  // 清空数据但保留公用系统 emoji 字卡；分组、角色与其余字卡全部清除。
  async function clearAllDataKeepSystemEmoji({ resetSettings = false } = {}) {
    const stores = ['contacts', 'messages', 'photos', 'music', 'moments', 'letters', 'weibo', 'worldbook', 'stickers', 'divinations', 'locks', 'netizens', 'groups'];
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
    const messages = await TP.db.all('messages');
    if (!messages.length) { TP.ui.toast('没有聊天记录可以清理', { type: 'default' }); return; }
    const ok = await TP.ui.dialog({ title: '清空所有角色聊天记录？', message: `将删除 ${messages.length} 条聊天与群聊消息。角色、字卡、朋友圈、论坛、信件不会被删除。`, confirmText: '清空聊天记录', danger: true });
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
    const [stickers, cards, messages, contacts] = await Promise.all([
      TP.db.all('stickers'), TP.db.all('cards'), TP.db.all('messages'), TP.db.all('contacts')
    ]);
    const refs = new Set();
    const add = value => { if (typeof value === 'string' && value) refs.add(value); };
    for (const card of cards) add(card.dataUrl);
    for (const message of messages) { add(message.imageUrl); add(message.stickerUrl); }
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
    const messages = await TP.db.all('messages');
    const hits = messages.filter(m => m.meta?.translation || m.meta?.translatedAt);
    if (!hits.length) { TP.ui.toast('没有 AI 翻译缓存', { type: 'default' }); return; }
    const ok = await TP.ui.dialog({ title: '清理 AI 翻译缓存？', message: `将清除 ${hits.length} 条消息的翻译结果，原文和聊天记录不会删除。`, confirmText: '清理缓存', danger: true });
    if (!ok) return;
    for (const message of hits) {
      delete message.meta.translation;
      delete message.meta.translatedAt;
      await TP.db.put('messages', message);
    }
    TP.ui.toast(`已清理 ${hits.length} 条翻译缓存`, { type: 'success' });
    TP.router.refresh();
  }

  async function resetChatBeautify() {
    const ok = await TP.ui.dialog({ title: '重置所有美化？', message: '所有角色的聊天气泡 CSS、聊天背景和自定义 CSS 会恢复初始状态。角色、聊天记录、字卡、朋友圈和论坛内容不会删除。', confirmText: '重置美化', danger: true });
    if (!ok) return;
    const contacts = await TP.db.all('contacts');
    for (const contact of contacts) {
      let changed = false;
      if (contact.chatBg) { delete contact.chatBg; changed = true; }
      if (contact.bubbleCss) { delete contact.bubbleCss; changed = true; }
      if (changed) await TP.db.put('contacts', contact);
    }
    await TP.theme.updateSettings({ customCss: '' });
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

  const styleNames = { solid: '实色', glass: '毛玻璃' };
  const themeNames = { system: '跟随系统', light: '日间', dark: '夜间' };

  /* ---------------- Settings home ---------------- */
  TP.screens.settings = {
    async render() {
      const [contacts, messages, unread, worldbookCount] = await Promise.all([
        TP.db.count('contacts'),
        TP.db.count('messages'),
        TP.db.all('messages').then(rows => rows.filter(m => m.sender === 'role' && !m.read).length),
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
            row({ label: '美化设置', sub: '显示模式、底部软件栏、软件图标、背景与自定义样式', icon: 'palette', color: 'violet', value: `${themeNames[s.theme] || '跟随系统'} · ${styleNames[s.statusStyle] || '毛玻璃'} · ${styleNames[s.iconStyle] || '毛玻璃'}`, attrs: 'data-nav="appearance"' }),
            row({ label: 'AI 设置', sub: `API、世界书与 AI 翻译 · ${worldbookCount} 条世界设定`, icon: 'sparkles', color: 'blue', value: aiValue, attrs: 'data-nav="ai"' }),
            row({ label: '功能概览', sub: '当前 Tart 网站全部功能一览', icon: 'compass', color: 'amber', attrs: 'data-nav="features"' }),
            row({ label: '使用指南', sub: '第一次来到这里，可以先看看', icon: 'help', color: 'teal', attrs: 'data-nav="guide"' })
          ])}

          ${group('数据', [
            row({ label: '查看存储', sub: `${contacts} 位角色 · ${messages} 条消息 · ${unread} 条未读`, icon: 'database', color: 'green', attrs: 'data-nav="storage"' }),
            row({ label: '导入 / 导出备份', sub: '把整个网站的数据打包带走，或从备份恢复', icon: 'download', color: 'rose', attrs: 'data-nav="backup"' })
          ])}

          ${group('锁屏与隐私', [
            row({ label: '锁屏', sub: s.lock?.enabled ? '进入网站时需要输入自定义密码' : '开启后，下次进入网站需要输入密码', icon: 'lock', color: 'blue', value: s.lock?.enabled ? '已开启' : '未开启', attrs: 'data-nav="lock"' }),
            row({ label: '通知', sub: '后台消息、系统通知与后台保活', icon: 'bell', color: 'amber', value: s.notify?.background ? '已开启' : '未开启', attrs: 'data-nav="notify"' }),
            row({ label: '隐私与安全', sub: '聊天数据本地保存，AI 只用于翻译与论坛网友', icon: 'shield', color: 'teal', attrs: 'data-action="privacy"' })
          ])}

          ${group('关于', [
            row({ label: 'Tart网站公告', icon: 'megaphone', color: 'amber', attrs: 'data-nav="announcement"', chevron: true }),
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
      const styles = [
        { k: 'solid', name: '实色', desc: '雾蓝实色，柔和清晰' },
        { k: 'glass', name: '毛玻璃', desc: '乳白磨砂，轻盈通透' }
      ];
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
            <p>显示模式点击后立即切换；底部软件栏、图标、背景与文字颜色在点击底部按钮后应用。</p>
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
            <h2 class="group-title">底部软件栏外观</h2>
            <div class="material-choice-grid" data-choice-group="status">
              ${styles.map(st => `<button class="material-choice ${s.statusStyle === st.k ? 'selected' : ''}" data-status-choice="${st.k}">
                <span class="status-preview status-${st.k}"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>${st.name}</strong><small>${st.desc}</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>`).join('')}
            </div>
            <p class="group-note">只作用于主屏幕底部的软件栏，毛玻璃材质使用全站统一配色。</p>
          </section>

          <section class="setting-group">
            <h2 class="group-title">软件图标外观</h2>
            <div class="material-choice-grid" data-choice-group="icons">
              ${styles.map(st => `<button class="material-choice ${s.iconStyle === st.k ? 'selected' : ''}" data-icon-choice="${st.k}">
                <span class="icon-preview icon-${st.k}"><i></i><i></i><i></i></span>
                <span class="material-copy"><strong>${st.name}</strong><small>${st.desc}</small></span>
                <span class="choice-check">${TP.icon('check', 12)}</span>
              </button>`).join('')}
            </div>
            <p class="group-note">同时作用于主屏幕与底部软件栏的图标。</p>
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
            <h2 class="group-title">自定义 CSS</h2>
            <div class="css-editor-card">
              <textarea id="customCss" spellcheck="false" placeholder="/* 例如：\n.app-icon { border-radius: 22px; }\n.home-greeting { letter-spacing: 1px; }\n*/">${esc(s.customCss || '')}</textarea>
              <div class="css-editor-actions">
                <span class="css-hint">仅作用于本机 · 点击下方按钮后应用</span>
                <button class="btn btn-ghost btn-sm" id="clearCss">清空</button>
              </div>
            </div>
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
        appWheelSide: TP.settings.appWheelSide === 'right' ? 'right' : 'left',
        statusStyle: TP.settings.statusStyle,
        iconStyle: TP.settings.iconStyle,
        wallpaper: TP.settings.wallpaper,
        lockWallpaper: TP.settings.lockWallpaper,
        customCss: TP.settings.customCss || ''
      };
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
      root.querySelectorAll('[data-status-choice]').forEach(btn => {
        btn.addEventListener('click', () => {
          draft.statusStyle = btn.dataset.statusChoice;
          select('[data-status-choice]', 'statusChoice', draft.statusStyle);
        });
      });
      root.querySelectorAll('[data-icon-choice]').forEach(btn => {
        btn.addEventListener('click', () => {
          draft.iconStyle = btn.dataset.iconChoice;
          select('[data-icon-choice]', 'iconChoice', draft.iconStyle);
        });
      });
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

      const cssInput = root.querySelector('#customCss');
      root.querySelector('#clearCss').addEventListener('click', () => { cssInput.value = ''; });
      root.querySelector('#saveAppearance').addEventListener('click', async () => {
        draft.customCss = cssInput.value;
        await TP.theme.updateSettings({
          theme: draft.theme,
          systemTextColor: draft.systemTextColor,
          appWheelSide: draft.appWheelSide,
          statusStyle: draft.statusStyle,
          iconStyle: draft.iconStyle,
          wallpaper: draft.wallpaper,
          lockWallpaper: draft.lockWallpaper,
          customCss: draft.customCss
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
              <p class="form-hint">${TP.icon('shield', 14)} ${supported ? '浏览器通知权限会在保存时请求。页面关闭后，本站不会在后台继续运行。' : '当前浏览器不支持系统通知，仅可使用后台保活。'}</p>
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
      const storeNames = ['contacts', 'messages', 'photos', 'music', 'moments', 'letters', 'cards', 'cardGroups', 'weibo', 'worldbook', 'stickers', 'divinations', 'netizens', 'groups'];
      const counts = {};
      const sizes = {};
      await Promise.all(storeNames.map(async name => {
        const rows = await TP.db.all(name);
        counts[name] = rows.length;
        sizes[name] = rows.reduce((sum, row) => {
          try {
            if (row.blob instanceof Blob) return sum + row.blob.size;
            if (row.dataUrl) return sum + row.dataUrl.length * 0.75;
            return sum + JSON.stringify(row).length * 2;
          } catch (_) { return sum; }
        }, 0);
      }));
      let estimate = { usage: 0, quota: 0 };
      try { estimate = await navigator.storage.estimate(); } catch (_) {}
      let persisted = false;
      try { persisted = await navigator.storage.persisted(); } catch (_) {}
      const usage = estimate.usage || Object.values(sizes).reduce((a, b) => a + b, 0);
      const quota = estimate.quota || 0;
      const percent = quota ? Math.min(100, (usage / quota) * 100) : 0;
      const labels = { contacts: '角色', messages: '消息', photos: '相册', music: '音乐', moments: '朋友圈', letters: '信件', cards: '字卡', cardGroups: '字卡分组', groups: '群聊', weibo: '论坛动态', worldbook: '世界书', stickers: '贴纸', divinations: '占卜记录', netizens: '论坛网友' };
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
              ${storeNames.map(name => `<div class="storage-line"><span>${labels[name]}</span><span>${counts[name]} 项</span><strong>${TP.util.bytes(sizes[name])}</strong></div>`).join('')}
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
        if (action) action();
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

  /* ---------------- Backup ---------------- */
  TP.screens.backup = {
    async render() {
      const html = `<div class="app-view backup-view">
        ${navbar('备份与恢复', { back: true })}
        <div class="screen-scroll">
          <section class="backup-hero">
            <div class="backup-art">${TP.icon('cloud', 34)}<i></i><i></i></div>
            <span class="eyebrow">PORTABLE MEMORY</span>
            <h2>把这里的一切，收进一个文件</h2>
            <p>导出为 .txt 备份（内容仍是完整 JSON），也可以直接保存到指定文件夹；导入支持选择单个文件或整个文件夹。聊天、角色档案、群聊、论坛、网友、世界书、信件、相册、音乐、字卡和设置都会被包含在内。</p>
            <p class="form-hint" id="backupModuleVersion">备份模块 v5 · 本机备份 / 粘贴恢复 / .txt 文件</p>
          </section>
          <div class="backup-actions">
            <button class="backup-action-card" id="backupLocalNow">
              <span class="backup-action-icon export">${TP.icon('database', 22)}</span>
              <span><strong>备份到本机</strong><small>不生成文件，直接保存在 App 内</small></span>
              ${TP.icon('chevron-right', 18)}
            </button>
            <button class="backup-action-card" id="exportBackup">
              <span class="backup-action-icon export">${TP.icon('download', 22)}</span>
              <span><strong>导出备份</strong><small>下载完整数据到本地</small></span>
              ${TP.icon('chevron-right', 18)}
            </button>
            <button class="backup-action-card" id="importBackup">
              <span class="backup-action-icon import">${TP.icon('upload', 22)}</span>
              <span><strong>导入备份</strong><small>选择 .txt / .json 备份恢复</small></span>
              ${TP.icon('chevron-right', 18)}
            </button>
            <button class="backup-action-card" id="importBackupFolder">
              <span class="backup-action-icon import">${TP.icon('folder', 22)}</span>
              <span><strong>从文件夹导入</strong><small>选择备份所在文件夹，自动读取 .txt / .json</small></span>
              ${TP.icon('chevron-right', 18)}
            </button>
            <button class="backup-action-card" id="importBackupPaste">
              <span class="backup-action-icon import">${TP.icon('copy', 22)}</span>
              <span><strong>粘贴备份内容</strong><small>文件无法选中时，用文本方式恢复</small></span>
              ${TP.icon('chevron-right', 18)}
            </button>
            <button class="backup-action-card" id="importBackupLocal">
              <span class="backup-action-icon import">${TP.icon('database', 22)}</span>
              <span><strong>从本机备份恢复</strong><small>恢复最近一次导出的备份，不需要选择文件</small></span>
              ${TP.icon('chevron-right', 18)}
            </button>
          </div>
          <section class="info-card">
            <h3>${TP.icon('shield', 18)} 关于备份</h3>
            <ul class="info-list">
              <li>备份文件默认不包含 API 密钥，避免密钥随文件泄露。</li>
              <li>音乐以 base64 形式写入备份，文件可能较大，请耐心等待。</li>
              <li>导入会覆盖当前全部数据，操作前请先导出一份现有备份。</li>
              <li>备份不会上传至任何服务器，下载与恢复都在本机完成。</li>
            </ul>
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      root.querySelector('#exportBackup').addEventListener('click', openExportSheet);
      root.querySelector('#backupLocalNow').addEventListener('click', backupToLocal);
      root.querySelector('#importBackup').addEventListener('click', importBackup);
      root.querySelector('#importBackupFolder').addEventListener('click', importBackupFolder);
      root.querySelector('#importBackupPaste').addEventListener('click', importBackupPaste);
      root.querySelector('#importBackupLocal').addEventListener('click', importBackupLocal);
    }
  };

  async function backupToLocal() {
    try {
      TP.ui.toast('正在生成本机备份…', { duration: 1500 });
      const result = await buildBackupFile(false, { light: true, noPhotos: true, textOnly: false });
      const saved = await TP.db.getMeta('lastBackup', null);
      if (!saved || !saved.blob) { TP.ui.toast('保存失败，请重试', { type: 'error' }); return; }
      TP.ui.toast(`已备份到本机：${saved.filename} · ${TP.util.bytes(saved.blob.size)}`, { type: 'success', duration: 4000 });
    } catch (err) {
      console.error(err);
      TP.ui.toast(err.message || '本机备份失败', { type: 'error' });
    }
  }

  function openExportSheet() {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const handle = TP.ui.sheet({
      title: '导出备份',
      subtitle: '备份文件只保存在你的设备上。',
      body: `<div class="form-stack">
        <label class="check-row"><input type="checkbox" id="backupIncludeKey"><span><strong>包含 API 密钥</strong><small>方便换设备后直接使用，但请妥善保管备份文件。</small></span></label>
        <label class="check-row"><input type="checkbox" id="backupToFolder"><span><strong>导出到指定文件夹</strong><small>电脑 Chrome / Edge 可直接选文件夹；手机通过系统分享面板保存到文件夹。</small></span></label>
        <label class="check-row"><input type="checkbox" id="backupLight" checked><span><strong>轻量备份（不含音乐）</strong><small>音乐会让备份涨到几百 MB 并导致手机内存不足，因此备份默认不包含音乐。</small></span></label>
        <label class="check-row"><input type="checkbox" id="backupNoPhotos" ${isMobile ? 'checked' : ''}><span><strong>不含相册照片</strong><small>恢复时本机现有相册不会被清空。</small></span></label>
        <label class="check-row"><input type="checkbox" id="backupTextOnly" ${isMobile ? 'checked' : ''}><span><strong>纯文字备份（手机推荐）</strong><small>不含聊天图片、字卡图片、角色头像等所有图片，备份通常只有几 MB，手机可正常导入；文字、角色档案、聊天记录、字卡文字、朋友圈、论坛和设置都会保留。</small></span></label>
        <div class="backup-stats" id="backupStats">正在统计……</div>
        <div class="backup-breakdown" id="backupBreakdown"></div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="doExport">生成并导出</button>`
    });
    Promise.all([TP.db.all('contacts'), TP.db.all('messages'), TP.db.all('music')]).then(([contacts, messages, music]) => {
      const el = handle.card.querySelector('#backupStats');
      if (el) el.innerHTML = `<span>${contacts.length} 位角色</span><span>${messages.length} 条消息</span><span>${music.length} 首音乐</span>`;
    });
    handle.card.querySelector('#backupNoPhotos')?.addEventListener('change', estimateBackupSize);
    estimateBackupSize();
    handle.card.querySelector('#doExport').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const wantFolder = handle.card.querySelector('#backupToFolder').checked;
      const includeKey = handle.card.querySelector('#backupIncludeKey').checked;
      const light = handle.card.querySelector('#backupLight').checked;
      const noPhotos = handle.card.querySelector('#backupNoPhotos').checked;
      const textOnly = handle.card.querySelector('#backupTextOnly').checked;
      btn.disabled = true;
      btn.textContent = '正在整理……';
      try {
        let dirHandle = null;
        if (wantFolder && typeof window.showDirectoryPicker === 'function') {
          try { dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' }); }
          catch (_) { dirHandle = null; }
        }
        const result = await buildBackupFile(includeKey, { light, noPhotos, textOnly });
        if (dirHandle) {
          const fileHandle = await dirHandle.getFileHandle(result.filename, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(result.blob);
          await writable.close();
          handle.close();
          TP.ui.toast('备份已保存到所选文件夹', { type: 'success' });
          return;
        }
        handle.close();
        openBackupSaveSheet(result, wantFolder && typeof window.showDirectoryPicker !== 'function');
      } catch (err) {
        console.error(err);
        TP.ui.toast(err.message || '导出失败', { type: 'error' });
        btn.disabled = false;
        btn.textContent = '生成并导出';
      }
    });
  }

  function openBackupSaveSheet(result, folderUnsupported = false) {
    const size = result.blob.size < 1024 * 1024
      ? `${(result.blob.size / 1024).toFixed(1)} KB`
      : `${(result.blob.size / 1024 / 1024).toFixed(1)} MB`;
    const fileUrl = URL.createObjectURL(result.blob);
    const handle = TP.ui.sheet({
      title: '备份已生成',
      subtitle: `文件：${result.filename} · ${size}`,
      body: `<div class="form-stack">
        <p class="form-hint">${TP.icon('folder', 14)} 点击「保存 / 分享到文件夹」后，在系统分享面板里选择「存储到文件」，即可选择手机里的任意文件夹保存。${folderUnsupported ? '<br><br>当前浏览器不支持直接选择文件夹，因此使用系统分享面板完成保存。' : ''}</p>
        <div id="backupFallback" hidden>
          <p class="form-hint">如果没有弹出保存面板，请直接点下面的链接，或复制备份内容保存到备忘录 / 文件。</p>
          <a class="btn btn-secondary" id="backupDirectLink" href="${escAttr(fileUrl)}" download="${escAttr(result.filename)}">直接打开 / 保存备份文件</a>
          <button class="btn btn-ghost" id="backupCopyText" style="margin-top:8px">复制备份内容</button>
        </div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-ghost" id="backupJustDownload">仅下载</button><button class="btn btn-primary" id="backupShareSave">保存 / 分享到文件夹</button>`
    });
    handle.card.querySelector('#backupShareSave').addEventListener('click', async () => {
      const res = await shareBackupFile(result);
      if (res.ok && res.method === 'share') {
        handle.close();
        TP.ui.toast('请选择保存位置', { type: 'success' });
        return;
      }
      const fallback = handle.card.querySelector('#backupFallback');
      if (fallback) fallback.hidden = false;
      TP.ui.toast('请使用下方链接保存备份', { type: 'default', duration: 3000 });
    });
    handle.card.querySelector('#backupJustDownload').addEventListener('click', () => {
      const fallback = handle.card.querySelector('#backupFallback');
      if (fallback) fallback.hidden = false;
      TP.ui.toast('如果没有下载，请点下方链接', { type: 'default' });
    });
    handle.card.querySelector('#backupCopyText')?.addEventListener('click', async () => {
      try {
        await TP.files.copyText(await result.blob.text());
        TP.ui.toast('备份内容已复制，可粘贴到备忘录保存', { type: 'success' });
      } catch (_) {
        TP.ui.toast('复制失败，请长按下方链接保存', { type: 'error' });
      }
    });
    const close = handle.close;
    handle.close = () => { URL.revokeObjectURL(fileUrl); close(); };
  }

  async function estimateBackupSize() {
    const el = document.querySelector('#backupBreakdown');
    if (!el) return;
    el.textContent = '正在统计各模块体积……';
    const stores = ['contacts', 'messages', 'photos', 'music', 'moments', 'letters', 'cards', 'cardGroups', 'stickers', 'divinations', 'weibo', 'worldbook', 'locks', 'netizens', 'groups'];
    const labels = { contacts: '角色', messages: '聊天消息', photos: '相册照片', music: '音乐', moments: '朋友圈', letters: '信件', cards: '字卡与表情包', cardGroups: '字卡分组', stickers: '贴纸', divinations: '占卜记录', weibo: '论坛动态', worldbook: '世界书', locks: '锁屏', netizens: '论坛网友', groups: '群聊' };
    const rows = [];
    for (const name of stores) {
      let size = 0;
      let count = 0;
      try {
        const all = await TP.db.all(name);
        count = all.length;
        size = all.reduce((sum, row) => {
          try {
            if (row.blob instanceof Blob) return sum + row.blob.size;
            if (row.dataUrl) return sum + row.dataUrl.length * 0.75;
            return sum + JSON.stringify(row).length * 2;
          } catch (_) { return sum; }
        }, 0);
      } catch (_) {}
      if (size > 0) rows.push({ name, label: labels[name] || name, size, count });
    }
    rows.sort((a, b) => b.size - a.size);
    const noPhotos = document.querySelector('#backupNoPhotos')?.checked;
    const textOnly = document.querySelector('#backupTextOnly')?.checked;
    const visible = rows.filter(r => !(noPhotos && r.name === 'photos') && r.name !== 'music');
    const total = visible.reduce((sum, r) => sum + (textOnly && r.name !== 'photos' ? Math.min(r.size, r.count * 200) : r.size), 0);
    el.innerHTML = `<span class="backup-size-row total"><span>预计备份大小</span><strong>${TP.util.bytes(total)}</strong></span>` +
      visible.map(r => `<span class="backup-size-row"><span>${r.label} · ${r.count} 项</span><strong>${TP.util.bytes(r.size)}</strong></span>`).join('');
  }

  function isImageSource(value) {
    if (typeof value !== 'string' || value.length < 200) return false;
    const v = value.trimStart();
    return v.startsWith('data:') || v.startsWith('blob:') || v.length > 4000;
  }

  function stripDeepImages(value, depth = 0) {
    if (depth > 8 || value == null) return value;
    if (typeof value === 'string') return isImageSource(value) ? '' : value;
    if (Array.isArray(value)) return value.map(item => stripDeepImages(item, depth + 1)).filter(item => item !== '');
    if (typeof value === 'object') {
      const out = {};
      for (const [key, val] of Object.entries(value)) {
        if (isImageSource(val)) { out[key] = ''; continue; }
        out[key] = stripDeepImages(val, depth + 1);
      }
      return out;
    }
    return value;
  }

  function stripRowImages(row) {
    if (!row || typeof row !== 'object') return row;
    const out = {};
    for (const [key, val] of Object.entries(row)) {
      if (isImageSource(val)) continue;
      if (Array.isArray(val)) { out[key] = val.filter(item => !isImageSource(item)).map(item => stripRowImages(item)); continue; }
      out[key] = val && typeof val === 'object' ? stripRowImages(val) : val;
    }
    return out;
  }

  function stripBackupImages(data) {
    for (const key of Object.keys(data)) {
      if (!Array.isArray(data[key])) continue;
      if (key === 'photos') continue;
      data[key] = data[key].map(row => stripRowImages(row));
    }
    if (data.settings) data.settings = stripRowImages(data.settings);
    if (data.momentsCover) data.momentsCover = null;
  }

  async function buildBackupFile(includeApiKey, options = {}) {
    let storeNames = ['contacts', 'messages', 'photos', 'moments', 'letters', 'cards', 'cardGroups', 'stickers', 'divinations', 'weibo', 'worldbook', 'locks', 'music', 'netizens', 'groups'];
    if (options.noPhotos) storeNames = storeNames.filter(name => name !== 'photos');
    const payload = {
      app: 'TartPhone',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {}
    };
    for (const name of storeNames) payload.data[name] = await TP.db.all(name);
    const groupById = new Map((payload.data.cardGroups || []).map(group => [group.id, group]));
    payload.data.cards = (payload.data.cards || []).map(card => {
      const group = groupById.get(card.groupId);
      return group ? { ...card, groupName: group.name, groupScope: group.scope, groupKind: group.kind, groupOwnerId: group.ownerId || '' } : card;
    });
    if (options.textOnly) stripBackupImages(payload.data);
    // 轻量备份：不把音乐 Blob 转 base64，避免几百 MB 字符串撑爆手机内存。
    if (options.light) {
      payload.data.music = [];
    } else {
      // 完整备份：音乐以 base64 写入，文件会很大。
      payload.data.music = await Promise.all(payload.data.music.map(async (track) => {
        const copy = { ...track };
        if (copy.blob instanceof Blob) copy.dataBase64 = await TP.files.blobToDataURL(copy.blob);
        delete copy.blob;
        return copy;
      }));
    }
    if (options.noPhotos) payload.data.photos = [];
    if (options.textOnly) payload.data.backupMode = 'text-only';
    else if (options.noPhotos) payload.data.backupMode = 'light-no-music-no-photos';
    else payload.data.backupMode = 'light-no-music';
    if (!payload.data.backupMode) payload.data.backupMode = 'full';
    const settings = JSON.parse(JSON.stringify(TP.settings));
    if (!includeApiKey && settings.api) settings.api.apiKey = '';
    payload.data.settings = options.textOnly ? stripRowImages(settings) : settings;
    payload.data.momentsCover = await TP.db.getMeta('momentsCover', null);
    if (options.textOnly && payload.data.momentsCover) payload.data.momentsCover = null;
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const filename = `tart-phone-backup-${stamp}.txt`;
    // 同时在 App 内部保留最近一次备份，文件选择器失效时仍可恢复。
    if (blob.size < 10 * 1024 * 1024) {
      try { await TP.db.setMeta('lastBackup', { filename, createdAt: Date.now(), blob }); } catch (_) {}
    }
    return { payload, blob, filename };
  }

  async function shareBackupFile(result) {
    const file = new File([result.blob], result.filename, { type: 'application/json' });
    // 不依赖 canShare：部分 iOS PWA 的 canShare 返回 false，但 share 仍可用。
    if (navigator.share) {
      try {
        await navigator.share({ files: [file], title: 'Tart 备份', text: '选择「存储到文件」保存备份' });
        return { ok: true, method: 'share' };
      } catch (err) {
        if (err && err.name === 'AbortError') return { ok: false, abort: true };
      }
    }
    try {
      TP.files.downloadBlob(result.blob, result.filename);
      return { ok: true, method: 'download' };
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  async function saveBackupToFolder(result) {
    if (typeof window.showDirectoryPicker !== 'function') return false;
    let dir;
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (_) { return false; }
    const fileHandle = await dir.getFileHandle(result.filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(result.blob);
    await writable.close();
    return true;
  }

  async function exportAllData(includeApiKey, dirHandle = null) {
    const result = await buildBackupFile(includeApiKey);
    if (dirHandle) {
      const fileHandle = await dirHandle.getFileHandle(result.filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(result.blob);
      await writable.close();
      return result.payload;
    }
    TP.files.downloadBlob(result.blob, result.filename);
    return result.payload;
  }

  async function importBackupLocal() {
    let saved = null;
    try { saved = await TP.db.getMeta('lastBackup', null); } catch (_) {}
    if (!saved || !saved.blob) {
      TP.ui.toast('还没有本机备份，请先导出一次备份', { type: 'error', duration: 4000 });
      return;
    }
    let parsed;
    try {
      const text = await saved.blob.text();
      parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch (_) {
      TP.ui.toast('本机备份已损坏，请重新导出', { type: 'error' });
      return;
    }
    await importBackup(parsed);
  }

  function importBackupPaste() {
    const handle = TP.ui.sheet({
      title: '粘贴备份内容',
      subtitle: '在文件 App 里打开备份，全选并复制，再粘贴到这里。',
      body: `<div class="form-stack">
        <label class="field"><span>备份 JSON 内容</span><textarea id="pastedBackupText" rows="9" placeholder="在这里长按粘贴备份内容……"></textarea></label>
        <button class="btn btn-secondary btn-sm" id="pasteFromClipboard">从剪贴板读取</button>
        <p class="form-hint">内容通常以 {"app":"TartPhone" 开头。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="importPastedBackup">导入</button>`
    });
    const area = handle.card.querySelector('#pastedBackupText');
    handle.card.querySelector('#pasteFromClipboard')?.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (!text) { TP.ui.toast('剪贴板是空的', { type: 'error' }); return; }
        area.value = text;
        TP.ui.toast('已读取剪贴板', { type: 'success' });
      } catch (_) {
        TP.ui.toast('无法读取剪贴板，请长按输入框手动粘贴', { type: 'error' });
      }
    });
    handle.card.querySelector('#importPastedBackup').addEventListener('click', async () => {
      const raw = area.value.trim();
      if (!raw) { TP.ui.toast('请先粘贴备份内容', { type: 'error' }); return; }
      let parsed;
      try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); }
      catch (_) { TP.ui.toast('内容不是完整的备份 JSON，可能没有复制全', { type: 'error', duration: 5000 }); return; }
      handle.close();
      await importBackup(parsed);
    });
  }

  async function importBackupFolder() {
    let candidates = [];
    if (typeof window.showDirectoryPicker === 'function') {
      let dir;
      try { dir = await window.showDirectoryPicker({ mode: 'read' }); } catch (_) { return; }
      try {
        for await (const entry of dir.values()) {
          if (entry.kind === 'file' && /\.(json|txt)$/i.test(entry.name)) candidates.push(entry);
        }
      } catch (err) {
        TP.ui.toast(err.message || '无法读取文件夹', { type: 'error' });
        return;
      }
    } else {
      // 手机浏览器 / Safari 的文件夹选择回退：使用 webkitdirectory 文件输入。
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = '';
      input.setAttribute('webkitdirectory', '');
      input.style.cssText = 'position:fixed;left:-9999px;opacity:0';
      document.body.appendChild(input);
      const files = await new Promise((resolve) => {
        input.addEventListener('change', () => resolve(Array.from(input.files || [])), { once: true });
        input.click();
        setTimeout(() => resolve([]), 120000);
      });
      input.remove();
      candidates = files.filter(file => /\.(json|txt)$/i.test(file.name));
    }
    if (!candidates.length) { TP.ui.toast('文件夹里没有 .txt / .json 备份文件', { type: 'error' }); return; }
    let entry = candidates[0];
    if (candidates.length > 1) {
      const value = await TP.ui.actionSheet({
        title: '选择要恢复的备份',
        options: candidates.slice(0, 20).map(file => ({ label: file.name, icon: 'file', value: file.name }))
      });
      entry = candidates.find(file => file.name === value);
      if (!entry) return;
    }
    try {
      const file = typeof entry.getFile === 'function' ? await entry.getFile() : entry;
      if (file.size > 80 * 1024 * 1024) {
        TP.ui.toast(`这个备份有 ${(file.size / 1024 / 1024).toFixed(0)} MB，手机无法读取。请改用刚导出的轻量备份（通常几 MB）`, { type: 'error', duration: 6000 });
        return;
      }
      const text = await file.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (_) {
        TP.ui.toast(`无法解析 ${file.name}（${(file.size / 1024 / 1024).toFixed(1)} MB），文件可能不完整`, { type: 'error', duration: 5000 });
        return;
      }
      await importBackup(data);
    } catch (err) {
      TP.ui.toast('无法读取这个备份文件', { type: 'error' });
    }
  }

  async function importBackup(presetParsed = null) {
    let parsed = presetParsed;
    if (!parsed) {
      const files = await TP.files.pickFiles({ accept: '' });
      if (!files[0]) return;
      const name = files[0].name || '';
      if (!/\.(json|txt)$/i.test(name) && files[0].type !== 'application/json' && files[0].type !== 'text/plain' && files[0].type !== '') {
        TP.ui.toast(`请选择 .json 备份文件（当前：${name}）`, { type: 'error', duration: 5000 });
        return;
      }
      if (files[0].size > 80 * 1024 * 1024) {
        TP.ui.toast(`这个备份有 ${(files[0].size / 1024 / 1024).toFixed(0)} MB，手机无法读取。请改用刚导出的轻量备份（通常几 MB）`, { type: 'error', duration: 6000 });
        return;
      }
      try {
        const file = files[0];
        const text = await file.text();
        try {
          parsed = JSON.parse(text.replace(/^\uFEFF/, '').trim());
        } catch (_) {
          TP.ui.toast(`无法解析 ${name}（${(file.size / 1024 / 1024).toFixed(1)} MB），请确认选中的是 Tart 备份文件`, { type: 'error', duration: 6000 });
          return;
        }
      } catch (err) {
        TP.ui.toast('读取备份文件失败，请重试', { type: 'error' });
        return;
      }
    }
    if (!parsed || parsed.app !== 'TartPhone' || !parsed.data) {
      const raw = parsed && typeof parsed === 'object' ? String(parsed.app || '') + '|' + (Array.isArray(parsed.data) ? 'array' : typeof parsed.data) : typeof parsed;
      TP.ui.toast(`这不是 Tart 的备份文件（${raw}）。请确认选择的是 tart-phone-backup 开头的备份文件`, { type: 'error', duration: 6000 });
      return;
    }
    if (parsed.data.backupMode) {
      const mode = parsed.data.backupMode;
      const textOnly = mode === 'text-only';
      const okLight = await TP.ui.dialog({
        title: textOnly ? '这是纯文字备份' : '这是轻量备份',
        message: textOnly
          ? '这份备份不包含音乐、相册照片和所有图片（聊天图片、表情包、角色头像）。恢复后文字、角色档案、聊天记录、字卡文字、朋友圈、论坛和设置会覆盖；本机现有音乐、相册和图片会保留。'
          : '这份备份不包含音乐文件，本机现有音乐与相册会保留，其他内容都会恢复。',
        confirmText: '继续恢复'
      });
      if (!okLight) return;
    }
    const counts = Object.entries(parsed.data).filter(([k, v]) => Array.isArray(v)).map(([k, v]) => `${k}: ${v.length}`).slice(0, 5).join(' · ');
    const ok = await TP.ui.dialog({
      title: '恢复这份备份？',
      message: `备份创建于 ${new Date(parsed.exportedAt || Date.now()).toLocaleString('zh-CN')}。当前数据将被完全覆盖。${counts ? `<br><small>${counts}</small>` : ''}`,
      confirmText: '覆盖并恢复',
      danger: true
    });
    if (!ok) return;
    const loading = TP.ui.modal(`<div class="loading-block"><span class="spinner"></span><h3>正在恢复字卡世界</h3><p>请不要关闭页面……</p></div>`, { type: 'center', dismissible: false });
    try {
      const skippedStores = new Set();
      if (parsed.data.backupMode?.includes('light-no-music')) skippedStores.add('music');
      if (parsed.data.backupMode?.includes('no-photos')) skippedStores.add('photos');
      if (parsed.data.backupMode === 'text-only') { skippedStores.add('music'); skippedStores.add('photos'); }
      const allStores = ['contacts', 'messages', 'photos', 'music', 'moments', 'letters', 'cards', 'cardGroups', 'stickers', 'divinations', 'weibo', 'worldbook', 'locks', 'netizens', 'groups'];
      const storesToClear = allStores.filter(name => !skippedStores.has(name));
      for (const name of storesToClear) await TP.db.clear(name);
      for (const name of allStores) {
        if (skippedStores.has(name)) continue;
        let rows = parsed.data[name] || [];
        if (name === 'music') {
          rows = rows.map(track => {
            const copy = { ...track };
            if (copy.dataBase64) {
              try { copy.blob = TP.files.dataURLToBlob(copy.dataBase64); } catch (_) {}
              delete copy.dataBase64;
            }
            return copy;
          }).filter(t => t.blob);
        }
        if (rows.length) await TP.db.bulkPut(name, rows);
      }
      // 恢复后立即关闭启动自动播种，避免重启时覆盖已恢复的数据。
      await TP.db.setMeta('seeded_v2', true);
      // 按备份中每张字卡自带的分组指令恢复分组，保证分组名与导出前一致。
      const restoredGroups = await TP.db.all('cardGroups');
      const restoredCards = await TP.db.all('cards');
      for (const card of restoredCards) {
        if (!card.groupName) continue;
        let group = restoredGroups.find(g => g.id === card.groupId)
          || restoredGroups.find(g => g.name === card.groupName && g.kind === (card.kind || 'text') && (card.scope === 'character' ? g.scope === 'character' && g.ownerId === (card.ownerId || '') : card.scope === 'user' ? g.scope === 'user' : g.scope === 'public'));
        if (!group) {
          group = {
            id: TP.util.uid('cardgroup'),
            scope: card.scope === 'character' ? 'character' : card.scope === 'user' ? 'user' : 'public',
            ownerId: card.scope === 'character' ? (card.ownerId || '') : '',
            kind: card.kind || 'text',
            name: card.groupName,
            createdAt: Date.now()
          };
          await TP.db.put('cardGroups', group);
          restoredGroups.push(group);
        }
        card.groupId = group.id;
        delete card.groupName;
        delete card.groupScope;
        delete card.groupKind;
        delete card.groupOwnerId;
        await TP.db.put('cards', card);
      }
      if (parsed.data.settings) {
        await TP.db.setMeta('settings', parsed.data.settings);
      }
      if (parsed.data.momentsCover) {
        await TP.db.setMeta('momentsCover', parsed.data.momentsCover);
      }
      await TP.db.setMeta('seeded_v2', true);
      loading.close();
      TP.ui.toast('恢复完成，正在重新打开…', { type: 'success' });
      setTimeout(() => location.reload(), 800);    } catch (err) {
      loading.close();
      console.error(err);
      TP.ui.toast(err.message || '恢复失败', { type: 'error' });
    }
  }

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
        ['设置与安全', '点击即生效的跟随系统 / 日间 / 夜间显示模式、系统文字颜色色板、底部软件栏与软件图标毛玻璃材质、主屏与锁屏自定义背景、自定义 CSS、4–8 位数字锁屏密码、通知与后台保活、系统通知、视频通话邀请通知、备份导入导出（仅 .json）与网站公告。'],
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
