(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  function previewOf(message) {
    if (!message) return '开始聊天吧';
    if (message.type === 'image') return '[图片]';
    if (message.type === 'sticker') return '[表情包]';
    if (message.type === 'survey') return '[问卷调查]';
    if (message.type === 'lock') return '[聊天锁定]';
    if (message.type === 'event') return `[系统] ${message.text || ''}`;
    return (message.text || '').replace(/\s+/g, ' ').slice(0, 34);
  }

  function shortTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return TP.util.formatTime(ts);
    if (now - ts < 86400000) return '昨天';
    if (now - ts < 86400000 * 7) return new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(d);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  TP.screens.contacts = {
    async render(params = {}) {
      const tab = ['chats', 'friends', 'moments'].includes(params.tab) ? params.tab : 'chats';
      const contacts = await TP.db.all('contacts');
      const groups = await TP.db.all('groups').catch(() => []);
      const messages = await TP.db.all('messages');
      const byContact = {};
      messages.forEach(m => {
        if (!byContact[m.contactId]) byContact[m.contactId] = [];
        byContact[m.contactId].push(m);
      });
      const unreadBy = {};
      Object.entries(byContact).forEach(([id, list]) => {
        unreadBy[id] = list.filter(m => m.sender === 'role' && !m.read).length;
      });
      contacts.forEach(c => {
        const list = (byContact[c.id] || []).sort((a, b) => a.createdAt - b.createdAt);
        c._last = list[list.length - 1] || null;
        c._unread = unreadBy[c.id] || 0;
      });
      groups.forEach(g => {
        const list = (byContact[g.id] || []).sort((a, b) => a.createdAt - b.createdAt);
        g._last = list[list.length - 1] || null;
        g._unread = unreadBy[g.id] || 0;
        g.isGroup = true;
      });
      const allChats = [...contacts, ...groups];
      const sortedChats = allChats.slice().sort((a, b) =>
        (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
        ((b._last?.createdAt || b.updatedAt || 0) - (a._last?.createdAt || a.updatedAt || 0))
      );
      const totalUnread = allChats.reduce((sum, c) => sum + (c._unread || 0), 0);
      const title = tab === 'chats' ? '聊天' : tab === 'friends' ? '加好友' : '朋友圈';
      const headerAction = tab === 'moments'
        ? `<button class="wx-nav-icon" id="wxComposeMoment" aria-label="发布朋友圈">${TP.icon('camera', 21)}</button>`
        : `<button class="wx-nav-icon" id="wxAddContact" aria-label="添加角色">${TP.icon('plus', 22)}</button>`;

      let bodyContent = '';
      if (tab === 'chats') {
        bodyContent = `<div class="wx-chat-page">
          <div class="wx-search-row"><div class="contacts-search">${TP.icon('search', 17)}<input id="wxChatSearch" placeholder="搜索聊天" autocomplete="off"></div></div>
          ${sortedChats.length ? `<div class="wx-chat-list" id="wxChatList">${sortedChats.map(c => `<button class="wx-chat-row" data-chat-id="${escAttr(c.id)}" ${c.isGroup ? 'data-group-chat="1"' : ''} data-search="${escAttr(((c.userRemark || c.name) + ' ' + (c._last?.text || '')).toLowerCase())}">
            <span class="wx-avatar-wrap">${TP.ui.avatar(c, 49)}${c._unread ? `<i class="wx-dot">${c._unread > 99 ? '99+' : c._unread}</i>` : ''}</span>
            <span class="wx-chat-copy">
              <span class="wx-chat-top"><strong>${esc(c.userRemark || c.name || '未命名角色')}${c.isGroup ? ' <em class="group-tag">群聊</em>' : ''}${c.pinned ? ` ${TP.icon('pin', 10)}` : ''}</strong><small>${esc(shortTime(c._last?.createdAt || c.updatedAt))}</small></span>
              <span class="wx-chat-preview">${esc(previewOf(c._last))}</span>
            </span>
          </button>`).join('')}</div>` : TP.ui.emptyState('message', '还没有聊天', '先去「加好友」认识一个角色，再回来聊天。', `<button class="btn btn-primary btn-sm" id="wxEmptyAdd">添加第一位角色</button>`)}
          <p class="wx-list-foot">${TP.icon('lock', 12)} 聊天内容只保存在本机</p>
        </div>`;
      } else if (tab === 'friends') {
        bodyContent = `<div class="wx-friend-page">
          <button class="wx-add-card" id="wxAddCard">
            <span class="wx-add-icon">${TP.icon('plus', 23)}</span>
            <span><strong>添加角色</strong><small>角色档案、聊天和论坛都会认识 TA</small></span>
            ${TP.icon('chevron-right', 17)}
          </button>
          <button class="wx-add-card group-create-card" id="wxCreateGroup">
            <span class="wx-add-icon group-add-icon">${TP.icon('users', 22)}</span>
            <span><strong>创建群聊</strong><small>邀请已有角色加入群聊</small></span>
            ${TP.icon('chevron-right', 17)}
          </button>
          <button class="wx-archive-link" id="wxOpenArchive">
            <span>${TP.icon('user', 18)} 角色档案</span>
            <span>填写性格、外貌与背景 ${TP.icon('chevron-right', 14)}</span>
          </button>
          <div class="wx-search-row"><div class="contacts-search">${TP.icon('search', 17)}<input id="wxFriendSearch" placeholder="搜索角色" autocomplete="off"></div></div>
          ${contacts.length ? `<div class="wx-friend-list" id="wxFriendList">${contacts.map(c => `<div class="wx-friend-row" data-friend-id="${escAttr(c.id)}" data-search="${escAttr(((c.userRemark || c.name) + ' ' + (c.relation || '')).toLowerCase())}">
            <button class="wx-friend-main" data-open-chat="${escAttr(c.id)}">
              ${TP.ui.avatar(c, 47)}
              <span class="wx-friend-copy"><strong>${esc(c.userRemark || c.name || '未命名角色')}</strong><small>${esc(c.relation || '朋友')}${c.personality ? ` · ${esc(c.personality.slice(0, 16))}` : ''}</small></span>
            </button>
            <button class="wx-friend-more" data-friend-more="${escAttr(c.id)}">${TP.icon('ellipsis', 18)}</button>
          </div>`).join('')}</div>` : TP.ui.emptyState('users', '通讯录还是空的', '添加角色之后，就可以和 TA 聊天、写朋友圈、逛论坛。', `<button class="btn btn-primary btn-sm" id="wxEmptyFriendAdd">添加角色</button>`)}
          <div id="wxFriendNoResult" class="no-search-result" hidden>${TP.icon('search', 22)}<p>没有找到匹配的角色</p></div>
          <p class="wx-list-foot">删除角色会同时删除相关聊天与动态</p>
        </div>`;
      } else {
        const rendered = TP.momentsTab ? await TP.momentsTab.render(params) : { html: TP.ui.emptyState('camera', '朋友圈暂不可用') };
        bodyContent = `<div class="wx-moments-page" id="wxMomentsPage">${rendered.html || ''}</div>`;
      }

      const html = `<div class="app-view contacts-app wx-app">
        <header class="wx-navbar">
          <button class="wx-back js-nav-back" aria-label="返回">${TP.icon('chevron-left', 26)}</button>
          <div class="wx-nav-title"><strong>${title}</strong><small>${tab === 'chats' ? (totalUnread ? `${totalUnread} 条未读` : '消息') : tab === 'friends' ? `${contacts.length} 位角色` : '朋友们的近况'}</small></div>
          <div class="wx-nav-actions">${headerAction}</div>
        </header>
        <div class="wx-body" id="wxBody">${bodyContent}</div>
        <nav class="wx-tabbar">
          <button class="wx-tab ${tab === 'chats' ? 'active' : ''}" data-wx-tab="chats">
            <span>${TP.icon('message', 21)}${totalUnread ? `<i>${totalUnread > 99 ? '99+' : totalUnread}</i>` : ''}</span>
            <small>聊天</small>
          </button>
          <button class="wx-tab ${tab === 'friends' ? 'active' : ''}" data-wx-tab="friends">
            <span>${TP.icon('users', 21)}</span><small>加好友</small>
          </button>
          <button class="wx-tab ${tab === 'moments' ? 'active' : ''}" data-wx-tab="moments">
            <span>${TP.icon('camera', 21)}</span><small>朋友圈</small>
          </button>
        </nav>
      </div>`;
      return { html };
    },
    async mount(root, params = {}, ctx) {
      const tab = ['chats', 'friends', 'moments'].includes(params.tab) ? params.tab : 'chats';
      const contacts = await TP.db.all('contacts');
      root.querySelectorAll('[data-wx-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (btn.dataset.wxTab === tab) return;
          TP.router.go({ name: 'contacts', params: { tab: btn.dataset.wxTab } }, { replace: true });
        });
      });
      const addContact = () => openContactEditor();
      root.querySelector('#wxAddContact')?.addEventListener('click', addContact);
      root.querySelector('#wxAddCard')?.addEventListener('click', addContact);
      root.querySelector('#wxEmptyAdd')?.addEventListener('click', () => TP.router.go({ name: 'contacts', params: { tab: 'friends' } }, { replace: true }));
      root.querySelector('#wxEmptyFriendAdd')?.addEventListener('click', addContact);
      root.querySelector('#wxOpenArchive')?.addEventListener('click', () => TP.router.go({ name: 'characters', params: {} }));
      root.querySelector('#wxCreateGroup')?.addEventListener('click', () => {
        if (TP.groups) TP.groups.openCreateGroup(() => TP.router.refresh());
      });
      root.querySelectorAll('[data-chat-id]').forEach(row => {
        row.addEventListener('click', () => {
          const route = row.dataset.groupChat ? { name: 'groupChat', params: { id: row.dataset.chatId } } : { name: 'chat', params: { id: row.dataset.chatId } };
          TP.router.go(route);
        });
      });
      root.querySelectorAll('[data-open-chat]').forEach(btn => {
        btn.addEventListener('click', () => TP.router.go({ name: 'chat', params: { id: btn.dataset.openChat } }));
      });

      function bindSearch(inputId, selector) {
        const input = root.querySelector(inputId);
        if (!input) return;
        input.addEventListener('input', () => {
          const q = input.value.trim().toLowerCase();
          root.querySelectorAll(selector).forEach(row => {
            row.hidden = !!q && !row.dataset.search.includes(q);
          });
          const visible = [...root.querySelectorAll(selector)].some(row => !row.hidden);
          const noResult = root.querySelector('#wxFriendNoResult');
          if (noResult) noResult.hidden = visible || !q;
        });
      }
      bindSearch('#wxChatSearch', '.wx-chat-row');
      bindSearch('#wxFriendSearch', '.wx-friend-row');

      root.querySelectorAll('[data-friend-more]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const contact = contacts.find(c => c.id === btn.dataset.friendMore);
          if (!contact) return;
          const value = await TP.ui.actionSheet({
            title: contact.name,
            options: [
              { label: '发消息', icon: 'message', value: 'chat' },
              { label: '查看角色档案', icon: 'user', value: 'archive' },
              { label: '论坛角色主页', icon: 'hash-round', value: 'forum' },
              { label: '查看朋友圈', icon: 'camera', value: 'moments' },
              { label: '编辑联系人资料', icon: 'edit', value: 'edit' },
              { label: '删除角色', icon: 'trash', value: 'delete', danger: true }
            ]
          });
          if (value === 'chat') TP.router.go({ name: 'chat', params: { id: contact.id } });
          if (value === 'archive') TP.router.go({ name: 'characters', params: { edit: contact.id } });
          if (value === 'forum') TP.router.go({ name: 'forumProfile', params: { id: contact.id } });
          if (value === 'moments') TP.router.go({ name: 'contacts', params: { tab: 'moments', author: contact.id } });
          if (value === 'edit') openContactEditor(contact);
          if (value === 'delete') await deleteContact(contact);
        });
      });

      if (tab === 'moments') {
        root.querySelector('#wxComposeMoment')?.addEventListener('click', () => {
          if (TP.momentsTab) TP.momentsTab.openComposer(contacts, () => TP.router.refresh());
        });
        if (TP.momentsTab) await TP.momentsTab.mount(root.querySelector('#wxMomentsPage'), params, ctx);
      }
    }
  };

  async function deleteContact(contact) {
    const ok = await TP.ui.dialog({
      title: `删除「${contact.name}」？`,
      message: '与 TA 相关的聊天记录、专属字卡、信件、朋友圈和论坛动态都会一并删除。这个操作不可撤销。',
      confirmText: '删除角色',
      danger: true
    });
    if (!ok) return;
    const [messages, moments, letters, locks, forum, cards, cardGroups] = await Promise.all([
      TP.db.getAllBy('messages', 'contactId', contact.id),
      TP.db.all('moments'),
      TP.db.all('letters'),
      TP.db.all('locks'),
      TP.db.all('weibo'),
      TP.db.all('cards'),
      TP.db.all('cardGroups')
    ]);
    await Promise.all(messages.map(m => TP.db.remove('messages', m.id)));
    await Promise.all(moments.filter(m => m.authorId === contact.id).map(m => TP.db.remove('moments', m.id)));
    await Promise.all(letters.filter(l => l.contactId === contact.id).map(l => TP.db.remove('letters', l.id)));
    await Promise.all(locks.filter(l => l.requesterId === contact.id || l.targetContactId === contact.id).map(l => TP.db.remove('locks', l.id)));
    await Promise.all(forum.filter(p => (p.authorType === 'contact' || !p.authorType) && p.authorId === contact.id).map(p => TP.db.remove('weibo', p.id)));
    await Promise.all(cards.filter(c => c.scope === 'character' && c.ownerId === contact.id).map(c => TP.db.remove('cards', c.id)));
    await Promise.all(cardGroups.filter(g => g.scope === 'character' && g.ownerId === contact.id).map(g => TP.db.remove('cardGroups', g.id)));
    await TP.db.remove('contacts', contact.id);
    TP.ui.toast(`${contact.name || '角色'} 已离开`, { type: 'success' });
    TP.router.refresh();
  }

  function openContactEditor(contact = null) {
    let avatar = contact ? contact.avatar : '';
    let chosenAvatar = !!contact;
    const base = contact || TP.seed.contactDefaults();
    const body = `<div class="form-stack contact-editor">
      <div class="avatar-editor">
        <button class="avatar-edit-wrap" id="contactAvatarBtn">
          <span id="contactAvatarPreview">${TP.ui.avatar(contact || { name: '新角色', avatar }, 78)}</span>
          <span>更换</span>
        </button>
        <div><strong>${contact ? '编辑角色' : '新的角色'}</strong><p class="muted">可以先加为好友，再在「角色档案」补充完整资料。</p></div>
      </div>
      <div class="field-row">
        <label class="field"><span>名字</span><input id="contactName" maxlength="20" placeholder="TA 的名字" value="${escAttr(contact ? contact.name : '')}"></label>
        <label class="field"><span>关系</span><input id="contactRelation" maxlength="12" placeholder="朋友 / 恋人 / 同事" value="${escAttr(contact ? contact.relation || '' : '朋友')}"></label>
      </div>
      <label class="field"><span>TA 对你的称呼</span><input id="contactNickname" maxlength="16" placeholder="例如：阿晚" value="${escAttr(contact ? contact.nicknameForUser || '' : '')}"></label>
      <label class="field"><span>你对 TA 的备注</span><input id="contactUserRemark" maxlength="20" placeholder="例如：小朋友 / 只属于你的称呼" value="${escAttr(contact ? contact.userRemark || '' : '')}"></label>
      <label class="field"><span>个性签名</span><input id="contactSignature" maxlength="60" placeholder="一句属于 TA 的话" value="${escAttr(contact ? contact.signature || '' : '')}"></label>
      <label class="field"><span>角色纪念日（可选）</span><input id="contactAnniversary" type="date" value="${escAttr(contact ? contact.anniversaryDate || '' : '')}"></label>
      <label class="toggle-row inline-toggle"><span><strong>置顶聊天</strong><small>在聊天列表中优先显示</small></span><span class="toggle"><input type="checkbox" id="contactPinned" ${contact && contact.pinned ? 'checked' : ''}><span class="toggle-track"></span></span></label>
      <button class="btn btn-secondary btn-block" id="contactOpenArchive">${TP.icon('user', 16)} 填写完整角色档案</button>
    </div>`;
    const handle = TP.ui.sheet({
      title: contact ? '编辑角色资料' : '添加角色',
      subtitle: contact ? '修改后的资料会立即生效。' : '给这个空白的世界，添第一个人。',
      body,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveContact">${contact ? '保存' : '添加好友'}</button>`
    });
    const nameInput = handle.card.querySelector('#contactName');
    const preview = handle.card.querySelector('#contactAvatarPreview');
    const refreshPreview = () => {
      if (!chosenAvatar && nameInput.value.trim()) {
        avatar = TP.art.avatar(nameInput.value.trim(), Math.floor(Math.random() * 8));
        preview.innerHTML = TP.ui.avatar({ name: nameInput.value.trim(), avatar }, 78);
      }
    };
    nameInput.addEventListener('input', TP.util.debounce(refreshPreview, 250));
    handle.card.querySelector('#contactAvatarBtn').addEventListener('click', async () => {
      const files = await TP.files.pickFiles({ accept: 'image/*' });
      if (!files[0]) return;
      try {
        avatar = await TP.files.compressImage(files[0], { max: 500, quality: 0.86 });
        chosenAvatar = true;
        preview.innerHTML = TP.ui.avatar({ name: nameInput.value.trim() || '新角色', avatar }, 78);
      } catch (err) { TP.ui.toast(err.message || '图片处理失败', { type: 'error' }); }
    });
    handle.card.querySelector('#contactOpenArchive').addEventListener('click', () => {
      handle.close();
      if (contact) {
        TP.router.go({ name: 'characters', params: { edit: contact.id } });
      } else {
        TP.ui.toast('先保存角色，再去角色档案补充资料', { duration: 2200 });
      }
    });
    handle.card.querySelector('#saveContact').addEventListener('click', async () => {
      const name = nameInput.value.trim();
      if (!name) { TP.ui.toast('请先给 TA 一个名字', { type: 'error' }); nameInput.focus(); return; }
      const isNew = !contact;
      const row = {
        ...base,
        ...(contact || {}),
        id: contact ? contact.id : base.id,
        name,
        avatar: avatar || TP.art.avatar(name, Math.floor(Math.random() * 8)),
        relation: handle.card.querySelector('#contactRelation').value.trim() || '朋友',
        nicknameForUser: handle.card.querySelector('#contactNickname').value.trim(),
        userRemark: handle.card.querySelector('#contactUserRemark').value.trim(),
        anniversaryDate: handle.card.querySelector('#contactAnniversary').value || '',
        signature: handle.card.querySelector('#contactSignature').value.trim(),
        pinned: handle.card.querySelector('#contactPinned').checked,
        behavior: contact ? contact.behavior : TP.seed.defaultBehavior(),
        forumChance: contact ? (contact.forumChance ?? 30) : 30,
        createdAt: contact ? contact.createdAt : Date.now(),
        updatedAt: Date.now()
      };
      if (!row.relationTone) row.relationTone = ['rose', 'blue', 'green', 'amber', 'violet', 'teal'][Math.floor(Math.random() * 6)];
      await TP.db.put('contacts', row);
      if (isNew && TP.cardlib) await TP.cardlib.ensureCharacterEmoji(row.id);
      handle.close();
      TP.ui.toast(isNew ? `${name} 已加入你的世界` : '角色资料已更新', { type: 'success' });
      TP.router.refresh();
    });
  }

  TP.contacts = { openEditor: openContactEditor, deleteContact };
})();
