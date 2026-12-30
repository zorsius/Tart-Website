(function () {
  const TP = window.TP;
  const { esc, escAttr, uid, clamp, randomInt } = TP.util;

  const SYSTEM_EMOJI_GROUPS = [
    ['常用', TP.cardlib.SYSTEM_EMOJI.slice(0, 12)],
    ['心情', TP.cardlib.SYSTEM_EMOJI.slice(12)]
  ];
  let pendingGroupData = null;
  function groupInitialLimit() {
    if (document.documentElement.classList.contains('low-power')) return 18;
    return document.documentElement.classList.contains('ios-safe') ? 30 : 60;
  }

  function memberOf(group, members, id) {
    return members.find(m => m.id === id) || { id, name: '群成员', avatar: null };
  }

  function groupTime(ts) {
    return TP.util.chatTime ? TP.util.chatTime(ts) : TP.util.formatTime(ts);
  }

  function redpacketHTML(message) {
    const packet = message.meta?.redpacket || {};
    const claims = Array.isArray(packet.claims) ? packet.claims : [];
    const label = packet.type === 'exclusive' ? '专属红包' : '手气红包';
    const target = packet.targetName ? ` · 给 ${packet.targetName}` : '';
    const remaining = Number(packet.total || 0) - claims.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
    return `<div class="redpacket-bubble">
      <div class="transfer-bubble-top"><span class="transfer-bubble-icon">${TP.icon('gift', 20)}</span><strong>${esc(label)}${esc(target)}</strong><span class="transfer-bubble-status">${packet.done ? '已抢完' : '待领取'}</span></div>
      <div class="transfer-bubble-amount">${TP.money?.money?.(packet.total) || ''}</div>
      <div class="transfer-bubble-note">${esc(packet.note || '恭喜发财，大吉大利')}</div>
      ${claims.length ? `<div class="redpacket-claims">${claims.map(c => `<span>${esc(c.name)} ${TP.money?.money?.(c.amount) || ''}</span>`).join('')}</div>` : ''}
    </div>`;
  }

  function surveyHTML(message) {
    const meta = message.meta || {};
    const options = Array.isArray(meta.options) ? meta.options : [];
    const answers = Array.isArray(meta.answers) ? meta.answers : [];
    const answering = !!meta.answering || (!answers.length && Number(meta.answerDueAt) > Date.now());
    return `<div class="survey-popup-card"><div class="survey-popup">
      <strong>${TP.icon('survey', 14)} ${esc(meta.question || message.text || '群聊问卷')}</strong>
      ${options.length ? `<div class="survey-options">${options.map(option => `<span>${esc(option)}</span>`).join('')}</div>` : ''}
      <div class="survey-answer-area">${answering ? `<div class="survey-answering"><span class="survey-answering-dots"><i></i><i></i><i></i></span>正在回答中</div>` : answers.length ? `<strong class="survey-answer-title">群成员的回答</strong>${answers.map(answer => `<div class="survey-answer-row"><span></span><p><b>${esc(answer.name)}</b>：${esc(answer.answer)}</p></div>`).join('')}` : ''}</div>
    </div></div>`;
  }

  function quoteHTML(quote) {
    if (!quote) return '';
    return `<div class="bubble-quote"><span>${quote.sender === 'user' ? '你' : esc(quote.name || 'TA')}：</span>${esc(quote.text || '[消息]')}</div>`;
  }

  function originalHTML(message) {
    if (message.type === 'sticker') return message.stickerUrl ? `<img src="${escAttr(message.stickerUrl)}" alt="已撤回的表情包">` : `<span>${esc(message.stickerEmoji || '🫧')}</span>`;
    if (message.type === 'emoji') return `<span>${esc(message.text || '🫧')}</span>`;
    if (message.type === 'image' && message.imageUrl) return `<img src="${escAttr(message.imageUrl)}" alt="已撤回的图片">`;
    return `<span>${esc(message.text || '')}</span>`;
  }

  function groupThemeFlags(css) {
    const source = String(css || '');
    return source.includes('--kk-translation-inside') ? 'data-kk-translation-inside="1"' : '';
  }

  function forceGroupBubbleCss(css) {
    let source = TP.util.sanitizeBubbleCss(css).trim();
    if (source && !source.includes('{')) source = `.message { ${source} }`;
    const scoped = source.replace(/([^{}]+)\{/g, (match, selector) => {
      const sel = selector.trim();
      if (!sel || sel.startsWith('@') || sel.includes('#groupMessages')) return match;
      const parts = sel.split(',').map(part => `#groupMessages ${part.trim()}`).join(', ');
      return `${parts} {`;
    });
    return scoped.replace(/([a-zA-Z-]+)\s*:\s*([^;{}]+)(;|(?=}))/g, (match, prop, value, end) => {
      const val = value.trim();
      if (!val || /!important/i.test(val)) return match;
      return `${prop}: ${val} !important${end === ';' ? ';' : ''}`;
    });
  }

  function markMessageContinuation(container) {
    if (!container) return;
    let previous = null;
    container.querySelectorAll(':scope > .msg-row, :scope > .group-system-event, :scope > .system-line, :scope > .system-notice').forEach(node => {
      if (!node.classList.contains('msg-row')) { previous = null; return; }
      const sender = node.dataset.sender || '';
      const roleId = node.dataset.roleId || '';
      const same = previous && sender && previous.sender === sender && (sender !== 'role' || previous.roleId === roleId);
      node.classList.toggle('msg-continuation', !!same);
      previous = { sender, roleId };
    });
  }

  function messageHTML(message, group, members) {
    const mine = message.sender === 'user';
    const member = mine ? TP.settings.user : memberOf(group, members, message.roleId);
    const author = mine ? (TP.settings.user.name || '我') : (member.userRemark || message.roleName || member.name);
    if (message.sender === 'system') {
      return `<div class="group-system-event" data-mid="${escAttr(message.id)}">${esc(message.text || '')}</div>`;
    }
    if (message.recalled) {
      return `<details class="group-recalled" data-mid="${escAttr(message.id)}">
        <summary>${esc(author)} 已撤回此消息 <span>查看</span></summary>
        <div class="group-recalled-body">${originalHTML(message)}</div>
      </details>`;
    }
    let bubble = '';
    if (message.type === 'pat') {
      const senderName = mine ? '你' : author;
      const targetName = message.meta?.patTargetName || (mine ? '群成员' : '你');
      return `<div class="system-line pat-line" data-mid="${escAttr(message.id)}"><span>${esc(senderName)} 拍了拍 ${esc(targetName)}${message.text ? ` · ${esc(message.text)}` : ''}</span></div>`;
    }
    if (message.type === 'sticker') {
      bubble = `<div class="bubble bubble-sticker">${message.stickerUrl ? `<img src="${escAttr(message.stickerUrl)}" alt="表情包" loading="lazy" decoding="async">` : `<span>${esc(message.stickerEmoji || '🫧')}</span>`}</div>`;
    } else if (message.type === 'emoji') {
      bubble = `<div class="bubble bubble-emoji-alone">${esc(message.text || '🫧')}</div>`;
    } else if (message.type === 'image') {
      bubble = `<div class="bubble bubble-image"><img src="${escAttr(message.imageUrl || '')}" alt="照片" loading="lazy" decoding="async"></div>`;
    } else if (message.type === 'pat') {
      bubble = `<div class="bubble bubble-pat">${TP.icon('hand', 15)} ${esc(message.text || '轻轻拍了拍你')}</div>`;
    } else if (message.type === 'survey') {
      bubble = surveyHTML(message);
    } else if (message.type === 'redpacket') {
      bubble = redpacketHTML(message);
    } else {
      const translated = !mine && message.meta?.translation
        ? `<div class="bubble-translation"><span>译</span><p>${esc(message.meta.translation)}</p></div>`
        : '';
      bubble = `<div class="bubble">${quoteHTML(message.quote)}${esc(message.text || '')}${translated}</div>`;
    }
    bubble = bubble.replace('class="bubble', `class="bubble message ${mine ? 'message-sent' : 'message-received'}`);
    return `<div class="msg-row ${mine ? 'mine' : 'theirs'} ${message.type === 'sticker' ? 'sticker-row' : ''}" data-mid="${escAttr(message.id)}" data-sender="${escAttr(message.sender || '')}" data-role-id="${escAttr(message.roleId || '')}">
      ${TP.ui.avatar(mine ? TP.settings.user : member, 36, 'msg-avatar')}
      <div class="msg-stack">
        ${!mine ? `<span class="group-msg-author">${esc(author)}</span>` : ''}
        ${bubble}
      </div>
    </div>`;
  }

  async function putGroupMessage(group, payload) {
    const message = {
      id: uid('gm'), contactId: group.id, sender: payload.sender || 'user',
      type: payload.type || 'text', text: payload.text || '',
      imageUrl: payload.imageUrl || null, stickerUrl: payload.stickerUrl || null,
      stickerEmoji: payload.stickerEmoji || null, quote: payload.quote || null,
      meta: payload.meta || {}, roleId: payload.roleId || null,
      roleName: payload.roleName || null, roleAvatar: payload.roleAvatar || null,
      createdAt: Date.now(), read: payload.read !== undefined ? payload.read : true
    };
    await TP.db.put('messages', message);
    const activeGroup = TP.router.current?.name === 'groupChat' && TP.router.current?.params?.id === group.id && !document.hidden;
    if (message.sender === 'role' && !message.read && !activeGroup) {
      const freshGroup = await TP.db.get('groups', group.id).catch(() => null);
      if (freshGroup) {
        freshGroup.unreadCount = Math.max(0, Number(freshGroup.unreadCount) || 0) + 1;
        await TP.db.put('groups', freshGroup).catch(() => {});
      }
    }
    return message;
  }

  function trimGroupDom(root) {
    if (!document.documentElement.classList.contains('ios-safe')) return;
    // Keep complete history for small groups; only trim when the user has a
    // "load earlier" control to get older messages back.
    if (!root.querySelector('#groupLoadEarlier')) return;
    const list = root.querySelector('#groupMessages');
    const scroll = root.querySelector('#groupChatScroll');
    if (!list) return;
    const rows = Array.from(list.querySelectorAll('[data-mid]'));
    if (rows.length <= 140) return;
    const keepRows = document.documentElement.classList.contains('low-power') ? 50 : 80;
    const removeCount = rows.length - keepRows;
    const oldHeight = scroll ? scroll.scrollHeight : 0;
    for (let i = 0; i < removeCount; i++) {
      const row = rows[i];
      if (!row) continue;
      const prev = row.previousElementSibling;
      if (prev && prev.classList.contains('chat-time')) prev.remove();
      row.remove();
    }
    if (scroll) scroll.scrollTop = Math.max(0, scroll.scrollTop - (oldHeight - scroll.scrollHeight));
  }

  function appendMessage(root, message, group, members) {
    const list = root.querySelector('#groupMessages');
    if (!list) return;
    if (list.querySelector(`[data-mid="${message.id}"]`)) return;
    list.insertAdjacentHTML('beforeend', messageHTML(message, group, members));
    markMessageContinuation(list);
    const scroll = root.querySelector('#groupChatScroll');
    if (scroll) {
      scroll.scrollTop = scroll.scrollHeight;
      [0, 60, 180, 360, 700, 1100, 1600].forEach(delay => {
        setTimeout(() => {
          if (!scroll) return;
          scroll.scrollTop = scroll.scrollHeight;
          const list = root.querySelector('#groupMessages');
          if (list?.lastElementChild) list.lastElementChild.scrollIntoView({ block: 'end', behavior: 'auto' });
        }, delay);
      });
    }
    trimGroupDom(root);
  }

  function showTyping(root, visible) {
    const pill = root.querySelector('#groupTypingPill');
    if (pill) pill.hidden = !visible;
    if (visible) {
      const scroll = root.querySelector('#groupChatScroll');
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    }
  }

  async function pickGroupUserText(groupId) {
    const messages = await TP.db.recentMessages(groupId, document.documentElement.classList.contains('low-power') ? 100 : 400);
    const userTexts = messages.filter(m => m.sender === 'user' && m.type === 'text' && m.text);
    return userTexts.length ? userTexts[Math.floor(Math.random() * userTexts.length)] : null;
  }

  function scheduleGroupRecall(group, message, member) {
    const chance = clamp(member.behavior?.recallChance ?? 7, 0, 20);
    if (!chance || Math.random() * 100 >= chance) return;
    if (!['text', 'sticker', 'emoji', 'pat', 'image'].includes(message.type)) return;
    const delay = 1500 + Math.floor(Math.random() * 2700);
    setTimeout(async () => {
      try {
        const fresh = await TP.db.get('messages', message.id);
        if (!fresh || fresh.recalled) return;
        fresh.recalled = true;
        fresh.recalledAt = Date.now();
        await TP.db.put('messages', fresh);
        window.dispatchEvent(new CustomEvent('tp:group-message-updated', { detail: fresh }));
      } catch (_) {}
    }, delay);
  }

  async function groupReplies(group, members, userText, onMessage) {
    if (!members.length) return;
    // 每条用户消息随机抽取一位或多位群角色回复。
    const shuffled = members.slice().sort(() => Math.random() - 0.5);
    const maxResponders = Math.min(shuffled.length, 4);
    const replyCount = shuffled.length === 1
      ? 1
      : (Math.random() < 0.55 ? 1 : randomInt(2, maxResponders));
    const responders = shuffled.slice(0, replyCount);
    const cards = await TP.db.replyCards(null, document.documentElement.classList.contains('low-power') ? 20 : 40);
    const history = (await TP.db.recentMessages(group.id, document.documentElement.classList.contains('low-power') ? 40 : 80))
      .filter(m => ['user', 'role'].includes(m.sender) && m.type === 'text' && m.text);
    let sent = 0;
    let missing = false;
    for (const member of responders) {
      const b = member.behavior || {};
      // 已读不回：与单聊同一开关、同一概率。
      if (b.readNoReply && Math.random() * 100 < clamp(b.readNoReplyChance ?? 2, 1, 5)) {
        const notice = await putGroupMessage(group, {
          sender: 'system', type: 'event', text: `【${member.userRemark || member.name}已读不回】`, read: true
        });
        if (onMessage) onMessage(notice);
        continue;
      }
      const textCards = TP.cardlib.replyCards(cards, member.id, ['text', 'note']);
      const otherCards = TP.cardlib.replyCards(cards, member.id, ['sticker', 'emoji', 'pat']);
      let payload = null;
      if (textCards.length && (Math.random() * 100 < clamp(b.textChance ?? 90, 10, 100) || !otherCards.length)) {
        const card = textCards[Math.floor(Math.random() * textCards.length)];
        payload = TP.cardlib.messagePayload(card);
      } else if (otherCards.length) {
        const card = otherCards[Math.floor(Math.random() * otherCards.length)];
        payload = TP.cardlib.messagePayload(card);
      } else if (textCards.length) {
        const card = textCards[Math.floor(Math.random() * textCards.length)];
        payload = TP.cardlib.messagePayload(card);
      }
      if (!payload) { missing = true; continue; }
      // 群聊引用：随机引用用户或另一位群成员最近说过的话。
      if (payload.type === 'text' && history.length && Math.random() * 100 < clamp(b.quoteChance ?? 30, 10, 100)) {
        const candidates = history.filter(m => m.sender === 'user' || (m.sender === 'role' && m.roleId !== member.id));
        if (candidates.length) {
          const quoted = candidates[Math.floor(Math.random() * candidates.length)];
          payload.quote = {
            sender: quoted.sender,
            text: quoted.text,
            name: quoted.sender === 'user' ? (TP.settings.user.name || '你') : (quoted.roleName || '群成员')
          };
        }
      }
      const delayMin = clamp(Number(group.replyDelayMin ?? 1), 1, 30);
      const delayMax = Math.max(delayMin, clamp(Number(group.replyDelayMax ?? 3), 1, 30));
      await new Promise(r => setTimeout(r, randomInt(delayMin * 1000, delayMax * 1000)));
      const message = await putGroupMessage(group, {
        sender: 'role', roleId: member.id, roleName: member.name,
        roleAvatar: member.avatar || null, ...payload, read: false
      });
      if (onMessage) onMessage(message);
      sent++;
      scheduleGroupRecall(group, message, member);
      if (TP.notify) TP.notify.onRoleMessage(member, message);

      // 表情包 / 拍一拍 / emoji 的额外发送概率沿用角色行为管理。
      if (Math.random() * 100 < clamp(b.stickerChance ?? 25, 10, 50)) {
        const stickers = TP.cardlib.replyCards(cards, member.id, ['sticker']);
        if (stickers.length) {
          await new Promise(r => setTimeout(r, 300 + Math.random() * 600));
          const card = stickers[Math.floor(Math.random() * stickers.length)];
          const extra = await putGroupMessage(group, {
            sender: 'role', roleId: member.id, roleName: member.name,
            roleAvatar: member.avatar || null, ...TP.cardlib.messagePayload(card), read: false
          });
          if (onMessage) onMessage(extra);
          scheduleGroupRecall(group, extra, member);
        }
      }
      if (Math.random() * 100 < clamp(b.patChance ?? 15, 10, 30)) {
        const pats = TP.cardlib.replyCards(cards, member.id, ['pat']);
        if (pats.length) {
          await new Promise(r => setTimeout(r, 250 + Math.random() * 500));
          const card = pats[Math.floor(Math.random() * pats.length)];
          const extra = await putGroupMessage(group, {
            sender: 'system', type: 'event',
            text: `${member.userRemark || member.name} 拍了拍你 · ${card.front || '轻轻拍了拍你'}`,
            meta: { patFromRole: true, patTargetName: '你' }, read: true
          });
          if (onMessage) onMessage(extra);
        }
      }
      if (Math.random() * 100 < clamp(b.emojiAloneChance ?? 12, 10, 20)) {
        const emojis = TP.cardlib.replyCards(cards, member.id, ['emoji']);
        if (emojis.length) {
          await new Promise(r => setTimeout(r, 220 + Math.random() * 500));
          const card = emojis[Math.floor(Math.random() * emojis.length)];
          const extra = await putGroupMessage(group, {
            sender: 'role', roleId: member.id, roleName: member.name,
            roleAvatar: member.avatar || null, ...TP.cardlib.messagePayload(card), read: false
          });
          if (onMessage) onMessage(extra);
          scheduleGroupRecall(group, extra, member);
        }
      }

      // 拾取用户说过的话：与单聊同一开关、同一概率。
      if (b.chatPickup && Math.random() * 100 < clamp(b.chatPickupChance ?? 8, 1, 20)) {
        const stolen = await pickGroupUserText(group.id);
        if (stolen) {
          await new Promise(r => setTimeout(r, 500 + Math.random() * 700));
          const notice = await putGroupMessage(group, {
            sender: 'system', type: 'event',
            text: `【拾取】${member.userRemark || member.name}拾取了你刚才说过的一句话。`,
            meta: { pickedNotice: true, originalMessageId: stolen.id }, read: true
          });
          if (onMessage) onMessage(notice);
          const picked = await putGroupMessage(group, {
            sender: 'role', roleId: member.id, roleName: member.name,
            roleAvatar: member.avatar || null, type: 'text', text: stolen.text,
            meta: { pickedFromUser: true, originalMessageId: stolen.id }, read: false
          });
          if (onMessage) onMessage(picked);
          sent++;
          scheduleGroupRecall(group, picked, member);
        }
      }
    }
    if (!sent && missing) {
      const member = members[0];
      const message = await putGroupMessage(group, {
        sender: 'role', roleId: member.id, roleName: member.name,
        roleAvatar: member.avatar || null, type: 'text',
        text: TP.cardlib.CARD_MISSING_HINT, meta: { cardMissing: true }, read: false
      });
      if (onMessage) onMessage(message);
    }
  }

  async function openGroupComposerColor(group, onDone) {
    const presets = ['#121216', '#4f4f59', '#0a84ff', '#c56f8d', '#3f9c6b', '#8a5cf6'];
    let chosen = group.composerColor || null;
    const handle = TP.ui.sheet({
      title: '输入栏文字颜色',
      subtitle: '只作用于这个群聊的底部输入栏，不影响 + 号里的功能。',
      body: `<div class="form-stack">
        <div class="composer-color-preview" id="groupComposerPreview" style="--composer-color:${chosen || '#121216'}">
          <span class="composer-preview-tool">${TP.icon('smile', 20)}</span>
          <span class="composer-preview-input">发消息到群聊…</span>
          <span class="composer-preview-tool">${TP.icon('plus', 20)}</span>
        </div>
        <label class="field"><span>色盘选择</span><input type="color" id="groupComposerPicker" value="${chosen || '#121216'}"></label>
        <div class="composer-color-presets">${presets.map(color => `<button type="button" class="composer-color-dot ${chosen === color ? 'selected' : ''}" data-group-composer-color="${color}" style="--swatch:${color}" aria-label="${color}"></button>`).join('')}</div>
        <p class="form-hint">${TP.icon('palette', 14)} 输入文字、表情按钮和 + 按钮会使用这个颜色；只保存在本机。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-ghost danger-text" id="clearGroupComposerColor">恢复默认</button><button class="btn btn-primary" id="saveGroupComposerColor">保存并应用</button>`
    });
    const preview = handle.card.querySelector('#groupComposerPreview');
    const picker = handle.card.querySelector('#groupComposerPicker');
    const applyPreview = (color) => {
      chosen = color || null;
      preview.style.setProperty('--composer-color', color || '#121216');
      picker.value = color || '#121216';
      handle.card.querySelectorAll('[data-group-composer-color]').forEach(btn => btn.classList.toggle('selected', btn.dataset.groupComposerColor === color));
    };
    picker.addEventListener('input', () => applyPreview(picker.value));
    handle.card.querySelectorAll('[data-group-composer-color]').forEach(btn => btn.addEventListener('click', () => applyPreview(btn.dataset.groupComposerColor)));
    const persist = async (color) => {
      group.composerColor = color || null;
      group.updatedAt = Date.now();
      await TP.db.put('groups', group);
      const wrap = document.querySelector('.group-composer');
      if (wrap) {
        if (color) wrap.style.setProperty('--composer-color', color);
        else wrap.style.removeProperty('--composer-color');
      }
      handle.close();
      TP.ui.toast(color ? '群聊输入栏文字颜色已应用' : '已恢复默认输入栏颜色', { type: 'success' });
      if (onDone) onDone();
    };
    handle.card.querySelector('#saveGroupComposerColor').addEventListener('click', () => persist(chosen));
    handle.card.querySelector('#clearGroupComposerColor').addEventListener('click', () => persist(null));
  }

  async function openGroupInvite(group, members, onDone) {
    const contacts = await TP.db.all('contacts');
    const existing = new Set((group.memberIds || []).concat(members.map(m => m.id)));
    const candidates = contacts.filter(c => !existing.has(c.id));
    if (!candidates.length) { TP.ui.toast('所有角色都已经在群里了', { type: 'default' }); return; }
    const handle = TP.ui.sheet({
      title: '邀请角色进群',
      subtitle: '选择还没有进群的角色。',
      body: `<div class="form-stack"><div class="group-invite-list">${candidates.map(c => `<label class="group-invite-row"><span>${TP.ui.avatar(c, 38)}<strong>${esc(c.userRemark || c.name)}</strong><small>${esc(c.relation || '角色')}</small></span><input type="checkbox" value="${escAttr(c.id)}"></label>`).join('')}</div></div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="confirmGroupInvite">邀请进群</button>`
    });
    handle.card.querySelector('#confirmGroupInvite').addEventListener('click', async () => {
      const ids = Array.from(handle.card.querySelectorAll('.group-invite-row input:checked')).map(input => input.value);
      if (!ids.length) { TP.ui.toast('请至少选择一位角色', { type: 'error' }); return; }
      const fresh = await TP.db.get('groups', group.id) || group;
      fresh.memberIds = Array.from(new Set([...(fresh.memberIds || []), ...ids]));
      await TP.db.put('groups', fresh);
      handle.close();
      TP.ui.toast(`已邀请 ${ids.length} 位角色进群`, { type: 'success' });
      if (onDone) onDone();
    });
  }

  async function openGroupEdit(group, members, onDone) {
    let avatar = group.avatar || null;
    const handle = TP.ui.sheet({
      title: '编辑群聊资料',
      subtitle: `${members.length} 位角色`,
      body: `<div class="form-stack">
        <div class="group-edit-avatar"><span id="groupEditAvatarPreview">${avatar ? `<img src="${escAttr(avatar)}" alt="群头像">` : TP.icon('users', 28)}</span><button class="btn btn-secondary btn-sm" id="groupPickAvatar">${TP.icon('image', 15)} 更换群头像</button></div>
        <label class="field"><span>群聊名称</span><input id="groupEditName" maxlength="30" value="${escAttr(group.name || '')}"></label>
        <label class="field"><span>群公告</span><textarea id="groupEditAnnouncement" rows="5" maxlength="500" placeholder="写一条群公告……">${esc(group.announcement || '')}</textarea></label>
        <label class="field"><span>群聊角色回复时长（秒）</span><div class="behavior-dual">
          <label><span>最短</span><input type="number" id="groupReplyDelayMin" min="1" max="30" value="${clamp(Number(group.replyDelayMin ?? 1), 1, 30)}"></label>
          <label><span>最长</span><input type="number" id="groupReplyDelayMax" min="1" max="30" value="${clamp(Number(group.replyDelayMax ?? 3), 1, 30)}"></label>
        </div></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveGroupEdit">保存</button>`
    });
    handle.card.querySelector('#groupPickAvatar').addEventListener('click', async () => {
      const files = await TP.files.pickFiles({ accept: 'image/*' });
      if (!files[0]) return;
      try {
        avatar = await TP.files.compressImage(files[0], { max: 500, quality: 0.86 });
        handle.card.querySelector('#groupEditAvatarPreview').innerHTML = `<img src="${escAttr(avatar)}" alt="群头像">`;
      } catch (_) { TP.ui.toast('头像读取失败', { type: 'error' }); }
    });
    handle.card.querySelector('#saveGroupEdit').addEventListener('click', async () => {
      group.name = handle.card.querySelector('#groupEditName').value.trim() || group.name;
      group.announcement = handle.card.querySelector('#groupEditAnnouncement').value.trim();
      group.replyDelayMin = clamp(Number(handle.card.querySelector('#groupReplyDelayMin').value) || 1, 1, 30);
      group.replyDelayMax = Math.max(group.replyDelayMin, clamp(Number(handle.card.querySelector('#groupReplyDelayMax').value) || 3, 1, 30));
      if (avatar) group.avatar = avatar;
      group.updatedAt = Date.now();
      await TP.db.put('groups', group);
      handle.close();
      TP.ui.toast('群聊资料已保存', { type: 'success' });
      if (onDone) onDone();
    });
  }

  async function openGroupBackground(group, onDone) {
    let value = group.chatBg || null;
    const handle = TP.ui.sheet({
      title: '群聊背景',
      subtitle: '只作用于这个群聊',
      body: `<div class="form-stack">
        <div class="chat-bg-preview" id="groupBgPreview" style="${value ? `background-image:url('${escAttr(value)}')` : ''}">${value ? '' : '<span>默认浅灰背景</span>'}</div>
        <button class="btn btn-secondary btn-sm" id="groupBgPick">${TP.icon('image', 15)} 从相册 / 本地选择</button>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-ghost danger-text" id="clearGroupBg">恢复默认</button><button class="btn btn-primary" id="saveGroupBg">保存</button>`
    });
    handle.card.querySelector('#groupBgPick').addEventListener('click', async () => {
      const files = await TP.files.pickFiles({ accept: 'image/*' });
      if (!files[0]) return;
      try {
        value = await TP.files.compressImage(files[0], { max: 1600, quality: 0.86 });
        const preview = handle.card.querySelector('#groupBgPreview');
        preview.style.backgroundImage = `url('${value}')`;
        preview.innerHTML = '';
      } catch (_) { TP.ui.toast('背景读取失败', { type: 'error' }); }
    });
    const applyGroupBg = async (next) => {
      group.chatBg = next;
      group.updatedAt = Date.now();
      await TP.db.put('groups', group);
      const view = document.querySelector('.group-chat-view');
      if (view) {
        if (next) view.style.setProperty('--chat-bg-image', `url("${next}")`);
        else view.style.removeProperty('--chat-bg-image');
      }
      handle.close();
      if (onDone) onDone();
    };
    handle.card.querySelector('#clearGroupBg').addEventListener('click', () => applyGroupBg(null));
    handle.card.querySelector('#saveGroupBg').addEventListener('click', () => applyGroupBg(value));
  }

  async function openGroupBubbleCss(group, onDone) {
    const handle = TP.ui.sheet({
      title: '群聊气泡 CSS',
      subtitle: '只作用于这个群聊',
      body: `<div class="form-stack">
        <label class="field"><span>CSS 指令</span><textarea id="groupBubbleCss" rows="9" spellcheck="false" placeholder="/* 例如：\n.bubble { border-radius: 16px; }\n.message.message-sent { background: #95ec69; color: #111; }\n*/">${esc(group.bubbleCss || '')}</textarea></label>
        <p class="form-hint">${TP.icon('shield', 14)} 留空保存可恢复默认气泡；也可以只粘贴属性。</p>
        <div class="bubble-css-preview"><span class="bubble message message-received bc-preview-role">对方气泡</span><span class="bubble message message-sent bc-preview-me">我的气泡</span></div>
        <style id="groupBubbleCssPreview"></style>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveGroupBubbleCss">保存</button>`
    });
    const previewStyle = handle.card.querySelector('#groupBubbleCssPreview');
    const syncPreview = () => {
      previewStyle.textContent = forceGroupBubbleCss(handle.card.querySelector('#groupBubbleCss').value).replace(/#groupMessages/g, '.bubble-css-preview');
    };
    handle.card.querySelector('#groupBubbleCss').addEventListener('input', syncPreview);
    syncPreview();
    handle.card.querySelector('#saveGroupBubbleCss').addEventListener('click', async () => {
      const css = handle.card.querySelector('#groupBubbleCss').value.trim();
      group.bubbleCss = css || null;
      group.updatedAt = Date.now();
      await TP.db.put('groups', group);
      let styleEl = document.getElementById('groupBubbleCustomCss');
      if (css) {
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = 'groupBubbleCustomCss';
          document.querySelector('.group-chat-view')?.appendChild(styleEl);
        }
        styleEl.textContent = forceGroupBubbleCss(css);
      } else if (styleEl) {
        styleEl.remove();
      }
      // Clearing custom CSS must restore the active chat skin's own bubbles.
      // Toggle the class on the live view immediately, then let the route
      // refresh re-render with the same state (no custom-bubble class).
      const view = document.querySelector('.group-chat-view');
      if (view) {
        view.classList.toggle('has-custom-bubble', !!css);
        view.classList.toggle('no-custom-bubble', !css);
      }
      handle.close();
      if (onDone) onDone();
    });
  }

  async function openGroupRedPacket(group, members, onSent) {
    if (!TP.money) { TP.ui.toast('钱包尚未加载', { type: 'error' }); return; }
    if (!members.length) { TP.ui.toast('群里还没有成员', { type: 'error' }); return; }
    const wallet = await TP.money.getWallet();
    const handle = TP.ui.sheet({
      title: '群聊红包',
      subtitle: `钱包余额 ${TP.money.money(wallet.balance)}`,
      body: `<div class="form-stack">
        <label class="field"><span>红包类型</span><select id="redPacketType">
          <option value="lucky">抢手气红包</option><option value="exclusive">专属红包</option>
        </select></label>
        <label class="field"><span>总金额（元）</span><input id="redPacketAmount" type="number" min="1" max="999999" placeholder="输入金额"></label>
        <label class="field" id="redPacketTargetWrap" hidden><span>专属给谁</span><select id="redPacketTarget">${members.map(m => `<option value="${escAttr(m.id)}">${esc(m.userRemark || m.name)}</option>`).join('')}</select></label>
        <label class="field"><span>备注</span><input id="redPacketNote" maxlength="30" placeholder="恭喜发财"></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="sendRedPacket">发红包</button>`
    });
    const typeSel = handle.card.querySelector('#redPacketType');
    typeSel.addEventListener('change', () => { handle.card.querySelector('#redPacketTargetWrap').hidden = typeSel.value !== 'exclusive'; });
    handle.card.querySelector('#sendRedPacket').addEventListener('click', async () => {
      const amount = Math.round(Number(handle.card.querySelector('#redPacketAmount').value));
      if (!amount || amount < 1) { TP.ui.toast('请输入正确金额', { type: 'error' }); return; }
      const type = typeSel.value;
      const targetId = type === 'exclusive' ? handle.card.querySelector('#redPacketTarget').value : null;
      const target = members.find(m => m.id === targetId);
      const spend = await TP.money.spendMoney(amount, `群红包 · ${group.name}`, { source: 'redpacket' });
      if (!spend.ok) { TP.ui.toast(spend.reason || '余额不足', { type: 'error' }); return; }
      const message = await putGroupMessage(group, {
        sender: 'user', type: 'redpacket', text: '红包', read: true,
        meta: { redpacket: { total: amount, type, targetId, targetName: target ? (target.userRemark || target.name) : '', note: handle.card.querySelector('#redPacketNote').value.trim(), claims: [], done: false } }
      });
      handle.close();
      if (onSent) onSent(message);
      const recipients = type === 'exclusive' ? [target].filter(Boolean) : members.slice();
      let remaining = amount;
      let index = 0;
      const claimNext = async () => {
        if (index >= recipients.length || remaining <= 0) {
          const fresh = await TP.db.get('messages', message.id);
          if (fresh) {
            fresh.meta.redpacket.done = true;
            await TP.db.put('messages', fresh);
            window.dispatchEvent(new CustomEvent('tp:group-message-updated', { detail: fresh }));
          }
          return;
        }
        const member = recipients[index++];
        const share = type === 'exclusive' ? remaining : TP.util.randomInt(1, Math.max(1, remaining));
        remaining -= share;
        const fresh = await TP.db.get('messages', message.id);
        if (fresh?.meta?.redpacket) {
          fresh.meta.redpacket.claims = [...(fresh.meta.redpacket.claims || []), { memberId: member.id, name: member.userRemark || member.name, amount: share, at: Date.now() }];
          if (!remaining || index >= recipients.length) fresh.meta.redpacket.done = true;
          await TP.db.put('messages', fresh);
          window.dispatchEvent(new CustomEvent('tp:group-message-updated', { detail: fresh }));
        }
        if (remaining > 0 && index < recipients.length) setTimeout(claimNext, 700 + Math.random() * 700);
      };
      setTimeout(claimNext, 900);
    });
  }

  async function completeGroupSurvey(survey, contacts, onDone) {
    const fresh = await TP.db.get('messages', survey.id).catch(() => null);
    if (!fresh || !fresh.meta?.answering) return;
    const meta = fresh.meta;
    const ids = Array.isArray(meta.targetIds) ? meta.targetIds : [];
    const targets = ids.length ? ids.map(id => contacts.find(c => c.id === id)).filter(Boolean) : contacts;
    const options = Array.isArray(meta.options) ? meta.options : [];
    const type = meta.surveyType || 'plain';
    const cards = await TP.db.replyCards(null, 20);
    const answers = targets.map(member => {
      let answer = '';
      if (type === 'single') answer = options[Math.floor(Math.random() * options.length)] || '';
      else if (type === 'multiple') {
        const shuffled = [...options].sort(() => Math.random() - 0.5);
        answer = shuffled.slice(0, Math.min(options.length, 1 + Math.floor(Math.random() * 2))).join('、');
      } else {
        const card = TP.cardlib.pickFrom(cards, member.id, ['text', 'note']);
        answer = card ? TP.cardlib.replyTextOf(card) : TP.cardlib.CARD_MISSING_HINT;
      }
      return { name: member.userRemark || member.name, answer };
    });
    fresh.meta = { ...meta, answers, answering: false, answeredAt: Date.now() };
    await TP.db.put('messages', fresh);
    window.dispatchEvent(new CustomEvent('tp:group-message-updated', { detail: fresh }));
    if (onDone) onDone(null, answers);
  }

  function scheduleGroupSurvey(survey, contacts, onDone) {
    if (!survey?.meta?.answering) return;
    const delay = Math.max(0, (Number(survey.meta.answerDueAt) || 0) - Date.now()) + 100;
    setTimeout(() => completeGroupSurvey(survey, contacts, onDone).catch(() => {}), delay);
  }

  async function openGroupSurvey(group, members, onDone) {
    if (!members.length) { TP.ui.toast('群里还没有成员', { type: 'error' }); return; }
    const handle = TP.ui.sheet({
      title: '群聊问卷调查',
      subtitle: '所有角色一起回答，或指定一位角色回答。',
      body: `<div class="form-stack">
        <label class="field"><span>问题</span><textarea id="groupSurveyQuestion" rows="3" maxlength="300" placeholder="想问大家什么？"></textarea></label>
        <label class="field"><span>回答者</span><select id="groupSurveyTarget"><option value="all">所有角色一起回答</option>${members.map(m => `<option value="${escAttr(m.id)}">只让 ${esc(m.name)} 回答</option>`).join('')}</select></label>
        <label class="field"><span>题型</span><select id="groupSurveyType"><option value="single">单选题</option><option value="multiple">多选题</option><option value="card">字卡回复</option></select></label>
        <label class="field" id="groupSurveyOptionsWrap"><span>选项（每行一个）</span><textarea id="groupSurveyOptions" rows="4" placeholder="每行一个选项"></textarea></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="sendGroupSurvey">发送问卷</button>`
    });
    const typeSel = handle.card.querySelector('#groupSurveyType');
    const optionsWrap = handle.card.querySelector('#groupSurveyOptionsWrap');
    typeSel.addEventListener('change', () => { optionsWrap.hidden = typeSel.value === 'card'; });
    handle.card.querySelector('#sendGroupSurvey').addEventListener('click', async () => {
      const question = handle.card.querySelector('#groupSurveyQuestion').value.trim();
      if (!question) { TP.ui.toast('请填写问题', { type: 'error' }); return; }
      const type = typeSel.value;
      const options = handle.card.querySelector('#groupSurveyOptions').value.split('\n').map(s => s.trim()).filter(Boolean);
      if ((type === 'single' || type === 'multiple') && !options.length) { TP.ui.toast('请至少填写一个选项', { type: 'error' }); return; }
      const targetValue = handle.card.querySelector('#groupSurveyTarget').value;
      const targets = targetValue === 'all' ? members : members.filter(m => m.id === targetValue);
      if (!targets.length) { TP.ui.toast('没有可回答的角色', { type: 'error' }); return; }
      const dueAt = Date.now() + 20000;
      const survey = await putGroupMessage(group, {
        sender: 'user', type: 'survey', text: question,
        meta: { question, options, surveyType: type, targetLabel: targetValue === 'all' ? '所有角色' : targets[0].name, targetIds: targets.map(m => m.id), answers: [], answering: true, answerDueAt: dueAt },
        read: true
      });
      handle.close();
      scheduleGroupSurvey(survey, targets, onDone);
    });
  }

  async function openGroupCallPicker(group, members, video) {
    if (!members.length) { TP.ui.toast('群里还没有角色', { type: 'error' }); return; }
    const handle = TP.ui.sheet({
      title: video ? '群聊视频通话' : '群聊语音通话',
      subtitle: '选择要拨打的群成员，可以同时选择多位。',
      body: `<div class="form-stack"><div class="group-invite-list">${members.map(m => `<label class="group-invite-row"><span>${TP.ui.avatar(m, 38)}<strong>${esc(m.userRemark || m.name)}</strong><small>${esc(m.relation || '角色')}</small></span><input type="checkbox" value="${escAttr(m.id)}" checked></label>`).join('')}</div></div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="startGroupCall">拨打</button>`
    });
    handle.card.querySelector('#startGroupCall').addEventListener('click', () => {
      const ids = Array.from(handle.card.querySelectorAll('.group-invite-row input:checked')).map(i => i.value);
      if (!ids.length) { TP.ui.toast('请至少选择一位角色', { type: 'error' }); return; }
      handle.close();
      openGroupCall(group, members.filter(m => ids.includes(m.id)), video);
    });
  }

  function openGroupCall(group, selected, video) {
    if (document.querySelector('.group-call-screen') || document.querySelector('.group-call-mini')) return;
    const overlay = document.createElement('div');
    overlay.className = 'call-screen group-call-screen';
    overlay.innerHTML = `<div class="call-bg"></div>
      <video class="call-video" id="groupCallVideo" autoplay muted playsinline hidden></video>
      <div class="call-content">
        <button class="call-minimize" id="groupCallMinimize">${TP.icon('chevron-down', 18)}<span>收起</span></button>
        <div class="call-top"><span class="call-type">${video ? '群视频通话' : '群语音通话'}</span><span id="groupCallTimer">正在接通…</span></div>
        <div class="call-person group-call-people">
          <div class="group-call-avatars">${selected.map(m => `<span>${TP.ui.avatar(m, 64)}<small>${esc(m.userRemark || m.name)}</small></span>`).join('')}</div>
          <p>${selected.length} 位角色在通话中</p>
        </div>
        <div class="call-controls">
          <button class="call-control" id="groupCallMute"><span>${TP.icon('mic', 22)}</span><small>静音</small></button>
          ${video ? `<button class="call-control active" id="groupCallCamera"><span>${TP.icon('video', 22)}</span><small>相机</small></button>` : ''}
          <button class="call-control" id="groupCallSpeaker"><span>${TP.icon('volume', 22)}</span><small>免提</small></button>
          <button class="call-control end" id="groupCallEnd"><span>${TP.icon('phone', 24)}</span><small>挂断</small></button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));
    const timerEl = overlay.querySelector('#groupCallTimer');
    const videoEl = overlay.querySelector('#groupCallVideo');
    let stream = null, timer = null, seconds = 0, muted = false, cameraOn = false;
    let miniEl = null, miniTimerEl = null, ended = false;
    const startedAt = Date.now();
    const cameraBtn = overlay.querySelector('#groupCallCamera');
    const formatTimer = () => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    const stopCamera = () => {
      if (stream) {
        stream.getTracks().forEach(t => t.stop());
        stream = null;
      }
      try { videoEl.pause(); } catch (_) {}
      videoEl.hidden = true;
      videoEl.srcObject = null;
      overlay.classList.remove('camera-on');
      cameraOn = false;
      cameraBtn?.classList.remove('active');
    };

    function restoreGroupCall() {
      if (ended) return;
      overlay.hidden = false;
      requestAnimationFrame(() => overlay.classList.add('visible'));
      if (miniEl) { miniEl.remove(); miniEl = null; miniTimerEl = null; }
    }

    function minimizeGroupCall() {
      if (overlay.hidden || miniEl || ended) return;
      // Hiding the overlay keeps only one layout subtree alive; release the
      // camera so a minimised video call does not hold a live video track
      // (the biggest memory cost on iPhone). The camera button re-opens it.
      if (cameraOn) stopCamera();
      overlay.classList.remove('visible');
      overlay.hidden = true;
      const names = selected.map(m => m.userRemark || m.name).join('、');
      miniEl = document.createElement('div');
      miniEl.className = 'call-mini group-call-mini tart-glass';
      miniEl.innerHTML = `<button class="call-mini-main" data-group-call-restore>
          <span class="call-mini-avatar">${TP.ui.avatar(selected[0], 32)}</span>
          <span class="call-mini-copy"><strong>${esc(group.name)} · ${selected.length} 人</strong><small id="groupCallMiniTimer">${seconds ? formatTimer() : '正在接通…'}</small></span>
        </button>
        <button class="call-mini-end" data-group-call-end aria-label="挂断">${TP.icon('phone', 17)}</button>`;
      miniEl.title = names;
      document.body.appendChild(miniEl);
      miniTimerEl = miniEl.querySelector('#groupCallMiniTimer');
      let miniMoved = false;
      let miniDrag = null;
      miniEl.querySelector('[data-group-call-restore]').addEventListener('click', () => {
        if (!miniMoved) restoreGroupCall();
      });
      miniEl.querySelector('[data-group-call-end]').addEventListener('click', () => endGroupCall());
      miniEl.addEventListener('pointerdown', (e) => {
        if (e.target.closest('[data-group-call-end]')) return;
        const rect = miniEl.getBoundingClientRect();
        miniMoved = false;
        miniDrag = { startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top };
        try { miniEl.setPointerCapture?.(e.pointerId); } catch (_) {}
      });
      miniEl.addEventListener('pointermove', (e) => {
        if (!miniDrag) return;
        const dx = e.clientX - miniDrag.startX;
        const dy = e.clientY - miniDrag.startY;
        if (!miniMoved && Math.hypot(dx, dy) < 5) return;
        miniMoved = true;
        const width = miniEl.offsetWidth;
        const height = miniEl.offsetHeight;
        miniEl.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, miniDrag.left + dx))}px`;
        miniEl.style.top = `${Math.max(8, Math.min(window.innerHeight - height - 8, miniDrag.top + dy))}px`;
        miniEl.style.right = 'auto';
        miniEl.style.bottom = 'auto';
      });
      miniEl.addEventListener('pointerup', () => {
        miniDrag = null;
        if (miniMoved) setTimeout(() => { miniMoved = false; }, 80);
      });
      miniEl.addEventListener('pointercancel', () => { miniDrag = null; });
    }

    async function endGroupCall() {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      timer = null;
      stopCamera();
      if (miniEl) { miniEl.remove(); miniEl = null; miniTimerEl = null; }
      overlay.classList.remove('visible');
      overlay.hidden = false;
      setTimeout(() => overlay.remove(), 260);
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const total = Math.max(seconds, elapsed);
      const duration = total ? `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}` : '未接通';
      try {
        await putGroupMessage(group, {
          sender: 'system', type: 'event',
          text: `${video ? '群视频通话' : '群语音通话'} · ${duration}`, read: true
        });
      } catch (_) {}
      if (TP.router.current.name === 'groupChat' && TP.router.current.params.id === group.id) TP.router.refresh();
    }
    const startCamera = async () => {
      if (!video || !navigator.mediaDevices?.getUserMedia) return;
      try {
        stopCamera();
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        videoEl.srcObject = stream;
        videoEl.hidden = false;
        overlay.classList.add('camera-on');
        cameraOn = true;
        cameraBtn?.classList.add('active');
      } catch (_) {
        cameraOn = false;
        cameraBtn?.classList.remove('active');
        TP.ui.toast('无法打开相机，已切换为头像通话', { type: 'error' });
      }
    };
    overlay.querySelector('#groupCallMute').addEventListener('click', (e) => {
      muted = !muted;
      e.currentTarget.classList.toggle('active', muted);
      e.currentTarget.querySelector('small').textContent = muted ? '已静音' : '静音';
    });
    overlay.querySelector('#groupCallSpeaker').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('active');
    });
    cameraBtn?.addEventListener('click', () => {
      if (cameraOn) { cameraOn = false; cameraBtn.classList.remove('active'); stopCamera(); }
      else startCamera();
    });
    timer = setInterval(() => {
      seconds++;
      const label = formatTimer();
      timerEl.textContent = label;
      if (miniTimerEl) miniTimerEl.textContent = label;
    }, 1000);
    overlay.querySelector('#groupCallEnd').addEventListener('click', () => endGroupCall());
    overlay.querySelector('#groupCallMinimize')?.addEventListener('click', minimizeGroupCall);
  }

  TP.screens.groupChat = {
    async render(params = {}) {
      const [group, contacts, recent] = await Promise.all([
        TP.db.get('groups', params.id),
        TP.db.all('contacts'),
        TP.db.recentMessages(params.id, groupInitialLimit() + 1)
      ]);
      if (!group) return { html: `<div class="app-view">${TP.ui.navbar('群聊', { back: true })}<div class="screen-scroll">${TP.ui.emptyState('users', '群聊不存在')}</div></div>` };
      pendingGroupData = { id: params.id, group, contacts, recent };
      const hasOlderMessages = recent.length > groupInitialLimit();
      const messages = hasOlderMessages ? recent.slice(1) : recent;
      messages.sort((a, b) => a.createdAt - b.createdAt);
      const members = (group.memberIds || []).map(id => contacts.find(c => c.id === id)).filter(Boolean);
      // Large group histories are a common cause of iOS WebKit OOM crashes.
      // Render the latest page first and let the user load older messages on demand.
      let body = '';
      if (hasOlderMessages) body += `<button class="group-load-earlier" id="groupLoadEarlier" type="button">查看更早之前的消息</button>`;
      let lastTs = 0;
      messages.forEach(m => {
        if (!lastTs || m.createdAt - lastTs > 5 * 60 * 1000) body += `<div class="chat-time"><span>${esc(groupTime(m.createdAt))}</span></div>`;
        body += messageHTML(m, group, members);
        lastTs = m.createdAt;
      });
      if (!body) body = `<div class="chat-empty-intro group-empty"><div class="chat-empty-avatar">${TP.ui.avatar(group, 66)}</div><h3>${esc(group.name)}</h3><p>${members.length} 位角色在群里。说第一句话吧。</p></div>`;
      let groupBg = group.chatBg;
      // Compress oversized legacy backgrounds before they are attached to the
      // page. An old uncompressed photo can still OOM iOS during CSS decode.
      if (document.documentElement.classList.contains('ios-safe') && groupBg &&
          groupBg.startsWith('data:image') && groupBg.length > 1500000) {
        try {
          const compressed = await TP.files.compressDataUrl(groupBg, { max: 1600, quality: 0.86 });
          if (compressed && compressed.length < groupBg.length) {
            groupBg = compressed;
            group.chatBg = compressed;
            group.updatedAt = Date.now();
            await TP.db.put('groups', group);
          }
        } catch (_) {
          groupBg = null;
        }
      }
      const bg = groupBg ? `style="--chat-bg-image:url('${escAttr(groupBg)}')"` : '';
      const bubbleStyle = group.bubbleCss ? `<style id="groupBubbleCustomCss">${forceGroupBubbleCss(group.bubbleCss).replace(/<\/style/gi, '<\\/style')}</style>` : '';
      const themeFlags = groupThemeFlags(group.bubbleCss);
      const chatSkin = ['ios6', 'pink', 'sms', 'liquid'].includes(TP.settings.chatSkin) ? TP.settings.chatSkin : 'default';
      const smsSkin = chatSkin === 'sms';
      const liquidSkin = chatSkin === 'liquid';
      const ios6 = chatSkin === 'ios6' || chatSkin === 'pink' || smsSkin || liquidSkin;
      const html = `<div class="app-view chat-view hb-chat-page group-chat-view chat-skin-${ios6 ? 'ios6' : 'default'} ${chatSkin === 'pink' ? 'chat-skin-pink' : ''} ${smsSkin ? 'chat-skin-sms' : ''} ${liquidSkin ? 'chat-skin-liquid' : ''} ${group.bubbleCss ? 'has-custom-bubble' : 'no-custom-bubble'} ${groupBg ? 'has-chat-bg' : ''}" ${bg} ${themeFlags}>
        ${bubbleStyle}
        ${liquidSkin ? `<header class="chat-navbar liquid-nav">
          <button class="chat-back js-nav-back liquid-back" aria-label="返回">
            <span class="liquid-capsule">
              <span class="liquid-avatars">${TP.ui.avatar(TP.settings.user, 34)}<b class="liquid-amp">&amp;</b>${TP.ui.avatar(group, 34)}</span>
              <span class="liquid-name">${esc(group.name)}</span>
            </span>
            <span class="liquid-online">Tart Online</span>
          </button>
          <div class="chat-nav-right liquid-nav-right">
            <div class="liquid-actions">
              <button class="chat-more liquid-circle" id="groupMore" aria-label="群聊信息">${TP.icon('ellipsis', 22)}</button>
              <button class="chat-call-btn liquid-circle" id="groupVoiceCall" aria-label="群语音通话">${TP.icon('phone', 18)}</button>
              <button class="chat-call-btn liquid-circle" id="groupVideoCall" aria-label="群视频通话">${TP.icon('video', 18)}</button>
            </div>
          </div>
        </header>` : `<header class="chat-navbar tart-glass">
          <div class="chat-nav-left"><button class="chat-back js-nav-back" aria-label="返回"><span class="chat-back-label">Messages</span>${TP.icon('chevron-left', 27)}</button></div>
          <button class="chat-title" id="groupTitle"><span class="chat-sms-avatar">${TP.ui.avatar(group, 68)}</span><strong>${esc(group.name)}</strong><small>群聊 · ${members.length} 位角色</small></button>
          <div class="chat-nav-right"><button class="chat-call-btn" id="groupVoiceCall" aria-label="群语音通话">${TP.icon('phone', 19)}</button><button class="chat-call-btn" id="groupVideoCall" aria-label="群视频通话">${TP.icon('video', 20)}</button><button class="chat-more" id="groupMore" aria-label="群聊信息"><span class="chat-more-label">Edit</span>${TP.icon('ellipsis', 24)}</button></div>
        </header>`}
        ${group.announcement ? `<div class="group-announcement">${TP.icon('pin', 13)} <span>${esc(group.announcement)}</span></div>` : ''}
        <div class="chat-scroll" id="groupChatScroll"><div class="chat-messages" id="groupMessages">${body}</div><div class="chat-scroll-anchor"></div></div>
        <div class="chat-composer-wrap tart-glass group-composer" ${group.composerColor ? `style="--composer-color:${escAttr(group.composerColor)}"` : ''}>
          <div class="typing-pill" id="groupTypingPill" hidden><span class="typing-pill-dots"><i></i><i></i><i></i></span><span>群成员正在输入</span></div>
          <div class="chat-quote-bar" id="groupQuoteBar" hidden>
            <span class="quote-mark">${TP.icon('quote', 17)}</span>
            <span class="quote-copy"><strong>引用</strong><small id="groupQuoteText"></small></span>
            <button class="quote-close" id="groupQuoteClose" aria-label="取消引用">${TP.icon('x', 16)}</button>
          </div>
          <div class="chat-composer">
            ${liquidSkin ? `<button class="composer-tool ios6-plus liquid-plus" id="groupPlusToggle" aria-label="更多"><svg viewBox="0 0 24 24" width="27" height="24" aria-hidden="true"><defs><pattern id="liquidCloudStripes" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="4" fill="#111"/><rect x="2" width="2" height="4" fill="transparent"/></pattern></defs><path d="M17.5 19a4.5 4.5 0 0 0 .5-9 6 6 0 0 0-11.6 1.5A4 4 0 0 0 6 19h11.5Z" fill="url(#liquidCloudStripes)"/></svg></button>
            <div class="composer-input-wrap ios6-capsule sms-capsule liquid-input-capsule">
              <input id="groupInput" type="text" placeholder="Tart Online" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other">
            </div>
            <button class="composer-tool ios6-emoji liquid-emoji-btn" id="groupEmojiToggle" aria-label="表情">${TP.icon('smile', 21)}</button>
            <button class="send-btn ios6-send sms-send liquid-send" id="groupSend" disabled>Send</button>` : smsSkin ? `<button class="composer-tool ios6-plus" id="groupPlusToggle" aria-label="更多">${TP.icon('plus', 24)}</button>
            <div class="composer-input-wrap ios6-capsule sms-capsule">
              <input id="groupInput" type="text" placeholder="短信" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other">
              <button class="composer-tool ios6-emoji" id="groupEmojiToggle" aria-label="表情">${TP.icon('smile', 21)}</button>
            </div>
            <button class="send-btn ios6-send sms-send" id="groupSend" disabled>Send</button>` : ios6 ? `<button class="composer-tool ios6-plus" id="groupPlusToggle" aria-label="更多">${TP.icon('plus', 24)}</button>
            <div class="composer-input-wrap ios6-capsule">
              <button class="composer-tool ios6-emoji" id="groupEmojiToggle" aria-label="表情">${TP.icon('smile', 21)}</button>
              <input id="groupInput" type="text" placeholder="iMessage" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other">
            </div>
            <button class="send-btn ios6-send" id="groupSend" disabled>Send</button>` : `<button class="composer-tool" id="groupEmojiToggle" aria-label="表情">${TP.icon('smile', 23)}</button>
            <div class="composer-input-wrap"><input id="groupInput" type="text" placeholder="发消息到群聊…" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other"></div>
            <button class="send-btn" id="groupSend" disabled>发送</button>
            <button class="composer-tool" id="groupPlusToggle" aria-label="更多">${TP.icon('plus', 24)}</button>`}
          </div>
          <div class="chat-panel" id="groupEmojiPanel" hidden>
            <div class="panel-tabs"><button class="active" data-group-emoji-tab="emoji">表情</button><button data-group-emoji-tab="stickers">贴纸</button><span class="panel-tip">用户专属字卡库</span></div>
            <div class="emoji-panel-body" id="groupEmojiBody"></div>
          </div>
          <div class="chat-panel plus-panel" id="groupPlusPanel" hidden>
            <div class="plus-grid">
              <button data-group-plus="photo"><span class="plus-icon">${TP.icon('photo', 23)}</span>相册照片</button>
              <button data-group-plus="nudge"><span class="plus-icon">${TP.icon('message', 23)}</span>让群角色发一条</button>
              <button data-group-plus="pat"><span class="plus-icon">${TP.icon('hand', 23)}</span>拍一拍</button>
              <button data-group-plus="survey"><span class="plus-icon">${TP.icon('survey', 23)}</span>问卷调查</button>
              <button data-group-plus="redpacket"><span class="plus-icon">${TP.icon('gift', 23)}</span>红包</button>
              <button data-group-plus="background"><span class="plus-icon">${TP.icon('image', 23)}</span>聊天背景</button>
              <button data-group-plus="bubblecss"><span class="plus-icon">${TP.icon('edit', 23)}</span>气泡 CSS</button>
            </div>
          </div>
          <div class="composer-safe"></div>
        </div>
      </div>`;
      return { html };
    },

    async mount(root, params, ctx) {
      let group, contacts, recent;
      if (pendingGroupData?.id === params.id) {
        ({ group, contacts, recent } = pendingGroupData);
        pendingGroupData = null;
      } else {
        [group, contacts, recent] = await Promise.all([
          TP.db.get('groups', params.id),
          TP.db.all('contacts'),
          TP.db.recentMessages(params.id, groupInitialLimit() + 1)
        ]);
      }
      if (!group) return;
      if (group.unreadCount) {
        group.unreadCount = 0;
        await TP.db.put('groups', group).catch(() => {});
      }
      const msgs = recent.length > groupInitialLimit() ? recent.slice(1) : recent;
      msgs.forEach(message => {
        if (message.type === 'survey' && message.meta?.answering) scheduleGroupSurvey(message, contacts);
      });
      const groupBack = root.querySelector('.js-nav-back');
      if (groupBack) {
        let backTapped = false;
        groupBack.addEventListener('pointerup', () => {
          backTapped = true;
          setTimeout(() => { backTapped = false; }, 700);
          TP.router.back();
        });
        groupBack.addEventListener('click', (e) => {
          if (backTapped) { e.preventDefault(); e.stopImmediatePropagation(); return; }
          TP.router.back();
        });
      }
      const members = (group.memberIds || []).map(id => contacts.find(c => c.id === id)).filter(Boolean);
      const groupMessagesEl = root.querySelector('#groupMessages');
      markMessageContinuation(groupMessagesEl);
      const groupContinuationObserver = new MutationObserver(() => markMessageContinuation(groupMessagesEl));
      groupContinuationObserver.observe(groupMessagesEl, { childList: true });
      if (ctx) ctx.onDestroy(() => groupContinuationObserver.disconnect());
      const loadEarlierBtn = root.querySelector('#groupLoadEarlier');
      if (loadEarlierBtn && groupMessagesEl) {
        loadEarlierBtn.addEventListener('click', async () => {
          const first = groupMessagesEl.querySelector('[data-mid]');
          const oldestId = first?.dataset.mid;
          const oldest = oldestId ? await TP.db.get('messages', oldestId) : null;
          if (!oldest) { loadEarlierBtn.remove(); return; }
          const chunk = await TP.db.messagesBefore(group.id, oldest.createdAt, 60);
          if (!chunk.length) { loadEarlierBtn.remove(); return; }
          let html = '';
          let lastTs = 0;
          chunk.forEach(m => {
            if (!lastTs || m.createdAt - lastTs > 5 * 60 * 1000) html += `<div class="chat-time"><span>${esc(groupTime(m.createdAt))}</span></div>`;
            html += messageHTML(m, group, members);
            lastTs = m.createdAt;
          });
          const oldHeight = scroll.scrollHeight;
          const oldTop = scroll.scrollTop;
          loadEarlierBtn.insertAdjacentHTML('afterend', html);
          markMessageContinuation(groupMessagesEl);
          scroll.scrollTop = oldTop + (scroll.scrollHeight - oldHeight);
          if (chunk.length < 60) loadEarlierBtn.remove();
        });
      }
      let syncingGroupMessages = false;
      async function syncGroupMessages() {
        if (document.hidden && document.documentElement.classList.contains('ios-safe')) return;
        if (syncingGroupMessages || !groupMessagesEl) return;
        syncingGroupMessages = true;
        try {
          const all = await TP.db.recentMessageSummaries(group.id, document.documentElement.classList.contains('low-power') ? 12 : (document.documentElement.classList.contains('ios-safe') ? 20 : 80));
          const rendered = Array.from(groupMessagesEl.querySelectorAll('[data-mid]')).map(el => el.dataset.mid);
          const latestRendered = rendered.length ? rendered[rendered.length - 1] : '';
          const latestIndex = latestRendered ? all.findIndex(m => m.id === latestRendered) : -1;
          if (latestIndex < 0) {
            if (all.length) TP.router.refresh();
            return;
          }
          const renderedSet = new Set(rendered);
          const newer = all.slice(latestIndex + 1).filter(m => !renderedSet.has(m.id));
          for (const summary of newer) {
            const message = await TP.db.get('messages', summary.id);
            if (message) appendMessage(root, message, group, members);
          }
        } catch (_) {
          // Retry on the next visibility change or poll.
        } finally {
          syncingGroupMessages = false;
        }
      }
      const groupSyncTimer = setInterval(syncGroupMessages, document.documentElement.classList.contains('low-power') ? 20000 : 10000);
      const onGroupVisible = () => syncGroupMessages();
      window.addEventListener('tp:visible', onGroupVisible);
      window.addEventListener('focus', onGroupVisible);
      window.addEventListener('pageshow', onGroupVisible);
      document.addEventListener('visibilitychange', onGroupVisible);
      if (ctx) ctx.onDestroy(() => {
        clearInterval(groupSyncTimer);
        window.removeEventListener('tp:visible', onGroupVisible);
        window.removeEventListener('focus', onGroupVisible);
        window.removeEventListener('pageshow', onGroupVisible);
        document.removeEventListener('visibilitychange', onGroupVisible);
      });
      function onGroupMessageUpdated(e) {
        const message = e.detail;
        if (!message || message.contactId !== group.id) return;
        const el = root.querySelector(`[data-mid="${message.id}"]`);
        if (el) el.outerHTML = messageHTML(message, group, members);
      }
      window.addEventListener('tp:group-message-updated', onGroupMessageUpdated);
      if (ctx) ctx.onDestroy(() => window.removeEventListener('tp:group-message-updated', onGroupMessageUpdated));
      const input = root.querySelector('#groupInput');
      const send = root.querySelector('#groupSend');
      const scroll = root.querySelector('#groupChatScroll');
      if (TP.settings.chatSkin === 'sms') {
        const navEl = root.querySelector('.chat-navbar');
        if (navEl) {
          navEl.style.setProperty('position', 'absolute', 'important');
          navEl.style.setProperty('top', '0', 'important');
          navEl.style.setProperty('left', '0', 'important');
          navEl.style.setProperty('right', '0', 'important');
          navEl.style.setProperty('z-index', '20', 'important');
          navEl.style.setProperty('pointer-events', 'none', 'important');
          const slot = document.createElement('div');
          slot.className = 'sms-lock-slot';
          navEl.appendChild(slot);
          root.querySelectorAll('.chat-lock-banner, .user-lock-play').forEach(node => slot.appendChild(node));
        }
        if (scroll) {
          scroll.style.setProperty('position', 'relative', 'important');
          scroll.style.setProperty('z-index', '1', 'important');
          scroll.style.setProperty('margin-top', '0px', 'important');
          scroll.style.setProperty('padding-top', '154px', 'important');
        }
      }
      const emojiPanel = root.querySelector('#groupEmojiPanel');
      const plusPanel = root.querySelector('#groupPlusPanel');
      const quoteBar = root.querySelector('#groupQuoteBar');
      let groupQuote = null;
      root.querySelector('#groupQuoteClose').addEventListener('click', () => {
        groupQuote = null;
        quoteBar.hidden = true;
      });
      for (const m of msgs.filter(m => m.sender === 'role' && !m.read)) { m.read = true; await TP.db.put('messages', m); }
      setTimeout(() => scroll.scrollTop = scroll.scrollHeight, 50);
      input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
      input.addEventListener('focus', () => {
        setTimeout(() => { scroll.scrollTop = scroll.scrollHeight; }, 320);
        setTimeout(() => { scroll.scrollTop = scroll.scrollHeight; }, 620);
      });
      const closePanels = () => { emojiPanel.hidden = true; plusPanel.hidden = true; };
      const scrollBottom = () => {
        scroll.scrollTop = scroll.scrollHeight;
        [0, 60, 180, 360, 700, 1100, 1600].forEach(delay => {
          setTimeout(() => {
            if (!scroll) return;
            scroll.scrollTop = scroll.scrollHeight;
            const list = root.querySelector('#groupMessages');
            if (list?.lastElementChild) list.lastElementChild.scrollIntoView({ block: 'end', behavior: 'auto' });
          }, delay);
        });
      };

      const respond = async () => {
        showTyping(root, true);
        try {
          await groupReplies(group, members, input.value, message => appendMessage(root, message, group, members));
        } finally {
          showTyping(root, false);
        }
      };
      const doSend = async () => {
        const text = input.value.trim();
        if (!text) return;
        input.value = ''; send.disabled = true; closePanels();
        const quote = groupQuote;
        groupQuote = null;
        quoteBar.hidden = true;
        const message = await putGroupMessage(group, { sender: 'user', type: 'text', text, quote, read: true });
        appendMessage(root, message, group, members);
        scrollBottom();
        respond();
      };
      send.addEventListener('click', doSend);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSend(); } });

      async function openGroupMessageActions(row) {
        // Avoid stacking two sheets when Android Edge fires both long-press and
        // the native contextmenu event.
        if (document.querySelector('#modalRoot .action-sheet')) return;
        const id = row.dataset.mid;
        const message = await TP.db.get('messages', id);
        if (!message) return;
        const canQuote = ['text', 'image', 'survey'].includes(message.type);
        const options = [];
        if (message.type === 'text') options.push({ label: '复制', icon: 'copy', value: 'copy' });
        if (canQuote) options.push({ label: '引用', icon: 'quote', value: 'quote' });
        if (message.sender === 'role' && message.type === 'text') {
          options.push({ label: message.meta?.translation ? '重新翻译为中文' : 'AI 翻译', icon: 'globe', value: 'translate' });
        }
        options.push({ label: '删除这条消息', icon: 'trash', value: 'delete', danger: true });
        const action = await TP.ui.actionSheet({ title: '消息操作', options });
        if (action === 'copy') {
          await TP.files.copyText(message.text || '');
          TP.ui.toast('已复制', { type: 'success', duration: 1200 });
        }
        if (action === 'quote') {
          groupQuote = { sender: message.sender, text: message.text || (message.type === 'survey' ? '问卷' : '[图片]'), name: message.roleName || group.name };
          root.querySelector('#groupQuoteText').textContent = `${groupQuote.sender === 'user' ? '你' : groupQuote.name}：${groupQuote.text}`.slice(0, 120);
          quoteBar.hidden = false;
          input.focus();
        }
        if (action === 'translate') {
          if (!TP.ai || !TP.ai.isConfigured()) {
            TP.ui.toast('请先在「设置 → AI 设置」中配置并启用 AI', { type: 'error', duration: 3200 });
            return;
          }
          TP.ui.toast('正在翻译为中文…', { duration: 1800, icon: 'globe' });
          try {
            const translated = await TP.ai.translate(message.text || '');
            if (!translated) throw new Error('翻译结果为空');
            message.meta = { ...(message.meta || {}), translation: translated, translatedAt: Date.now() };
            await TP.db.put('messages', message);
            const fresh = root.querySelector(`[data-mid="${id}"]`);
            if (fresh) fresh.outerHTML = messageHTML(message, group, members);
            TP.ui.toast('翻译完成', { type: 'success', duration: 1400 });
          } catch (err) {
            TP.ui.toast(`翻译失败：${err.message || '请检查 AI 接口'}`, { type: 'error', duration: 3600 });
          }
        }
        if (action === 'delete') {
          await TP.db.remove('messages', id);
          row.remove();
          TP.ui.toast('消息已删除', { type: 'success', duration: 1200 });
        }
      }

      let pressTimer = null;
      let pressRow = null;
      let pressStart = null;
      const clearPress = () => {
        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = null;
        pressRow = null;
        pressStart = null;
      };
      scroll.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const row = e.target.closest('.msg-row');
        if (!row) return;
        clearPress();
        pressRow = row;
        pressStart = { x: e.clientX, y: e.clientY };
        pressTimer = setTimeout(() => {
          pressTimer = null;
          openGroupMessageActions(pressRow);
          pressRow = null;
        }, 560);
      });
      scroll.addEventListener('pointermove', (e) => {
        if (!pressRow || !pressStart) return;
        if (Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 8) clearPress();
      });
      scroll.addEventListener('pointerup', clearPress);
      scroll.addEventListener('pointercancel', clearPress);
      scroll.addEventListener('scroll', clearPress, { passive: true });
      scroll.addEventListener('contextmenu', (e) => {
        const row = e.target.closest('.msg-row');
        if (!row) return;
        e.preventDefault();
        clearPress();
        openGroupMessageActions(row);
      });

      root.querySelector('#groupEmojiToggle').addEventListener('click', () => {
        plusPanel.hidden = true;
        emojiPanel.hidden = !emojiPanel.hidden;
        if (!emojiPanel.hidden) renderEmojiTab('emoji');
      });
      root.querySelector('#groupPlusToggle').addEventListener('click', () => {
        emojiPanel.hidden = true;
        plusPanel.hidden = !plusPanel.hidden;
      });
      root.querySelectorAll('[data-group-emoji-tab]').forEach(btn => btn.addEventListener('click', () => renderEmojiTab(btn.dataset.groupEmojiTab)));
      const insertAtCursor = (text) => {
        const start = input.selectionStart || 0;
        const end = input.selectionEnd || 0;
        input.value = input.value.slice(0, start) + text + input.value.slice(end);
        input.selectionStart = input.selectionEnd = start + text.length;
        input.focus();
        send.disabled = !input.value.trim();
      };
      async function sendPayload(payload) {
        closePanels();
        const message = await putGroupMessage(group, { sender: 'user', ...payload, read: true });
        appendMessage(root, message, group, members);
        scrollBottom();
        respond();
      }
      async function sendEmoji(card) {
        await sendPayload({ type: 'emoji', text: card.front || '🫧', meta: { cardId: card.id, cardKind: 'emoji' } });
      }
      function renderEmojiTab(tab) {
        const body = root.querySelector('#groupEmojiBody');
        root.querySelectorAll('[data-group-emoji-tab]').forEach(b => b.classList.toggle('active', b.dataset.groupEmojiTab === tab));
        if (tab === 'emoji') {
          body.innerHTML = SYSTEM_EMOJI_GROUPS.map(([name, list]) => `<div class="emoji-group"><h4>${name}</h4><div class="emoji-grid">${list.map(e => `<button class="emoji-item" data-group-emoji="${e}">${e}</button>`).join('')}</div></div>`).join('') +
            `<div class="emoji-group user-emoji-group" id="groupUserEmojiGroup" hidden><h4>我的字卡 · emoji</h4><div class="emoji-grid" id="groupUserEmojiGrid"></div></div>`;
          body.querySelectorAll('[data-group-emoji]').forEach(btn => btn.addEventListener('click', () => insertAtCursor(btn.dataset.groupEmoji)));
          TP.db.sampleCards({ scope: 'user', kind: 'emoji', limit: 200 }).then(cards => {
            const custom = TP.cardlib.cardsIn(cards, { scope: 'user', kind: 'emoji' }).filter(card => !TP.cardlib.isSystemCard(card));
            const groupEl = body.querySelector('#groupUserEmojiGroup');
            const grid = body.querySelector('#groupUserEmojiGrid');
            if (!groupEl || !grid || !custom.length) return;
            groupEl.hidden = false;
            grid.innerHTML = custom.map(card => `<button class="emoji-item" data-group-user-emoji="${escAttr(card.id)}">${esc(card.front || '🫧')}</button>`).join('');
            grid.querySelectorAll('[data-group-user-emoji]').forEach(btn => btn.addEventListener('click', () => {
              const card = custom.find(c => c.id === btn.dataset.groupUserEmoji);
              if (card) sendEmoji(card);
            }));
          });
        } else {
          body.innerHTML = `<div class="sticker-section-head"><h4>用户字卡库 · 表情包</h4><button class="text-action" id="groupGoSticker">${TP.icon('plus', 14)} 添加表情包</button></div><div class="sticker-library-groups"><span class="sticker-loading">正在读取…</span></div>`;
          body.querySelector('#groupGoSticker').addEventListener('click', () => { closePanels(); TP.router.go({ name: 'cards', params: { scope: 'user', kind: 'sticker' } }); });
          Promise.all([
            TP.db.sampleCards({ scope: 'user', kind: 'sticker', limit: document.documentElement.classList.contains('low-power') ? 20 : 60 }),
            TP.db.all('cardGroups')
          ]).then(([cards, groups]) => {
            const box = body.querySelector('.sticker-library-groups');
            if (!box) return;
            const stickers = TP.cardlib.cardsIn(cards, { scope: 'user', kind: 'sticker' });
            if (!stickers.length) {
              box.innerHTML = `<div class="sticker-library-empty">${TP.icon('sticker', 26)}<p>用户专属字卡库里还没有表情包。</p><button class="btn btn-primary btn-sm" id="groupGoStickerEmpty">去添加</button></div>`;
              box.querySelector('#groupGoStickerEmpty').addEventListener('click', () => { closePanels(); TP.router.go({ name: 'cards', params: { scope: 'user', kind: 'sticker' } }); });
              return;
            }
            const sections = [];
            TP.cardlib.groupsIn(groups, { scope: 'user', kind: 'sticker' }).forEach(g => {
              const list = stickers.filter(s => s.groupId === g.id);
              if (list.length) sections.push(`<div class="sticker-group-block"><h5>${TP.icon('folder', 13)} ${esc(g.name)}</h5><div class="sticker-grid">${list.map(s => `<button class="sticker-item custom" data-group-sticker="${escAttr(s.id)}"><img src="${escAttr(s.dataUrl)}" alt="${escAttr(s.front || '表情包')}" loading="lazy"></button>`).join('')}</div></div>`);
            });
            const ungrouped = stickers.filter(s => !s.groupId);
            if (ungrouped.length) sections.push(`<div class="sticker-group-block"><h5>${TP.icon('sticker', 13)} 未分组</h5><div class="sticker-grid">${ungrouped.map(s => `<button class="sticker-item custom" data-group-sticker="${escAttr(s.id)}"><img src="${escAttr(s.dataUrl)}" alt="${escAttr(s.front || '表情包')}" loading="lazy"></button>`).join('')}</div></div>`);
            box.innerHTML = sections.join('');
            box.querySelectorAll('[data-group-sticker]').forEach(btn => btn.addEventListener('click', () => {
              const sticker = stickers.find(s => s.id === btn.dataset.groupSticker);
              if (sticker) sendPayload({ type: 'sticker', stickerUrl: sticker.dataUrl, text: sticker.front || '' });
            }));
          });
        }
      }

      root.querySelectorAll('[data-group-plus]').forEach(btn => btn.addEventListener('click', async () => {
        const action = btn.dataset.groupPlus;
        closePanels();
        if (action === 'photo') {
          const files = await TP.files.pickFiles({ accept: 'image/*' });
          if (!files[0]) return;
          try {
            const imageUrl = await TP.files.compressImage(files[0], { max: 1200, quality: 0.85 });
            await sendPayload({ type: 'image', imageUrl });
          } catch (_) { TP.ui.toast('照片读取失败', { type: 'error' }); }
        }
        if (action === 'nudge') {
          const cards = await TP.db.replyCards(null, 20);
          const available = members.filter(member => TP.cardlib.replyCards(cards, member.id, ['text', 'note', 'sticker', 'emoji', 'pat']).length);
          if (!available.length) { TP.ui.toast('群角色还没有可发送的字卡', { type: 'error' }); return; }
          const member = available[Math.floor(Math.random() * available.length)];
          const pool = TP.cardlib.replyCards(cards, member.id, ['text', 'note', 'sticker', 'emoji', 'pat']);
          const card = pool[Math.floor(Math.random() * pool.length)];
          showTyping(root, true);
          await new Promise(r => setTimeout(r, 450 + Math.random() * 700));
          showTyping(root, false);
          const message = await putGroupMessage(group, {
            sender: 'role', roleId: member.id, roleName: member.name,
            roleAvatar: member.avatar || null, ...TP.cardlib.messagePayload(card), read: false
          });
          appendMessage(root, message, group, members);
          scheduleGroupRecall(group, message, member);
        }
        if (action === 'pat') {
          const cards = await TP.db.sampleCards({ scope: 'user', kind: 'pat', limit: 200 });
          const pats = TP.cardlib.cardsIn(cards, { scope: 'user', kind: 'pat' });
          if (!pats.length) { TP.ui.toast('用户专属字卡库里还没有拍一拍', { type: 'error' }); return; }
          const value = await TP.ui.actionSheet({ title: '选择拍一拍', options: pats.slice(0, 12).map(card => ({ label: card.front || '轻轻拍了拍你', icon: 'hand', value: card.id })) });
          const card = pats.find(c => c.id === value);
          if (card) {
            const targetId = await TP.ui.actionSheet({ title: '拍一拍谁', options: members.map(m => ({ label: m.userRemark || m.name, icon: 'user', value: m.id })) });
            const target = members.find(m => m.id === targetId);
            if (target) await sendPayload({ type: 'pat', text: card.front || '轻轻拍了拍你', meta: { cardId: card.id, cardKind: 'pat', patTargetId: target.id, patTargetName: target.userRemark || target.name } });
          }
        }
        if (action === 'survey') await openGroupSurvey(group, members, () => {
          if (TP.router.current.name === 'groupChat' && TP.router.current.params.id === group.id) TP.router.refresh();
        });
        if (action === 'redpacket') await openGroupRedPacket(group, members, message => {
          appendMessage(root, message, group, members);
          scrollBottom();
        });
        if (action === 'background') await openGroupBackground(group);
        if (action === 'bubblecss') await openGroupBubbleCss(group);
      }));

      const openMore = async () => {
        const value = await TP.ui.actionSheet({
          title: group.name,
          options: [
            { label: '编辑群聊资料', icon: 'edit', value: 'edit' },
            { label: '输入栏文字颜色', icon: 'palette', value: 'composerColor', sub: group.composerColor ? '已应用' : '可选' },
            { label: '查看成员', icon: 'users', value: 'members' },
            { label: '解散群聊', icon: 'trash', value: 'delete', danger: true }
          ]
        });
        if (value === 'edit') await openGroupEdit(group, members, () => TP.router.refresh());
        if (value === 'composerColor') await openGroupComposerColor(group);
        if (value === 'members') {
          const sheet = TP.ui.sheet({
            title: group.name,
            subtitle: `${members.length} 位角色`,
            body: `<div class="group-member-list">${members.map(m => `<div class="group-member-row">${TP.ui.avatar(m, 38)}<span><strong>${esc(m.userRemark || m.name)}</strong><small>${esc(m.relation || '角色')}</small></span></div>`).join('') || '<p class="comment-empty">这个群还没有成员。</p>'}</div>
              <button class="btn btn-secondary btn-block" id="openGroupInvite" style="margin-top:10px">${TP.icon('plus', 16)} 邀请角色进群</button>`
          });
          sheet.card.querySelector('#openGroupInvite').addEventListener('click', () => {
            sheet.close();
            openGroupInvite(group, members, () => TP.router.refresh());
          });
        }
        if (value === 'delete') {
          const ok = await TP.ui.dialog({ title: `解散「${group.name}」？`, message: '群聊消息会一并删除，角色档案不会受影响。', confirmText: '解散群聊', danger: true });
          if (!ok) return;
          const all = await TP.db.all('messages');
          for (const m of all.filter(m => m.contactId === group.id)) await TP.db.remove('messages', m.id);
          await TP.db.remove('groups', group.id);
          TP.ui.toast('群聊已解散', { type: 'success' });
          TP.router.go({ name: 'contacts', params: { tab: 'chats' } }, { replace: true });
        }
      };
      root.querySelector('#groupVoiceCall')?.addEventListener('click', () => openGroupCallPicker(group, members, false));
      root.querySelector('#groupVideoCall')?.addEventListener('click', () => openGroupCallPicker(group, members, true));
      root.querySelector('#groupMore').addEventListener('click', openMore);
      root.querySelector('#groupTitle')?.addEventListener('click', openMore);
    }
  };

  async function openCreateGroup(onDone) {
    const contacts = await TP.db.all('contacts');
    if (!contacts.length) { TP.ui.toast('还没有角色，请先添加角色', { type: 'error' }); return; }
    const handle = TP.ui.sheet({
      title: '创建群聊',
      subtitle: '邀请已有角色加入。角色可能同意，也可能拒绝。',
      body: `<div class="form-stack">
        <label class="field"><span>群聊名称</span><input id="groupNameInput" maxlength="30" placeholder="例如：深夜字卡局"></label>
        <div class="group-invite-list">${contacts.map(c => `<label class="group-invite-row"><span>${TP.ui.avatar(c, 38)}<strong>${esc(c.name)}</strong><small>${esc(c.relation || '角色')}</small></span><input type="checkbox" value="${escAttr(c.id)}"></label>`).join('')}</div>
        <p class="form-hint">${TP.icon('users', 14)} 每位被邀请的角色会按自己的「拒绝加入群聊概率」决定是否加入。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="createGroupBtn">创建并邀请</button>`
    });
    handle.card.querySelector('#createGroupBtn').addEventListener('click', async () => {
      const name = handle.card.querySelector('#groupNameInput').value.trim() || '新的群聊';
      const ids = Array.from(handle.card.querySelectorAll('.group-invite-row input:checked')).map(i => i.value);
      if (!ids.length) { TP.ui.toast('请至少邀请一位角色', { type: 'error' }); return; }
      const accepted = [];
      const rejected = [];
      for (const id of ids) {
        const contact = contacts.find(c => c.id === id);
        if (!contact) continue;
        const chance = clamp(contact.behavior?.rejectGroupChance ?? 5, 0, 10);
        if (Math.random() * 100 < chance) rejected.push(contact.name);
        else accepted.push(contact);
      }
      if (!accepted.length) {
        TP.ui.toast(`没有人同意加入${rejected.length ? `：${rejected.join('、')}拒绝了` : ''}`, { type: 'error', duration: 3000 });
        return;
      }
      const group = {
        id: uid('group'), name, announcement: '',
        memberIds: accepted.map(c => c.id),
        avatar: TP.art.avatar(name, accepted.length % 8),
        createdAt: Date.now(), updatedAt: Date.now()
      };
      await TP.db.put('groups', group);
      handle.close();
      TP.ui.toast(`${accepted.map(c => c.name).join('、')} 加入了群聊${rejected.length ? `；${rejected.join('、')} 拒绝了` : ''}`, { type: 'success', duration: 3000 });
      if (onDone) onDone();
      TP.router.go({ name: 'groupChat', params: { id: group.id } });
    });
  }

  TP.groups = { openCreateGroup };
})();
