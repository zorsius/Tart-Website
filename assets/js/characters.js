(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  async function pickAvatar() {
    const action = await TP.ui.actionSheet({
      title: '更换角色头像',
      options: [
        { label: '从相册选择', icon: 'photos', value: 'album' },
        { label: '使用本地图片', icon: 'file', value: 'file' }
      ]
    });
    if (action === 'album') return TP.ui.pickAlbumPhoto();
    if (action === 'file') {
      const files = await TP.files.pickFiles({ accept: 'image/*' });
      if (!files[0]) return null;
      try { return await TP.files.compressImage(files[0], { max: 500, quality: 0.86 }); }
      catch (err) { TP.ui.toast(err.message || '图片处理失败', { type: 'error' }); return null; }
    }
    return null;
  }

  TP.screens.characters = {
    async render(params = {}) {
      const contacts = (await TP.db.all('contacts')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const complete = contacts.filter(c => c.personality && c.appearance && c.background).length;
      const html = `<div class="app-view characters-view">
        ${TP.ui.navbar('角色档案', { back: true, right: `<button class="nav-text-btn" id="newCharacter">${TP.icon('plus', 17)} 新建</button>` })}
        <div class="screen-scroll characters-scroll">
          <section class="character-hero">
            <div class="character-hero-copy">
              <span class="eyebrow">CHARACTER ARCHIVE</span>
              <h1>把一个人写完整</h1>
              <p>姓名、性别、年龄、性格、外貌和背景故事，分开写下来。聊天与论坛都会认识同一个 TA。</p>
            </div>
            <div class="character-hero-stats"><strong>${contacts.length}</strong><span>个角色</span><small>${complete} 份完整档案</small></div>
            <span class="character-hero-orbit"></span>
          </section>
          ${contacts.length ? `<div class="character-grid">
            ${contacts.map(c => `<article class="character-card" data-character-id="${escAttr(c.id)}">
              <button class="character-card-main" data-edit-character="${escAttr(c.id)}">
                <span class="character-avatar-wrap">${TP.ui.avatar(c, 58)}<i class="${(c.personality || c.appearance || c.background) ? 'complete' : ''}"></i></span>
                <span class="character-card-copy">
                  <span class="character-name-line"><strong>${esc(c.name || '未命名角色')}</strong>${c.gender ? `<span>${esc(c.gender)}</span>` : ''}${c.age ? `<span>${esc(c.age)} 岁</span>` : ''}</span>
                  <span class="character-personality">${esc(c.personality || c.signature || '还没有写下性格与故事。')}</span>
                </span>
                ${TP.icon('chevron-right', 17)}
              </button>
              <div class="character-card-foot">
                <span>${TP.icon(c.background ? 'book' : 'pen', 13)} ${c.background ? '背景故事已填写' : '档案待完善'}</span>
                <button data-character-chat="${escAttr(c.id)}">去聊天</button>
              </div>
            </article>`).join('')}
          </div>` : TP.ui.emptyState('user', '还没有角色档案', '先写下第一个角色的姓名、年龄和故事。', `<button class="btn btn-primary btn-sm" id="emptyNewCharacter">新建角色档案</button>`)}
          <p class="characters-foot">${TP.icon('shield', 12)} 角色资料只保存在本机，可用于聊天与论坛</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root, params = {}, ctx) {
      const open = (contact = null) => openCharacterEditor(contact);
      root.querySelector('#newCharacter').addEventListener('click', () => open());
      root.querySelector('#emptyNewCharacter')?.addEventListener('click', () => open());
      root.querySelectorAll('[data-edit-character]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const contact = await TP.db.get('contacts', btn.dataset.editCharacter);
          if (contact) open(contact);
        });
      });
      root.querySelectorAll('[data-character-chat]').forEach(btn => {
        btn.addEventListener('click', () => TP.router.go({ name: 'chat', params: { id: btn.dataset.characterChat } }));
      });
      if (params.edit) {
        const contact = await TP.db.get('contacts', params.edit);
        if (contact) setTimeout(() => open(contact), 120);
      }
    }
  };

  async function openCharacterEditor(contact = null) {
    const isNew = !contact;
    const base = contact || TP.seed.contactDefaults({ relation: '朋友' });
    let avatar = base.avatar || null;
    const fields = `<div class="character-form">
      <div class="character-form-avatar">
        <button class="character-avatar-edit" id="characterAvatarBtn">${TP.ui.avatar({ ...base, avatar }, 82)}<span>${TP.icon('camera', 14)} 头像</span></button>
        <p>头像会同步到聊天、朋友圈和论坛。</p>
      </div>
      <div class="form-fields-grid">
        <label class="field"><span>姓名</span><input id="charName" maxlength="24" placeholder="角色的名字" value="${escAttr(base.name || '')}"></label>
        <label class="field"><span>性别</span><input id="charGender" maxlength="16" placeholder="例如：女 / 男 / 其他" value="${escAttr(base.gender || '')}"></label>
        <label class="field"><span>年龄</span><input id="charAge" maxlength="12" placeholder="例如：24" value="${escAttr(base.age || '')}"></label>
        <label class="field"><span>与你的关系</span><input id="charRelation" maxlength="20" placeholder="例如：朋友 / 恋人" value="${escAttr(base.relation || '朋友')}"></label>
      </div>
      <label class="field"><span>性格</span><textarea id="charPersonality" rows="4" maxlength="800" placeholder="TA 的性格、说话方式、在意的事情……">${esc(base.personality || '')}</textarea></label>
      <label class="field"><span>外貌</span><textarea id="charAppearance" rows="4" maxlength="800" placeholder="TA 的外貌、穿着、神态、习惯性的小动作……">${esc(base.appearance || '')}</textarea></label>
      <label class="field"><span>背景故事</span><textarea id="charBackground" rows="7" maxlength="2400" placeholder="TA 从哪里来，经历过什么，为什么会与你相遇……">${esc(base.background || '')}</textarea></label>
      <label class="field"><span>你对 TA 的备注（可选）</span><input id="charUserRemark" maxlength="20" placeholder="例如：只属于你的称呼" value="${escAttr(base.userRemark || '')}"></label>
      <label class="field"><span>角色纪念日（可选）</span><input id="charAnniversaryDate" type="date" value="${escAttr(base.anniversaryDate || '')}"></label>
    </div>`;
    const handle = TP.ui.sheet({
      title: isNew ? '新建角色档案' : '编辑角色档案',
      subtitle: isNew ? '先写下最重要的六件事。' : '修改会同步到聊天、朋友圈和论坛。',
      body: fields,
      footer: `${isNew ? '' : `<button class="btn btn-ghost danger-text" id="deleteCharacter">删除</button>`}<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveCharacter">保存档案</button>`
    });
    handle.card.querySelector('#characterAvatarBtn').addEventListener('click', async () => {
      const img = await pickAvatar();
      if (!img) return;
      avatar = img;
      handle.card.querySelector('#characterAvatarBtn').innerHTML = `${TP.ui.avatar({ ...base, avatar }, 82)}<span>${TP.icon('camera', 14)} 头像</span>`;
    });
    handle.card.querySelector('#deleteCharacter')?.addEventListener('click', async () => {
      handle.close();
      await TP.contacts.deleteContact(contact);
    });
    handle.card.querySelector('#saveCharacter').addEventListener('click', async () => {
      const saveBtn = handle.card.querySelector('#saveCharacter');
      if (saveBtn.disabled) return;
      const name = handle.card.querySelector('#charName').value.trim();
      if (!name) { TP.ui.toast('请先填写角色姓名', { type: 'error' }); return; }
      const personality = handle.card.querySelector('#charPersonality').value.trim();
      const appearance = handle.card.querySelector('#charAppearance').value.trim();
      const background = handle.card.querySelector('#charBackground').value.trim();
      const row = {
        ...base,
        ...(contact || {}),
        id: contact ? contact.id : base.id,
        name,
        gender: handle.card.querySelector('#charGender').value.trim(),
        age: handle.card.querySelector('#charAge').value.trim(),
        personality,
        appearance,
        background,
        relation: handle.card.querySelector('#charRelation').value.trim() || '朋友',
        userRemark: handle.card.querySelector('#charUserRemark').value.trim(),
        anniversaryDate: handle.card.querySelector('#charAnniversaryDate').value || '',
        avatar: avatar || TP.art.avatar(name, Math.floor(Math.random() * 8)),
        persona: [personality, appearance, background].filter(Boolean).join('\n'),
        signature: personality ? personality.slice(0, 36) : (base.signature || ''),
        forumChance: contact ? (contact.forumChance ?? 30) : 30,
        behavior: contact ? contact.behavior : TP.seed.defaultBehavior(),
        createdAt: contact ? contact.createdAt : Date.now(),
        updatedAt: Date.now()
      };
      saveBtn.disabled = true;
      try {
        await TP.db.put('contacts', row);
      } catch (err) {
        console.error('Character save failed:', err);
        saveBtn.disabled = false;
        TP.ui.toast(`保存失败：${err.message || '本地存储不可用'}`, { type: 'error', duration: 3600 });
        return;
      }
      handle.close();
      TP.ui.toast(isNew ? '角色档案已创建' : '角色档案已保存', { type: 'success' });
      TP.router.refresh();
      // This is only a cosmetic emoji card; never let it block or undo the save.
      if (isNew && TP.cardlib) {
        TP.cardlib.ensureCharacterEmoji(row.id).catch(err => console.warn('Emoji card skipped:', err));
      }
    });
  }

  TP.characters = { openEditor: openCharacterEditor, pickAvatar };
})();
