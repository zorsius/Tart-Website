(function () {
  const TP = window.TP;
  const { esc, escAttr, uid, clamp, randomInt, pick, sleep } = TP.util;

  const EMOJI_GROUPS = {
    '常用': ['😀', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '🥰', '😍', '😘', '😗', '😙', '😚', '🙂', '🙃', '😉', '😌', '😔', '😢', '🥹', '😭', '😤', '😠', '😡', '🤯', '😳', '🥺', '😴', '🤤', '😪', '😮‍💨', '🤗', '🤭', '🫢', '🤫', '🤔', '🫠', '🙄', '😬', '😮', '😲', '🥱', '😷', '🤒', '🤕', '🤢', '🤧', '😵', '🫥', '🤐', '🥴', '😵‍💫', '🤡'],
    '手势': ['👋', '🤚', '🖐️', '✋', '🖖', '👌', '🤌', '🤏', '✌️', '🤞', '🫰', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '👍', '👎', '👏', '🙌', '🫶', '🤝', '🙏', '💪', '🫂', '👀', '🫣'],
    '爱心': ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '♥️', '💌', '🌹', '🥀', '🌷', '🌺', '🌸', '💐'],
    '天气': ['🌙', '🌛', '🌜', '☀️', '🌤️', '⛅', '☁️', '🌧️', '⛈️', '🌩️', '❄️', '🌨️', '🌈', '⭐', '🌟', '✨', '💫', '☄️', '🌊', '🌫️', '🍃', '🌿', '🪐', '🌌'],
    '日常': ['☕', '🍵', '🧋', '🍰', '🍓', '🍒', '🍑', '🥐', '🍞', '🍜', '🍲', '🍣', '🍦', '🍫', '🎧', '🎵', '🎸', '📖', '✍️', '📷', '🎬', '🛋️', '🛏️', '🕯️', '🪞', '🔮', '🃏', '🫧', '🧸', '🐈', '🐈‍⬛', '🐕']
  };
  const STICKER_EMOJIS = ['🌙', '🫧', '☕', '🌊', '💌', '🐚', '✨', '🍓', '🪐', '🌿', '🎧', '🫶', '🥺', '😾', '🥹', '😴'];

  const state = {
    typing: {},
    lastApiWarning: 0,
    lastAutoCheck: {},
    lastRoleCall: {},
    lastAvatarRequest: {},
    lastPickup: {},
    replying: {},
    busy: {},
    surveyTimers: {},
    activeCall: null
  };

  function initialMessageLimit() {
    // iPhone WebKit is much more likely to be killed while decoding a long
    // image-heavy history. Keep the same history available through
    // "查看更早之前的消息", but start with a smaller DOM on iOS.
    if (document.documentElement.classList.contains('low-power')) return 22;
    return document.documentElement.classList.contains('ios-safe') ? 35 : 120;
  }

  function isActiveChat(contactId) {
    return TP.router.current && TP.router.current.name === 'chat' && TP.router.current.params && TP.router.current.params.id === contactId && !document.hidden;
  }
  async function bumpUnread(contactId) {
    const contact = await TP.db.get('contacts', contactId).catch(() => null);
    if (!contact) return;
    contact.unreadCount = Math.max(0, Number(contact.unreadCount) || 0) + 1;
    await TP.db.put('contacts', contact).catch(() => {});
  }

  async function clearUnread(contactId) {
    const contact = await TP.db.get('contacts', contactId).catch(() => null);
    if (!contact || !contact.unreadCount) return;
    contact.unreadCount = 0;
    await TP.db.put('contacts', contact).catch(() => {});
  }

  function emitMessage(message) {
    window.dispatchEvent(new CustomEvent('tp:chat-message', { detail: message }));
  }
  function emitTyping(contactId, value) {
    state.typing[contactId] = value;
    window.dispatchEvent(new CustomEvent('tp:chat-typing', { detail: { contactId, value } }));
  }
  function emitReplying(contactId, active) {
    const next = Math.max(0, (state.replying[contactId] || 0) + (active ? 1 : -1));
    state.replying[contactId] = next;
    window.dispatchEvent(new CustomEvent('tp:chat-replying', { detail: { contactId, value: next > 0 } }));
    if (isActiveChat(contactId)) {
      const pill = document.querySelector('#typingPill');
      if (pill) pill.hidden = next <= 0;
    }
  }
  function emitLockChange() {
    window.dispatchEvent(new CustomEvent('tp:lock-change'));
  }

  let phoneCheckBlocker = null;
  let phoneCheckKeyHandler = null;
  function setPhoneCheckLock(active) {
    if (active) {
      if (phoneCheckBlocker) return;
      const overlay = document.createElement('div');
      overlay.className = 'phone-check-lock';
      overlay.innerHTML = `<span class="phone-check-lock-pill">${TP.icon('shield', 14)} 正在查看手机，请稍候…</span>`;
      const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
      ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchmove', 'touchend'].forEach(name => overlay.addEventListener(name, stop, { passive: false }));
      document.body.appendChild(overlay);
      document.documentElement.classList.add('phone-check-active');
      phoneCheckKeyHandler = (e) => { if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); } };
      window.addEventListener('keydown', phoneCheckKeyHandler, true);
      phoneCheckBlocker = overlay;
    } else {
      document.documentElement.classList.remove('phone-check-active');
      if (phoneCheckBlocker) phoneCheckBlocker.remove();
      phoneCheckBlocker = null;
      if (phoneCheckKeyHandler) window.removeEventListener('keydown', phoneCheckKeyHandler, true);
      phoneCheckKeyHandler = null;
    }
  }

  async function touchContact(contactId) {
    const contact = await TP.db.get('contacts', contactId);
    if (!contact) return null;
    contact.updatedAt = Date.now();
    await TP.db.put('contacts', contact);
    return contact;
  }

  async function createMessage(contactId, payload) {
    const message = {
      id: uid('m'),
      contactId,
      sender: payload.sender || 'user',
      type: payload.type || 'text',
      text: payload.text || '',
      quote: payload.quote || null,
      imageUrl: payload.imageUrl || null,
      stickerUrl: payload.stickerUrl || null,
      stickerEmoji: payload.stickerEmoji || null,
      meta: payload.meta || {},
      createdAt: payload.createdAt || Date.now(),
      read: payload.read !== undefined ? payload.read : isActiveChat(contactId)
    };
    await TP.db.put('messages', message);
    await touchContact(contactId);
    emitMessage(message);
    return message;
  }

  function apiUrl(baseUrl) {
    let url = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (!url) throw new Error('接口地址为空');
    if (/\/chat\/completions$/i.test(url)) return url;
    if (/\/v1$/i.test(url)) return `${url}/chat/completions`;
    return `${url}/chat/completions`;
  }

  async function requestAPI(vals, messages, { maxTokens = 320, temperature = 0.85, timeout = 45000 } = {}) {
    const url = apiUrl(vals.baseUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (vals.apiKey) headers.Authorization = `Bearer ${vals.apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: vals.model,
          messages,
          temperature: Number(vals.temperature !== undefined ? vals.temperature : temperature),
          max_tokens: maxTokens,
          stream: false
        }),
        signal: controller.signal
      });
      const raw = await res.text();
      let data = null;
      try { data = JSON.parse(raw); } catch (_) {}
      if (!res.ok) {
        const msg = (data && (data.error?.message || data.message)) || raw.slice(0, 240) || `${res.status} ${res.statusText}`;
        throw new Error(`接口返回 ${res.status}：${msg}`);
      }
      if (!data) throw new Error('接口返回了无法解析的内容');
      const content = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? data.message?.content;
      if (!content) throw new Error('接口返回中没有可用的文本内容');
      if (Array.isArray(content)) return content.map(p => p.text || '').join('');
      return String(content).trim();
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('请求超时，请检查接口地址或网络');
      if (err instanceof TypeError && /fetch/i.test(err.message)) throw new Error('无法连接接口，可能是跨域限制或网络问题');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // 角色可发送的素材池：公用字卡库 + 角色专属字卡库，系统自带 emoji 不计入。
  function replyPool(library) {
    return [
      ...(library?.text || []),
      ...(library?.note || []),
      ...(library?.sticker || []),
      ...(library?.pat || []),
      ...(library?.emoji || [])
    ];
  }

  function cardPayload(card) {
    return TP.cardlib.messagePayload(card);
  }

  async function localSurvey(contact, questions, meta = {}) {
    const type = meta.surveyType || 'plain';
    const options = (meta.options || []).filter(Boolean);
    const library = await getCardLibrary(contact.id);
    const pool = replyPool(library);
    if (!pool.length) return TP.cardlib.CARD_MISSING_HINT;
    if ((type === 'single' || type === 'multiple') && options.length) {
      return questions.map((q, index) => {
        if (type === 'single') return `${index + 1}. ${pick(options)}`;
        const count = Math.min(options.length, Math.max(2, randomInt(2, Math.min(3, options.length))));
        const chosen = [...options].sort(() => Math.random() - 0.5).slice(0, count);
        return `${index + 1}. ${chosen.join('、')}`;
      }).join('\n');
    }
    const textPool = [...library.text, ...library.note];
    const cardPool = type === 'card'
      ? ([...library.text, ...library.note, ...library.emoji].length ? [...library.text, ...library.note, ...library.emoji] : pool)
      : (textPool.length ? textPool : pool);
    return questions.map((q, index) => `${index + 1}. ${TP.cardlib.replyTextOf(pick(cardPool))}`).join('\n');
  }

  async function localSurveyAnswers(contact, questions, meta = {}) {
    const type = meta.surveyType || 'plain';
    const options = (meta.options || []).filter(Boolean);
    const library = await getCardLibrary(contact.id);
    const pool = replyPool(library);
    if ((type === 'single' || type === 'multiple') && options.length) {
      return questions.map(question => {
        if (type === 'single') return { question, answer: pick(options) };
        const count = Math.min(options.length, Math.max(2, randomInt(2, Math.min(3, options.length))));
        const chosen = [...options].sort(() => Math.random() - 0.5).slice(0, count);
        return { question, answer: chosen.join('、') };
      });
    }
    const textPool = [...library.text, ...library.note];
    const cardPool = type === 'card'
      ? ([...library.text, ...library.note, ...library.emoji].length ? [...library.text, ...library.note, ...library.emoji] : pool)
      : (textPool.length ? textPool : pool);
    if (!cardPool.length) return questions.map(question => ({ question, answer: TP.cardlib.CARD_MISSING_HINT }));
    return questions.map(question => ({ question, answer: TP.cardlib.replyTextOf(pick(cardPool)) }));
  }

  async function completeSurveyAnswer(messageId, contact, questions, meta) {
    const delay = Math.max(0, (Number(meta.answerDueAt) || 0) - Date.now());
    if (delay) await sleep(delay);
    const fresh = await TP.db.get('messages', messageId).catch(() => null);
    if (!fresh || fresh.type !== 'survey' || !fresh.meta?.answering) return;
    const answers = await localSurveyAnswers(contact, questions, meta);
    fresh.meta = { ...(fresh.meta || {}), answers, answering: false, answeredAt: Date.now() };
    await TP.db.put('messages', fresh);
    window.dispatchEvent(new CustomEvent('tp:chat-message-updated', { detail: fresh }));
  }

  function scheduleSurveyAnswer(message, contact) {
    if (!message || message.type !== 'survey' || !message.meta?.answering) return;
    const key = message.id;
    if (state.surveyTimers[key]) clearTimeout(state.surveyTimers[key]);
    const delay = Math.max(0, (Number(message.meta.answerDueAt) || 0) - Date.now()) + 120;
    state.surveyTimers[key] = setTimeout(async () => {
      delete state.surveyTimers[key];
      await completeSurveyAnswer(message.id, contact, message.meta.questions || [], message.meta);
    }, delay);
  }

  function warnApiError(err) {
    const now = Date.now();
    console.warn('AI unavailable:', err);
    if (now - state.lastApiWarning > 60000) {
      state.lastApiWarning = now;
      TP.ui.toast(`AI 暂时不可用：${err.message || '网络错误'}`, { type: 'error', duration: 4200, icon: 'cloud' });
    }
  }

  async function getLastUserMessage(contactId) {
    const all = await TP.db.recentMessages(contactId, document.documentElement.classList.contains('low-power') ? 100 : 300);
    for (let i = all.length - 1; i >= 0; i--) {
      if (all[i].sender === 'user') return all[i];
    }
    return null;
  }

  async function pickStolenUserMessage(contactId) {
    const all = await TP.db.recentMessages(contactId, document.documentElement.classList.contains('low-power') ? 100 : 400);
    const pool = all.filter(message => message.sender === 'user'
      && message.type === 'text'
      && String(message.text || '').trim()
      && !message.meta?.viaContactId);
    if (!pool.length) return null;
    let stolen = pick(pool);
    const lastId = state.lastPickup[contactId];
    if (pool.length > 1 && lastId && stolen.id === lastId) stolen = pick(pool.filter(message => message.id !== lastId));
    state.lastPickup[contactId] = stolen.id;
    return stolen;
  }

  async function getCardLibrary(contactId) {
    try {
      // Avatars are never part of the reply pool; skipping them avoids
      // carrying large image data URLs in memory during every role reply.
      const stickerLimit = document.documentElement.classList.contains('low-power') ? 20 : 40;
      const all = (await TP.db.replyCards(contactId, stickerLimit)).map(TP.cardlib.normalizeCard);
      return {
        all,
        text: TP.cardlib.libraryCards(all, contactId, 'text'),
        sticker: TP.cardlib.libraryCards(all, contactId, 'sticker'),
        emoji: TP.cardlib.libraryCards(all, contactId, 'emoji'),
        pat: TP.cardlib.libraryCards(all, contactId, 'pat'),
        note: TP.cardlib.libraryCards(all, contactId, 'note')
      };
    } catch (_) {
      return { all: [], text: [], sticker: [], emoji: [], pat: [], note: [] };
    }
  }

  function cardText(card) {
    return TP.cardlib.replyTextOf(card);
  }

  async function addRoleStickers(contact, library) {
    const b = contact.behavior || {};
    const stickers = library?.sticker || [];
    if (!stickers.length) return;
    const min = clamp(b.stickerMin ?? 1, 1, 5);
    const max = clamp(Math.max(min, b.stickerMax ?? 3), 1, 10);
    const total = randomInt(min, max);
    for (let i = 0; i < total; i++) {
      const card = pick(stickers);
      await sleep(randomInt(420, 850));
      await createRoleMessage(contact, {
        type: 'sticker',
        stickerUrl: card.dataUrl || null,
        stickerEmoji: card.dataUrl ? null : card.front,
        meta: { cardId: card.id, cardKind: 'sticker' }
      });
    }
  }

  async function addRolePat(contact, library) {
    const pats = library?.pat || [];
    if (!pats.length) return;
    const card = pick(pats);
    await sleep(randomInt(300, 700));
    await createRoleMessage(contact, { type: 'pat', text: cardText(card), meta: { cardId: card.id, cardKind: 'pat' } });
  }

  async function addRoleEmoji(contact, library) {
    const emojis = library?.emoji || [];
    if (!emojis.length) return;
    const card = pick(emojis);
    await sleep(randomInt(240, 600));
    await createRoleMessage(contact, { type: 'emoji', text: card.front || cardText(card), meta: { cardId: card.id, cardKind: 'emoji' } });
  }

  function scheduleRecall(contact, message) {
    const chance = clamp(contact.behavior?.recallChance ?? 7, 0, 20);
    if (!chance || Math.random() * 100 >= chance) return;
    if (!['text', 'sticker', 'emoji', 'pat', 'image', 'listen'].includes(message.type)) return;
    const delay = randomInt(1500, 4200);
    setTimeout(async () => {
      try {
        const fresh = await TP.db.get('messages', message.id);
        if (!fresh || fresh.recalled) return;
        fresh.recalled = true;
        fresh.recalledAt = Date.now();
        await TP.db.put('messages', fresh);
        window.dispatchEvent(new CustomEvent('tp:chat-message-updated', { detail: fresh }));
      } catch (_) {}
    }, delay);
  }

  async function sendRoleTransfer(contactId, amount, note = '') {
    const contact = await TP.db.get('contacts', contactId).catch(() => null);
    if (!contact || !TP.money) return null;
    return createRoleMessage(contact, {
      type: 'transfer', text: '转账',
      meta: { transfer: { amount: Math.max(1, Math.round(Number(amount) || 0)), note, status: 'pending', from: 'role', to: 'user' } }
    });
  }

  async function resolveRoleTransfer(messageId, accept) {
    const message = await TP.db.get('messages', messageId).catch(() => null);
    if (!message || message.type !== 'transfer') return false;
    const transfer = message.meta?.transfer;
    if (!transfer || transfer.from !== 'role' || transfer.status !== 'pending') return false;
    transfer.status = accept ? 'accepted' : 'returned';
    message.meta = { ...(message.meta || {}), transfer };
    await TP.db.put('messages', message);
    if (accept && TP.money) {
      const contact = await TP.db.get('contacts', message.contactId).catch(() => null);
      await TP.money.addMoney(transfer.amount, `角色转账 · ${contact?.userRemark || contact?.name || '角色'}`, { source: 'transfer', messageId });
    }
    window.dispatchEvent(new CustomEvent('tp:chat-message-updated', { detail: message }));
    return true;
  }

  async function createRoleMessage(contact, payload) {
    // A user lock blocks every normal role message, including delayed replies,
    // proactive messages and sticker/emoji follow-ups. System unlock requests
    // and paper notes use createMessage() and remain allowed.
    const activeLock = await isChatLocked(contact.id).catch(() => null);
    if (activeLock) return null;
    const message = {
      id: uid('m'),
      contactId: contact.id,
      sender: 'role',
      type: payload.type || 'text',
      text: payload.text || '',
      quote: payload.quote || null,
      imageUrl: payload.imageUrl || null,
      stickerUrl: payload.stickerUrl || null,
      stickerEmoji: payload.stickerEmoji || null,
      meta: payload.meta || {},
      createdAt: Date.now(),
      read: isActiveChat(contact.id)
    };
    await TP.db.put('messages', message);
    if (!message.read) await bumpUnread(contact.id);
    await touchContact(contact.id);
    emitMessage(message);
    if (TP.notify) TP.notify.onRoleMessage(contact, message);
    scheduleRecall(contact, message);
    return message;
  }

  function typingLead(delay) {
    return Math.min(1800, Math.max(500, Math.round(delay * 0.25)));
  }

  async function replySequence(contact, userMessage) {
    if (await isChatLocked(contact.id)) return;
    const b = contact.behavior || {};
    // 已读不回：触发后不产生任何角色回复，只发送系统通知。
    if (b.readNoReply && Math.random() * 100 < clamp(b.readNoReplyChance ?? 2, 1, 5)) {
      await sleep(randomInt(500, 1100));
      await createMessage(contact.id, {
        sender: 'system',
        type: 'event',
        text: `【${contact.name}已读不回】`,
        meta: { readNoReply: true }
      });
      TP.ui.toast(`【${contact.name}已读不回】`, { icon: 'message', duration: 3400 });
      if (TP.notify) TP.notify.readNoReply(contact);
      emitReplying(contact.id, false);
      return;
    }
    state.busy[contact.id] = true;
    try {
      const library = await getCardLibrary(contact.id);
      const pool = replyPool(library);

      // 字卡池为空（常见于只有系统自带 emoji）：不生成任何内容，只发送“字卡未添加”提示。
      if (!pool.length) {
        await sleep(randomInt(400, 900));
        emitTyping(contact.id, true);
        await sleep(randomInt(500, 900));
        emitTyping(contact.id, false);
        const lastUser = await getLastUserMessage(contact.id);
        const quote = lastUser && lastUser.type === 'text' && lastUser.text
          ? { sender: 'user', text: lastUser.text, name: TP.settings.user.name }
          : null;
        await createRoleMessage(contact, {
          type: 'text', text: TP.cardlib.CARD_MISSING_HINT, quote,
          meta: { cardMissing: true }
        });
        return;
      }

      // 角色主动打来电话：按行为设置的概率，在同一冷却期内最多触发一次。
      // 已经在通话 / 视频 / 来电界面中时，绝不再发第二个邀请。
      const callCooldown = 3 * 60 * 1000;
      const busyWithCall = !!(state.activeCall || document.querySelector('.call-screen'));
      if (!busyWithCall && (!state.lastRoleCall[contact.id] || Date.now() - state.lastRoleCall[contact.id] > callCooldown)) {
        if (Math.random() * 100 < clamp(b.callVoiceChance ?? 15, 0, 20)) {
          state.lastRoleCall[contact.id] = Date.now();
          // 先正常回复这条消息，再打来电话，避免用户最后一条消息没有字卡回应。
          emitTyping(contact.id, true);
          await sleep(randomInt(350, 700));
          emitTyping(contact.id, false);
          await createRoleMessage(contact, cardPayload(pick(pool)));
          await sleep(randomInt(500, 900));
          openIncomingCall(contact, false);
          return;
        }
        if (Math.random() * 100 < clamp(b.callVideoChance ?? 15, 0, 20)) {
          state.lastRoleCall[contact.id] = Date.now();
          emitTyping(contact.id, true);
          await sleep(randomInt(350, 700));
          emitTyping(contact.id, false);
          await createRoleMessage(contact, cardPayload(pick(pool)));
          await sleep(randomInt(500, 900));
          openIncomingCall(contact, true);
          return;
        }
      }

      const wantsText = Math.random() * 100 < Number(b.textChance ?? 90);
      if (!wantsText) {
        const otherCards = pool.filter(card => card.kind !== 'text' && card.kind !== 'note');
        if (otherCards.length) {
          await sleep(randomInt(700, 1400));
          emitTyping(contact.id, true);
          await sleep(randomInt(500, 1100));
          emitTyping(contact.id, false);
          await createRoleMessage(contact, cardPayload(pick(otherCards)));
          await maybeAutoPhoneCheck(contact);
          return;
        }
        // 没有其他类型字卡时仍然回复文字，避免用户发消息后角色完全没有回应。
      }
      const min = clamp(b.repliesMin || 1, 1, 5);
      const max = clamp(Math.max(min, b.repliesMax || 2), 1, 10);
      const count = randomInt(min, max);
      const delayMin = clamp(b.delayMin || 2, 1, 60);
      const delayMax = clamp(Math.max(delayMin, b.delayMax || 8), 1, 720);
      const firstDelayMs = randomInt(delayMin * 1000, delayMax * 1000);
      const lead = typingLead(firstDelayMs);
      await sleep(Math.max(0, firstDelayMs - lead));
      emitTyping(contact.id, true);
      await sleep(lead);

      const textPool = [...library.text, ...library.note];
      for (let i = 0; i < count; i++) {
        const lastUser = await getLastUserMessage(contact.id);
        const quote = lastUser && Math.random() * 100 < clamp(b.quoteChance || 30, 10, 100) && lastUser.type !== 'sticker' && lastUser.type !== 'image'
          ? { sender: 'user', text: lastUser.text, name: TP.settings.user.name }
          : null;
        let payload;
        if (textPool.length) {
          const textCard = pick(textPool);
          let replyText = cardText(textCard);
          let emojiCard = null;
          if (library.emoji.length && Math.random() * 100 < clamp(b.emojiWithTextChance ?? 15, 10, 20)) {
            emojiCard = pick(library.emoji);
            replyText = `${replyText} ${emojiCard.front || cardText(emojiCard)}`.trim();
          }
          payload = {
            type: 'text', text: replyText, quote,
            meta: { cardId: textCard.id, cardKind: textCard.kind, ...(emojiCard ? { emojiCardId: emojiCard.id } : {}) }
          };
        } else {
          // 没有文字 / 备注字卡时，仍然从字卡库随机抽取任意一类的素材发送。
          payload = cardPayload(pick(pool));
          payload.quote = quote;
        }
        emitTyping(contact.id, false);
        await createRoleMessage(contact, payload);
        if (i < count - 1) {
          await sleep(randomInt(850, 1800));
          emitTyping(contact.id, true);
          await sleep(randomInt(600, 1200));
        }
      }
      if (library.sticker.length && Math.random() * 100 < clamp(b.stickerChance ?? 25, 10, 50)) {
        await addRoleStickers(contact, library);
      }
      if (library.pat.length && Math.random() * 100 < clamp(b.patChance ?? 15, 10, 30)) {
        await addRolePat(contact, library);
      }
      if (library.emoji.length && Math.random() * 100 < clamp(b.emojiAloneChance ?? 12, 10, 20)) {
        await addRoleEmoji(contact, library);
      }
      // 拾取聊天记录：随机偷走用户说过的一句话，作为角色消息发出，不写入字卡库。
      if (b.chatPickup && Math.random() * 100 < clamp(b.chatPickupChance ?? 8, 1, 20)) {
        const stolen = await pickStolenUserMessage(contact.id);
        if (stolen) {
          await sleep(randomInt(800, 1500));
          emitTyping(contact.id, true);
          await sleep(randomInt(500, 900));
          emitTyping(contact.id, false);
          await createMessage(contact.id, {
            sender: 'system',
            type: 'event',
            text: `【拾取】${contact.name}拾取了你刚才说过的一句话。`,
            meta: { pickedNotice: true, originalMessageId: stolen.id }
          });
          await createRoleMessage(contact, {
            type: 'text',
            text: stolen.text,
            meta: { pickedFromUser: true, originalMessageId: stolen.id }
          });
        }
      }
      if (Math.random() * 100 < clamp(b.avatarRequestChance ?? 5, 1, 10)) {
        await requestAvatarChange(contact.id);
      }
      if (Math.random() * 100 < clamp(b.userAvatarRequestChance ?? 5, 2, 10)) {
        await requestUserAvatarChange(contact.id);
      }
      await maybeAutoPhoneCheck(contact);
    } catch (err) {
      console.error('Reply sequence failed:', err);
      emitTyping(contact.id, false);
      try {
        await createRoleMessage(contact, {
          type: 'text',
          text: TP.cardlib.CARD_MISSING_HINT,
          meta: { cardMissing: true, fallback: true }
        });
      } catch (_) {}
    } finally {
      emitTyping(contact.id, false);
      emitReplying(contact.id, false);
      state.busy[contact.id] = false;
    }
  }

  async function send(contact, payload, { respond = true } = {}) {
    const userLock = await activeUserLock(contact.id);
    const locked = userLock || await isChatLocked(contact.id);
    // User locks allow the user to keep sending; the role simply cannot reply.
    if (locked && !userLock && locked.lockedBy !== 'user') return { blocked: true, lock: locked };
    const message = await createMessage(contact.id, {
      sender: 'user',
      type: payload.type || 'text',
      text: payload.text || '',
      quote: payload.quote || null,
      imageUrl: payload.imageUrl,
      stickerUrl: payload.stickerUrl,
      stickerEmoji: payload.stickerEmoji,
      meta: payload.meta || {}
    });
    if (respond && !(locked && locked.lockedBy === 'user')) {
      const fresh = await TP.db.get('contacts', contact.id);
      if (fresh) {
        emitReplying(contact.id, true);
        replySequence(fresh, message).catch(err => console.error(err));
      }
    }
    return message;
  }

  async function sendSurvey(contact, questions, surveyMeta = {}) {
    const userLock = await activeUserLock(contact.id);
    const locked = userLock || await isChatLocked(contact.id);
    if (locked && !userLock && locked.lockedBy !== 'user') return { blocked: true };
    const meta = {
      questions,
      surveyType: surveyMeta.surveyType || 'plain',
      options: Array.isArray(surveyMeta.options) ? surveyMeta.options.filter(Boolean) : [],
      answers: [],
      answering: true,
      answerDueAt: Date.now() + 20000
    };
    const message = await createMessage(contact.id, {
      sender: 'user',
      type: 'survey',
      text: '发来一份问卷',
      meta
    });
    // The 20-second answer is written back into this same survey message;
    // no separate chat bubble is created.
    scheduleSurveyAnswer(message, contact);
    return message;
  }

  async function proactive(contactId) {
    const contact = await TP.db.get('contacts', contactId);
    if (!contact || state.busy[contactId]) return false;
    if (Math.random() * 100 >= clamp(contact.behavior?.proactiveChance ?? 18, 5, 50)) return false;
    if (await isChatLocked(contactId)) return false;
    const all = await TP.db.recentMessages(contactId, document.documentElement.classList.contains('low-power') ? 50 : 200);
    const last = all[all.length - 1];
    if (last && last.sender === 'role' && Date.now() - last.createdAt < 1000 * 60 * 3) return false;
    const library = await getCardLibrary(contactId);
    const pool = replyPool(library);
    // 没有可用字卡时不主动发消息，避免任何非字卡文案。
    if (!pool.length) return false;
    state.busy[contactId] = true;
    try {
      emitTyping(contactId, true);
      const payload = cardPayload(pick(pool));
      await sleep(randomInt(600, 1600));
      emitTyping(contactId, false);
      await createRoleMessage(contact, payload);
      return true;
    } finally {
      emitTyping(contactId, false);
      state.busy[contactId] = false;
    }
  }

  /* ---------------- phone check & locks ---------------- */
  async function getLock(id) {
    return TP.db.get('locks', id);
  }

  async function activeUserLock(contactId) {
    const locks = await TP.db.all('locks').catch(() => []);
    return locks.find(l => l.targetContactId === contactId && l.status === 'active' && l.lockedBy === 'user') || null;
  }

  async function isChatLocked(contactId) {
    const locks = await TP.db.all('locks');
    const now = Date.now();
    // A user lock must win over any stale role lock: it is the lock that
    // deliberately leaves the user able to send.
    const active = locks.find(l => l.targetContactId === contactId && l.status === 'active' && l.lockedBy === 'user')
      || locks.find(l => l.targetContactId === contactId && l.status === 'active');
    if (!active) return null;
    if (active.expiresAt && active.expiresAt <= now) {
      active.status = 'ended';
      active.endedAt = now;
      active.endReason = 'expired';
      await TP.db.put('locks', active);
      return null;
    }
    if (active.lockedBy === 'user') return { ...active, requesterName: '你' };
    const requester = await TP.db.get('contacts', active.requesterId);
    return { ...active, requesterName: requester ? requester.name : '对方' };
  }

  async function lockChatByUser(contactId) {
    const current = await isChatLocked(contactId);
    if (current) {
      TP.ui.toast('这段聊天已经被锁定', { type: 'default' });
      return false;
    }
    const now = Date.now();
    const lock = {
      id: uid('lock'),
      lockedBy: 'user',
      targetContactId: contactId,
      status: 'active',
      createdAt: now,
      lockedAt: now,
      noteDue: now + randomInt(10, 25) * 60 * 1000,
      unlockDue: now + randomInt(30, 90) * 60 * 1000,
      unlockRequestPending: false
    };
    await TP.db.put('locks', lock);
    await createMessage(contactId, {
      sender: 'system',
      type: 'event',
      text: '你锁定了这段聊天。TA 可以申请解除，也会偶尔给你留一张纸条。',
      meta: { lockId: lock.id, userLockStarted: true }
    });
    emitLockChange();
    TP.ui.toast('已锁定这段聊天', { type: 'success' });
    return true;
  }

  async function toggleUserLock(contactId) {
    const locks = await TP.db.all('locks');
    const active = locks.find(l => l.lockedBy === 'user' && l.targetContactId === contactId && l.status === 'active');
    if (active) return unlockUserLock(active.id);
    return lockChatByUser(contactId);
  }

  async function unlockUserLock(lockId) {
    const lock = await getLock(lockId);
    if (!lock || lock.lockedBy !== 'user' || lock.status !== 'active') return false;
    lock.status = 'ended';
    lock.endedAt = Date.now();
    lock.endReason = 'user-unlocked';
    lock.unlockRequestPending = false;
    await TP.db.put('locks', lock);
    await createMessage(lock.targetContactId, {
      sender: 'system', type: 'event',
      text: '你解除了这段聊天的锁定。',
      meta: { lockId, userLockEnded: true }
    });
    emitLockChange();
    TP.ui.toast('聊天锁已解除', { type: 'success' });
    return true;
  }

  async function requestUserLockUnlock(lockId) {
    const lock = await getLock(lockId);
    if (!lock || lock.lockedBy !== 'user' || lock.status !== 'active' || lock.unlockRequestPending) return false;
    const contact = await TP.db.get('contacts', lock.targetContactId);
    if (!contact) return false;
    lock.unlockRequestPending = true;
    lock.unlockRequestedAt = Date.now();
    lock.unlockPromptedAt = 0;
    await TP.db.put('locks', lock);
    const message = await createMessage(lock.targetContactId, {
      sender: 'system', type: 'event',
      text: `${contact.name} 想请你解除聊天锁定。`,
      meta: { lockId, userLockUnlockRequest: true }
    });
    window.dispatchEvent(new CustomEvent('tp:user-lock-request', { detail: { contactId: lock.targetContactId, lockId, message } }));
    return true;
  }

  async function resolveUserLockUnlock(lockId, agree) {
    const lock = await getLock(lockId);
    if (!lock || lock.lockedBy !== 'user' || lock.status !== 'active') return false;
    const contact = await TP.db.get('contacts', lock.targetContactId);
    const pending = await TP.db.recentMessages(lock.targetContactId, 100);
    for (const message of pending) {
      if (message.meta?.userLockUnlockRequest && !message.meta?.userLockResolved) {
        message.meta = { ...message.meta, userLockResolved: true, userLockAccepted: !!agree };
        await TP.db.put('messages', message);
      }
    }
    if (agree) {
      lock.status = 'ended';
      lock.endedAt = Date.now();
      lock.endReason = 'user-unlock-request';
      lock.unlockRequestPending = false;
      await TP.db.put('locks', lock);
      await createMessage(lock.targetContactId, {
        sender: 'system', type: 'event',
        text: `你同意了${contact ? contact.name : '对方'}的解除申请，聊天锁已解除。`,
        meta: { lockId, userLockEnded: true }
      });
      emitLockChange();
      TP.ui.toast('已解除聊天锁定', { type: 'success' });
      return true;
    }
    lock.unlockRequestPending = false;
    lock.unlockDeclinedAt = Date.now();
    lock.unlockDue = Date.now() + randomInt(30, 90) * 60 * 1000;
    await TP.db.put('locks', lock);
    await createMessage(lock.targetContactId, {
      sender: 'system', type: 'event',
      text: `你暂时没有解除聊天锁定。`,
      meta: { lockId, userLockDeclined: true }
    });
    emitLockChange();
    TP.ui.toast('继续保留聊天锁', { type: 'default' });
    return false;
  }

  function localDayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function openConfiscateGame(contact) {
    const today = localDayKey();
    const records = await TP.db.getMeta('confiscateGame', {}).catch(() => ({}));
    if (records && records[contact.id] === today) {
      TP.ui.toast('今天已经玩过了，明天 0 点自动刷新', { type: 'default', duration: 2600 });
      return;
    }
    // Reserve today's attempt immediately so reopening cannot duplicate rewards.
    records[contact.id] = today;
    await TP.db.setMeta('confiscateGame', records).catch(() => {});
    const spots = [
      ['wallet', '钱包'], ['pocket', '口袋'], ['sofa', '沙发'],
      ['wardrobe', '衣柜'], ['bedside', '床头'], ['table', '茶几']
    ];
    // 30% chance this character hid nothing today.
    const totalMoney = Math.random() < 0.3 ? 0 : randomInt(1, 20000);
    let remaining = totalMoney;
    let seized = 0;
    let seconds = 60;
    let ended = false;
    const lines = ['不好我的私房钱！', '呜呜呜老婆把钱留给我一点', '好吧，我的私房钱你都可以拿走', '再给我留有一点点呗…老婆。'];
    // Music / white noise must pause for the game and stay paused afterwards.
    const music = TP.music?.player?.audio;
    if (music && !music.paused) music.pause();
    if (TP.whitenoise?.isPlaying?.()) TP.whitenoise.pause();
    const handle = TP.ui.modal(`<div class="confiscate-game">
      <div class="confiscate-person">
        <div class="confiscate-avatar">${TP.ui.avatar(contact, 92)}</div>
        <span class="confiscate-bubble" id="confiscateBubble" hidden></span>
      </div>
      <h3>收缴 ${esc(displayName(contact))} 的私房钱</h3>
      <p class="confiscate-hint">60 秒内点开六个藏钱的地方，能搜到多少看运气。</p>
      <div class="confiscate-timer"><strong id="confiscateTimer">60</strong><span>秒</span></div>
      <div class="confiscate-grid">${spots.map(([key, label]) => `<button data-confiscate="${key}"><span>${TP.icon('search', 19)}</span><strong>${label}</strong><small>点击搜刮</small></button>`).join('')}</div>
      <p class="confiscate-total">已收缴 <strong id="confiscateTotal">¥0</strong></p>
      <button class="btn btn-ghost btn-sm confiscate-end" id="confiscateEnd">提前结束</button>
      <div class="confiscate-result" id="confiscateResult" hidden></div>
    </div>`, { type: 'center', className: 'confiscate-card', dismissible: false });
    const timerEl = handle.card.querySelector('#confiscateTimer');
    const totalEl = handle.card.querySelector('#confiscateTotal');
    const resultEl = handle.card.querySelector('#confiscateResult');
    const bubbleEl = handle.card.querySelector('#confiscateBubble');
    const buttons = Array.from(handle.card.querySelectorAll('[data-confiscate]'));
    const finish = async (reason = 'timeout') => {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      buttons.forEach(btn => { btn.disabled = true; });
      const title = reason === 'early' ? '提前结束' : reason === 'all' ? '搜刮结束' : '时间到';
      resultEl.hidden = false;
      resultEl.innerHTML = `<strong>${title}</strong><span>这次一共收缴 ¥${seized.toLocaleString()}${seized === 0 ? '（没有找到私房钱）' : ''}</span>`;
      timerEl.textContent = '0';
      if (seized > 0 && TP.money) {
        await TP.money.addMoney(seized, `收缴私房钱 · ${displayName(contact)}`, { source: 'confiscate', contactId: contact.id }).catch(() => {});
      }
      await createMessage(contact.id, {
        sender: 'system', type: 'event',
        text: seized ? `【出气玩法】你收缴了${displayName(contact)}的私房钱 ¥${seized.toLocaleString()}，已存入钱包。` : `【出气玩法】这次没有找到${displayName(contact)}的私房钱。`,
        meta: { confiscateGame: true, amount: seized }
      }).catch(() => {});
      setTimeout(() => { try { handle.close(); } catch (_) {} }, 1600);
    };
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        if (ended || btn.disabled) return;
        btn.disabled = true;
        const amount = remaining > 0 ? randomInt(0, remaining) : 0;
        remaining -= amount;
        seized += amount;
        btn.querySelector('small').textContent = `+ ¥${amount.toLocaleString()}`;
        btn.classList.add(amount > 0 ? 'found' : 'empty');
        totalEl.textContent = `¥${seized.toLocaleString()}`;
        if (bubbleEl) {
          bubbleEl.textContent = lines[Math.floor(Math.random() * lines.length)];
          bubbleEl.hidden = false;
          clearTimeout(bubbleEl._hideTimer);
          bubbleEl._hideTimer = setTimeout(() => { bubbleEl.hidden = true; }, 2200);
        }
        if (buttons.every(b => b.disabled)) setTimeout(() => finish('all'), 500);
      });
    });
    handle.card.querySelector('#confiscateEnd').addEventListener('click', () => finish('early'));
    const timer = setInterval(() => {
      if (!handle.card.isConnected) { clearInterval(timer); return; }
      seconds--;
      timerEl.textContent = String(Math.max(0, seconds));
      if (seconds <= 0) finish('timeout');
    }, 1000);
  }

  async function sendUserLockNote(contactId) {
    const locks = await TP.db.all('locks');
    const lock = locks.find(l => l.lockedBy === 'user' && l.targetContactId === contactId && l.status === 'active');
    if (!lock) return false;
    const contact = await TP.db.get('contacts', contactId);
    if (!contact) return false;
    const library = await getCardLibrary(contactId);
    const pool = replyPool(library).filter(card => card && (card.front || card.text || card.back));
    const card = pool.length ? pick(pool) : null;
    const text = card ? (card.front || card.text || card.back || '') : '只是想告诉你，我还在。';
    const message = await createMessage(contactId, {
      sender: 'system', type: 'event', text: '',
      meta: {
        lockId: lock.id,
        userLockNote: true,
        noteText: text.slice(0, 2000),
        noteKind: card?.kind || 'text',
        noteTime: Date.now()
      }
    });
    lock.noteDue = Date.now() + randomInt(10, 25) * 60 * 1000;
    await TP.db.put('locks', lock);
    window.dispatchEvent(new CustomEvent('tp:user-lock-note', { detail: { contactId, message } }));
    return true;
  }

  async function approveLock(lockId) {
    const lock = await getLock(lockId);
    if (!lock || lock.status !== 'pending') return false;
    lock.status = 'active';
    lock.approvedAt = Date.now();
    lock.expiresAt = Date.now() + (lock.duration || 20 * 60 * 1000);
    await TP.db.put('locks', lock);
    const requester = await TP.db.get('contacts', lock.requesterId);
    const target = await TP.db.get('contacts', lock.targetContactId);
    await createMessage(lock.targetContactId, {
      sender: 'system',
      type: 'event',
      text: `你同意了${requester ? requester.name : '对方'}的锁定申请。这段聊天将在 20 分钟后解锁。`,
      meta: { lockId }
    });
    await createMessage(lock.requesterId, {
      sender: 'system',
      type: 'event',
      text: `你已获得与「${target ? target.name : '对方'}」聊天的锁定时权限。`,
      meta: { lockId }
    });
    emitLockChange();
    TP.ui.toast('已同意锁定申请', { type: 'success' });
    return true;
  }

  async function requestUnlock(lockId) {
    const lock = await getLock(lockId);
    if (!lock || lock.status !== 'active') return false;
    if (lock.unlockRequestedAt) {
      TP.ui.toast('已经申请过解除，请等待对方回应', { type: 'default' });
      return false;
    }
    lock.unlockRequestedAt = Date.now();
    await TP.db.put('locks', lock);
    const requester = await TP.db.get('contacts', lock.requesterId);
    const target = await TP.db.get('contacts', lock.targetContactId);
    await createMessage(lock.targetContactId, {
      sender: 'system',
      type: 'event',
      text: `你向${requester ? requester.name : '对方'}申请提前解除聊天锁定。`,
      meta: { lockId, unlockRequest: true }
    });
    await createMessage(lock.requesterId, {
      sender: 'system',
      type: 'event',
      text: `你对与「${target ? target.name : '对方'}」的聊天锁定，收到了提前解除申请。`,
      meta: { lockId }
    });
    emitLockChange();
    TP.ui.toast('已发送解除申请，等待回应…');
    await sleep(randomInt(900, 2000));
    const fresh = await getLock(lockId);
    if (!fresh || fresh.status !== 'active') return false;
    const agree = Math.random() < 0.5;
    if (agree) {
      await unlockLock(lockId, 'unlock-request');
      TP.ui.toast(`${requester ? requester.name : '对方'} 同意了提前解除申请`, { type: 'success' });
    } else {
      fresh.unlockDeclinedAt = Date.now();
      await TP.db.put('locks', fresh);
      await createMessage(lock.targetContactId, {
        sender: 'system',
        type: 'event',
        text: `${requester ? requester.name : '对方'} 拒绝了你的提前解除申请。`,
        meta: { lockId, unlockDeclined: true }
      });
      emitLockChange();
      TP.ui.toast(`${requester ? requester.name : '对方'} 拒绝了提前解除申请`, { type: 'error' });
    }
    return agree;
  }

  async function unlockLock(lockId, reason = 'force') {
    const lock = await getLock(lockId);
    if (!lock || !['pending', 'active'].includes(lock.status)) return false;
    lock.status = 'ended';
    lock.endedAt = Date.now();
    lock.endReason = reason;
    await TP.db.put('locks', lock);
    await createMessage(lock.targetContactId, {
      sender: 'system',
      type: 'event',
      text: reason === 'declined' ? '你拒绝了这次聊天锁定申请。'
        : reason === 'unlock-request' ? '聊天锁定已被提前解除。'
        : '这段聊天的锁定已被强行解除。',
      meta: { lockId }
    });
    emitLockChange();
    TP.ui.toast(reason === 'declined' ? '已拒绝锁定申请' : '聊天锁已解除', { type: 'success' });
    return true;
  }

  async function maybeAutoPhoneCheck(contact) {
    const b = contact.behavior || {};
    if (!b.phoneCheck) return;
    if (!isActiveChat(contact.id)) return;
    if (Date.now() - (state.lastAutoCheck[contact.id] || 0) < 3 * 60 * 1000) return;
    if (Math.random() * 100 >= clamp(b.phoneCheckAuto || 10, 1, 30)) return;
    state.lastAutoCheck[contact.id] = Date.now();
    await sleep(randomInt(2200, 4800));
    if (!isActiveChat(contact.id)) return;
    await runPhoneCheck(contact.id, { auto: true });
  }

  async function runPhoneCheck(contactId, { auto = false } = {}) {
    const contact = await TP.db.get('contacts', contactId);
    if (!contact) return;
    if (!isActiveChat(contactId)) return;
    if (!contact.behavior?.phoneCheck) {
      TP.ui.toast('TA 还没有查看你手机的权限，请先在角色行为里开启', { type: 'error' });
      return;
    }
    const [contacts, locks] = await Promise.all([TP.db.all('contacts'), TP.db.all('locks')]);
    const others = contacts.filter(c => c.id !== contactId);
    if (!others.length) {
      TP.ui.toast('手机里还没有另一个联系人可以查看', { type: 'error' });
      return;
    }
    const actions = contact.behavior.phoneCheckActions || {};
    const allowed = [];
    if (actions.lockChat) allowed.push('lock');
    if (actions.sendAsUser) allowed.push('send');
    if (!allowed.length) {
      TP.ui.toast('TA 的查手机权限里没有开启任何操作', { type: 'error' });
      return;
    }
    // 开启两项时随机选择一项或全选；只开启一项时只能执行那一项。
    const selectedActions = allowed.length > 2
      ? allowed
      : (allowed.length === 2 && Math.random() < 0.5 ? [pick(allowed)] : allowed);
    const needsConsent = selectedActions.some(action => action === 'lock' ? !actions.noConsentLock : !actions.noConsentSend);
    if (needsConsent) {
      const allow = await TP.ui.dialog({
        title: `${contact.name} 想查看你的手机`,
        message: `${contact.name} 想查看你的手机。是否允许？选择「不允许」后TA不会进行任何操作。`,
        confirmText: '允许',
        cancelText: '不允许'
      });
      if (!allow) {
        await createMessage(contactId, {
          sender: 'system',
          type: 'event',
          text: `【查手机】你拒绝了${contact.name}查看手机。`,
          meta: { phoneCheck: true, denied: true }
        });
        return;
      }
    }
    if (!isActiveChat(contactId)) return;
    setPhoneCheckLock(true);
    try {
    await createMessage(contactId, {
      sender: 'system',
      type: 'event',
      text: `【查手机】${contact.name}拿起了你的手机……`,
      meta: { phoneCheck: true }
    });
    if (!auto) TP.ui.toast(`${contact.name}正在查看你的手机…`);
    await sleep(randomInt(900, 1700));

    for (const action of selectedActions) {
    if (action === 'lock') {
      // 联系人达到 3 位及以上时，随机抽取一位联系人锁定；否则锁住唯一的那个人。
      const activeTargetIds = new Set(locks.filter(l => l.status === 'active').map(l => l.targetContactId));
      const unlocked = others.filter(o => !activeTargetIds.has(o.id));
      const pool = others.length >= 3 ? others : (unlocked.length ? unlocked : others);
      const target = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
      if (!target) {
        await createMessage(contactId, {
          sender: 'system',
          type: 'event',
          text: `【查手机】${contact.name}想锁住一段聊天，但手机里没有其他联系人。`,
          meta: { phoneCheck: true }
        });
        continue;
      }
      const instantLock = actions.noConsentLock === true;
      const lock = {
        id: uid('lock'),
        requesterId: contact.id,
        targetContactId: target.id,
        status: instantLock ? 'active' : 'pending',
        createdAt: Date.now(),
        duration: 20 * 60 * 1000,
        expiresAt: instantLock ? Date.now() + 20 * 60 * 1000 : null
      };
      await TP.db.put('locks', lock);
      await createMessage(contactId, {
        sender: 'system',
        type: 'lock',
        text: instantLock
          ? `${contact.name}锁定了你与「${target.name}」的聊天 20 分钟。`
          : `${contact.name}想锁定你与「${target.name}」的聊天 20 分钟。`,
        meta: { lockId: lock.id, requesterName: contact.name, targetName: target.name }
      });
      TP.ui.toast(
        instantLock ? `已锁定与「${target.name}」的聊天 20 分钟` : `${contact.name}申请锁定与「${target.name}」的聊天`,
        { type: 'default', icon: 'lock', duration: 3200 }
      );
    } else if (action === 'send') {
      const target = pick(others);
      const cards = await TP.db.replyCards(target.id, document.documentElement.classList.contains('low-power') ? 20 : 40);
      const card = TP.cardlib.pickFrom(cards, target.id, ['text', 'note', 'emoji']);
      if (!card) {
        await createMessage(contactId, {
          sender: 'system',
          type: 'event',
          text: `【查手机】${contact.name}想用你的手机给「${target.name}」发消息，但字卡库里没有可用字卡。`,
          meta: { phoneCheck: true }
        });
        emitLockChange();
        continue;
      }
      const line = TP.cardlib.replyTextOf(card);
      await createMessage(target.id, {
        sender: 'user',
        type: 'text',
        text: line,
        meta: { viaContactId: contact.id, viaContactName: contact.name, cardId: card.id, cardKind: card.kind }
      });
      await createMessage(contactId, {
        sender: 'system',
        type: 'event',
        text: `【查手机】${contact.name}用你的手机给「${target.name}」发了一条消息：「${line}」`,
        meta: { phoneCheck: true }
      });
      TP.ui.toast(`${contact.name}以你的名义给「${target.name}」发了消息`, { duration: 3200 });
    }
    }
    emitLockChange();
    } finally {
      setPhoneCheckLock(false);
    }
  }

  /* ---------------- chat message rendering ---------------- */
  function displayName(person) {
    return (person && (person.userRemark || person.name)) || '角色';
  }

  function typeLabel(message) {
    if (message.type === 'image') return '[图片]';
    if (message.type === 'sticker') return message.stickerEmoji || '[表情包]';
    if (message.type === 'survey') return '[问卷调查]';
    if (message.type === 'transfer') return '[转账]';
    if (message.type === 'redpacket') return '[红包]';
    if (message.type === 'emoji') return message.text || '[emoji]';
    if (message.type === 'pat') return message.text || '[拍一拍]';
    if (message.type === 'listen') return '[一起听邀请]';
    return message.text || '';
  }

  function forceBubbleCss(css) {
    let source = TP.util.sanitizeBubbleCss(css).trim();
    if (source && !source.includes('{')) source = `.bubble { ${source} }`;
    // Protect url(...) values (especially data: URLs containing ';' or '}')
    // before scoping and !important injection. Otherwise the property regex
    // cuts a data URL at its first semicolon and the image disappears.
    const urls = [];
    source = source.replace(/url\s*\((?:[^()]|\([^()]*\))*\)/gi, match => {
      urls.push(match);
      return `__TP_BUBBLE_URL_${urls.length - 1}__`;
    });
    // Parenthesised functions such as linear-gradient(...) must survive the
    // property injector too; otherwise `(180deg, rgba(...)` is split at the
    // comma/semicolon and the whole background-image declaration is dropped.
    const funcs = [];
    source = source.replace(/[a-z-]+\s*\((?:[^()]|\([^()]*\))*\)/gi, match => {
      funcs.push(match);
      return `__TP_BUBBLE_FN_${funcs.length - 1}__`;
    });
    const scoped = source.replace(/([^{}]+)\{/g, (match, selector) => {
      const sel = selector.trim();
      if (!sel || sel.startsWith('@') || sel.includes('#chatMessages') || sel.includes('.hb-chat-page')) return match;
      const parts = sel.split(',').map(part => `#chatMessages ${part.trim()}`).join(', ');
      return `${parts} {`;
    });
    const injected = scoped.replace(/([a-zA-Z-]+)\s*:\s*([^;{}]+)(;|(?=}))/g, (match, prop, value, end) => {
      const val = value.trim();
      if (!val || /!important/i.test(val)) return match;
      return `${prop}: ${val} !important${end === ';' ? ';' : ''}`;
    });
    const restored = injected
      .replace(/__TP_BUBBLE_FN_(\d+)__/g, (_, index) => funcs[Number(index)] || '')
      .replace(/__TP_BUBBLE_URL_(\d+)__/g, (_, index) => urls[Number(index)] || '');
    return restored;
  }
  const BUBBLE_TYPE_GUARD = '.bubble.message:is(.bubble-sticker, .bubble-media, .bubble-emoji-alone, .bubble-survey, .bubble-listen)';

  // Cache the parsed style text. Re-emitting the same multi-KB custom CSS on
  // every chat open/sync makes WebKit re-parse rules and re-request images,
  // which is a real memory spike on iPhone.
  const bubbleCssCache = new Map();

  function bubbleCssText(css) {
    if (!css) return '';
    const key = String(css);
    if (bubbleCssCache.has(key)) return bubbleCssCache.get(key);
    const processed = forceBubbleCss(css);
    const text = [
      `${BUBBLE_TYPE_GUARD} { padding: revert !important; background: revert !important; box-shadow: revert !important; border-radius: revert !important; }`,
      processed
    ].join('\n');
    if (bubbleCssCache.size > 4) bubbleCssCache.clear();
    bubbleCssCache.set(key, text);
    return text;
  }

  function bubbleThemeFlags(css) {
    // Pure string sniffing: no CSS execution, no JS eval. Themes can opt in by
    // defining this custom property in their bubble CSS.
    const source = String(css || '');
    const flags = [];
    if (source.includes('--kk-translation-inside')) flags.push('data-kk-translation-inside="1"');
    return flags.join(' ');
  }

  function quoteHTML(quote) {
    if (!quote) return '';
    return `<div class="bubble-quote"><span>${quote.sender === 'user' ? '你' : esc(quote.name || 'TA')}：</span>${esc(quote.text || '[消息]')}</div>`;
  }

  function lockCardHTML(message, locks) {
    const lock = locks.find(l => l.id === message.meta?.lockId);
    const req = message.meta?.requesterName || '对方';
    const target = message.meta?.targetName || '另一个联系人';
    if (!lock) {
      return `<div class="system-card lock-card ended" data-mid="${escAttr(message.id)}"><div class="lock-card-head">${TP.icon('lock', 20)}<strong>聊天锁定</strong></div><p>这条锁定请求已失效。</p></div>`;
    }
    let statusHTML = '';
    let actionsHTML = '';
    if (lock.status === 'pending') {
      statusHTML = `<p><strong>${esc(req)}</strong> 想锁定你与「${esc(target)}」的聊天 <b>20 分钟</b>。</p>`;
      actionsHTML = `<div class="lock-card-actions"><button class="btn btn-secondary btn-sm" data-lock-approve="${escAttr(lock.id)}">同意申请</button><button class="btn btn-ghost btn-sm danger-text" data-lock-decline="${escAttr(lock.id)}">拒绝</button></div>`;
    } else if (lock.status === 'active') {
      statusHTML = `<p><strong>${esc(req)}</strong> 已锁定你与「${esc(target)}」的聊天。</p><p class="lock-remaining">剩余 <b data-lock-countdown="${escAttr(lock.id)}" data-expires="${lock.expiresAt}">--:--</b></p>`;
      actionsHTML = `<div class="lock-card-actions"><button class="btn btn-danger btn-sm" data-lock-force="${escAttr(lock.id)}">强行解除</button></div>`;
    } else {
      statusHTML = `<p>这段聊天锁定已结束。</p>`;
    }
    return `<div class="system-card lock-card ${esc(lock.status)}" data-mid="${escAttr(message.id)}">
      <div class="lock-card-head">${TP.icon(lock.status === 'active' ? 'lock' : 'unlock', 20)}<strong>${lock.status === 'active' ? '聊天已锁定' : '聊天锁定申请'}</strong></div>
      ${statusHTML}${actionsHTML}
    </div>`;
  }

  function recalledOriginalHTML(message) {
    if (message.type === 'sticker') return message.stickerUrl ? `<img src="${escAttr(message.stickerUrl)}" alt="已撤回的表情包">` : `<span class="recalled-emoji">${esc(message.stickerEmoji || '🫧')}</span>`;
    if (message.type === 'emoji') return `<span class="recalled-emoji">${esc(message.text || '🫧')}</span>`;
    if (message.type === 'image' && message.imageUrl) return `<img src="${escAttr(message.imageUrl)}" alt="已撤回的图片">`;
    if (message.type === 'pat') return `<span>${esc(message.text || '拍了拍你')}</span>`;
    if (message.type === 'listen') return `<span>${esc(message.text || '一起听会儿歌？')}</span>`;
    return `<span>${esc(message.text || '[消息]')}</span>`;
  }

  function recalledHTML(message, contact) {
    return `<div class="system-line recalled-line" data-mid="${escAttr(message.id)}">
      <span>${esc(displayName(contact))} 已撤回此消息</span>
      <button class="recall-expand" data-recall-expand="${escAttr(message.id)}">展开</button>
      <div class="recalled-preview" hidden>${recalledOriginalHTML(message)}</div>
    </div>`;
  }

  function messageHTML(message, contact, locks, previous) {
    if (message.recalled) return recalledHTML(message, contact);
    if (message.type === 'event') {
      if (message.meta?.userLockNote) {
        return `<details class="user-lock-note" data-mid="${escAttr(message.id)}">
          <summary>${TP.icon('mail-open', 15)} ${esc(displayName(contact))} 留了一张纸条</summary>
          <p>${esc(message.meta.noteText || '')}</p>
        </details>`;
      }
      if (message.meta?.userLockUnlockRequest && !message.meta?.userLockResolved) {
        return `<div class="system-line role-request-line" data-mid="${escAttr(message.id)}">
          <span>${esc(message.text || 'TA 想请你解除聊天锁定。')}</span>
          <span class="system-inline-actions">
            <button class="system-inline-btn" data-user-lock-approve="${escAttr(message.meta.lockId)}">同意解除</button>
            <button class="system-inline-btn ghost" data-user-lock-decline="${escAttr(message.meta.lockId)}">继续锁定</button>
          </span>
        </div>`;
      }
      const avatarBtn = message.meta?.roleAvatarRequest && !message.meta?.roleAvatarResolved
        ? `<button class="system-inline-btn" data-role-avatar-request="${escAttr(contact.id)}">${TP.icon('user', 13)} 帮 TA 选头像</button>`
        : '';
      return `<div class="system-line ${avatarBtn ? 'role-request-line' : ''}" data-mid="${escAttr(message.id)}"><span>${esc(message.text)}</span>${avatarBtn}</div>`;
    }
    if (message.type === 'lock') {
      return lockCardHTML(message, locks);
    }
    if (message.type === 'pat' && message.sender !== 'user') {
      return `<div class="system-line pat-line" data-mid="${escAttr(message.id)}"><span>${esc(displayName(contact))} 拍了拍你${message.text ? ` · ${esc(message.text)}` : ''}</span></div>`;
    }
    if (message.type === 'pat' && message.sender === 'user') {
      return `<div class="system-line pat-line" data-mid="${escAttr(message.id)}"><span>你 拍了拍 ${esc(displayName(contact))}${message.text ? ` · ${esc(message.text)}` : ''}</span></div>`;
    }
    if (message.type === 'listen' && message.sender !== 'user') {
      return `<div class="msg-row theirs listen-row" data-mid="${escAttr(message.id)}">${TP.ui.avatar(contact, 36, 'msg-avatar')}<div class="msg-stack"><div class="bubble bubble-listen">${TP.icon('headphones', 18)}<div><strong>一起听邀请</strong><p>${esc(message.text || '要不要一起听会儿歌？')}</p><button class="listen-open-btn" data-chat-listen="1">去音乐里一起听</button></div></div></div></div>`;
    }
    const mine = message.sender === 'user';
    const avatarEntity = mine ? TP.settings.user : contact;
    const quote = quoteHTML(message.quote);
    let body;
    if (message.type === 'transfer') {
      const transfer = message.meta?.transfer || {};
      const statusText = transfer.status === 'accepted' ? '已收下' : transfer.status === 'returned' ? '已退还' : transfer.from === 'role' ? '待你确认' : '待对方确认';
      const incomingActions = transfer.from === 'role' && transfer.status === 'pending'
        ? `<div class="transfer-actions"><button data-transfer-accept="${escAttr(message.id)}">收下</button><button data-transfer-return="${escAttr(message.id)}">退还</button></div>` : '';
      body = `<div class="transfer-bubble"><div class="transfer-bubble-top"><span class="transfer-bubble-icon">${TP.icon('wallet', 20)}</span><strong>转账</strong><span class="transfer-bubble-status">${esc(statusText)}</span></div><div class="transfer-bubble-amount">${TP.money?.money?.(transfer.amount) || `¥${transfer.amount || 0}`}</div><div class="transfer-bubble-note">${esc(transfer.note || '微信转账')}</div>${incomingActions}</div>`;
    } else if (message.type === 'redpacket') {
      const packet = message.meta?.redpacket || {};
      body = `<div class="redpacket-bubble"><div class="transfer-bubble-top"><span class="transfer-bubble-icon">${TP.icon('gift', 20)}</span><strong>${packet.type === 'exclusive' ? '专属红包' : '手气红包'}</strong><span class="transfer-bubble-status">${packet.done ? '已抢完' : '待领取'}</span></div><div class="transfer-bubble-amount">${TP.money?.money?.(packet.total) || ''}</div><div class="transfer-bubble-note">${esc(packet.note || '恭喜发财，大吉大利')}</div></div>`;
    } else if (message.type === 'image' && message.imageUrl) {
      body = `<div class="bubble bubble-media"><img class="chat-image-img" src="${escAttr(message.imageUrl)}" alt="聊天图片" loading="lazy"><div class="bubble-caption">${esc(message.text || '')}</div>${quote}</div>`;
    } else if (message.type === 'sticker') {
      body = `<div class="bubble bubble-sticker">${message.stickerUrl ? `<img src="${escAttr(message.stickerUrl)}" alt="贴纸" loading="lazy" decoding="async">` : `<span>${esc(message.stickerEmoji || '🫧')}</span>`}</div>`;
    } else if (message.type === 'emoji') {
      body = `<div class="bubble bubble-emoji-alone">${esc(message.text || '🫧')}</div>`;
    } else if (message.type === 'survey') {
      const qs = message.meta?.questions || [];
      const st = message.meta?.surveyType || 'plain';
      const typeName = st === 'single' ? '单选题' : st === 'multiple' ? '多选题' : st === 'card' ? '字卡回复' : '普通问答';
      const opts = message.meta?.options || [];
      const answers = Array.isArray(message.meta?.answers) ? message.meta.answers : [];
      const answering = !!message.meta?.answering || (!answers.length && Number(message.meta?.answerDueAt) > Date.now());
      body = `<div class="survey-popup-card"><div class="survey-popup"><div class="survey-head">${TP.icon('survey', 17)}<strong>问卷调查</strong><span class="survey-type-chip">${typeName}</span></div><ol>${qs.map(q => `<li>${esc(q)}</li>`).join('')}</ol>${opts.length && (st === 'single' || st === 'multiple') ? `<div class="survey-options-preview">${opts.map(o => `<span>${esc(o)}</span>`).join('')}</div>` : ''}<div class="survey-answer-area">${answering ? `<div class="survey-answering"><span class="survey-answering-dots"><i></i><i></i><i></i></span>正在回答中</div>` : answers.length ? `<strong class="survey-answer-title">${esc(contact.userRemark || contact.name)} 的回答</strong>${answers.map((item, index) => `<div class="survey-answer-row"><span>${index + 1}</span><p>${esc(item.answer || '')}</p></div>`).join('')}` : '<span class="survey-foot">已提交</span>'}</div></div></div>`;
    } else {
      const translated = !mine && message.meta?.translation
        ? `<div class="bubble-translation"><span>译</span><p>${esc(message.meta.translation)}</p></div>`
        : '';
      body = `<div class="bubble">${quote}${esc(message.text || '')}${translated}</div>`;
    }
    body = body.replace('class="bubble', `class="bubble message ${mine ? 'message-sent' : 'message-received'}`);
    const via = message.meta?.viaContactName ? `<span class="via-note">由 ${esc(message.meta.viaContactName)} 代发</span>` : '';
    const quoteAttr = message.type === 'sticker' || message.type === 'survey' ? typeLabel(message) : typeLabel(message);
    return `<div class="msg-row ${mine ? 'mine' : 'theirs'} ${message.type === 'sticker' ? 'sticker-row' : ''}" data-mid="${escAttr(message.id)}" data-sender="${escAttr(message.sender || '')}" data-role-id="${escAttr(message.roleId || '')}" data-quote-text="${escAttr((quoteAttr || '').slice(0, 120))}">
      ${TP.ui.avatar(avatarEntity, 36, 'msg-avatar')}
      <div class="msg-stack">
        ${mine && via ? via : ''}
        ${body}
      </div>
    </div>`;
  }

  function timeChip(ts) {
    return `<div class="chat-time"><span>${esc(TP.util.chatTime(ts))}</span></div>`;
  }

  function openIncomingCall(contact, video = false) {
    if (state.activeCall || document.querySelector('.call-screen')) return;
    const overlay = document.createElement('div');
    overlay.className = 'call-screen incoming-call';
    overlay.innerHTML = `<div class="call-bg"></div>
      <div class="call-content">
        <div class="call-top"><span class="call-type">${video ? '视频通话邀请' : '语音通话邀请'}</span><span>来自 ${esc(displayName(contact))}</span></div>
        <div class="call-person incoming-person">
          <div class="call-avatar incoming-pulse">${TP.ui.avatar(contact, 104)}</div>
          <h2>${esc(displayName(contact))}</h2>
          <p>${video ? '想和你视频通话' : '想和你语音通话'}</p>
        </div>
        <div class="call-controls incoming-controls">
          <button class="call-control end" id="callDecline"><span>${TP.icon('phone', 24)}</span><small>拒绝</small></button>
          <button class="call-control accept" id="callAccept"><span>${TP.icon(video ? 'video' : 'phone', 24)}</span><small>接听</small></button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));
    let settled = false;
    const closeOverlay = () => {
      overlay.classList.remove('visible');
      setTimeout(() => overlay.remove(), 260);
    };
    overlay.querySelector('#callAccept').addEventListener('click', () => {
      if (settled) return;
      settled = true;
      closeOverlay();
      setTimeout(() => openCallScreen(contact, video), 180);
    });
    overlay.querySelector('#callDecline').addEventListener('click', async () => {
      if (settled) return;
      settled = true;
      closeOverlay();
      await TP.chatEngine.addSystem(contact.id, `你拒绝了${contact.name}的${video ? '视频' : '语音'}通话。`);
      TP.router.refresh();
    });
  }

  async function requestUserAvatarChange(contactId, { force = false } = {}) {
    try {
      const contact = await TP.db.get('contacts', contactId);
      if (!contact) return false;
      const now = Date.now();
      if (!force && Number(contact.userAvatarCooldownUntil || 0) > now) return false;
      const recent = await TP.db.recentMessages(contactId, document.documentElement.classList.contains('low-power') ? 20 : 100).catch(() => []);
      const pending = recent.some(m => m && m.meta?.userAvatarRequest && !m.meta?.userAvatarResolved && now - m.createdAt < 24 * 60 * 60 * 1000);
      if (pending) return false;
      contact.lastUserAvatarRequestAt = now;
      contact.userAvatarCooldownUntil = now + 5 * 60 * 60 * 1000;
      contact.updatedAt = now;
      if (force) contact.userAvatarCooldownUntil = now + 5 * 60 * 60 * 1000;
      await TP.db.put('contacts', contact);
      const message = await createMessage(contactId, {
        sender: 'system',
        type: 'event',
        text: `${contact.userRemark || contact.name} 想帮你换一个新头像。`,
        meta: { userAvatarRequest: true, userAvatarResolved: false }
      });
      window.dispatchEvent(new CustomEvent('tp:user-avatar-request', { detail: { contactId, message, force } }));
      return true;
    } catch (err) {
      console.warn('User avatar request skipped:', err);
      return false;
    }
  }

  async function requestAvatarChange(contactId, { force = false } = {}) {
    try {
      const contact = await TP.db.get('contacts', contactId);
      if (!contact) return false;
      const now = Date.now();
      const cooldownUntil = Number(contact.avatarCooldownUntil || 0);
      // 12h after accepting, 5h after declining. Manual avatar changes bypass this.
      if (!force && cooldownUntil > now) return false;
      if (!force) {
        const recent = await TP.db.recentMessages(contactId, document.documentElement.classList.contains('low-power') ? 20 : 100).catch(() => []);
        const pending = recent.some(m => m && m.meta?.roleAvatarRequest && !m.meta?.roleAvatarResolved && now - m.createdAt < 24 * 60 * 60 * 1000);
        if (pending) return false;
      }
      state.lastAvatarRequest[contactId] = now;
      contact.lastAvatarRequestAt = now;
      contact.updatedAt = now;
      if (force) contact.avatarCooldownUntil = 0;
      await TP.db.put('contacts', contact);
      const message = await createMessage(contactId, {
        sender: 'system',
        type: 'event',
        text: `${contact.name} 想换一个新头像，你来帮 TA 选一个吧。`,
        meta: { roleAvatarRequest: true }
      });
      window.dispatchEvent(new CustomEvent('tp:avatar-request', { detail: { contactId, message, force } }));
      return true;
    } catch (err) {
      console.warn('Avatar request skipped:', err);
      return false;
    }
  }

  function openCallScreen(contact, video = false) {
    if (state.activeCall) return;
    state.activeCall = { contactId: contact.id, video: !!video, startedAt: Date.now() };
    const overlay = document.createElement('div');
    overlay.className = 'call-screen';
    overlay.innerHTML = `<div class="call-bg"></div>
      <video class="call-video" id="callLocalVideo" autoplay muted playsinline hidden></video>
      <div class="call-content">
        <button class="call-minimize" id="callMinimize">${TP.icon('chevron-down', 18)}<span>收起</span></button>
        <div class="call-top"><span class="call-type">${video ? '视频通话' : '语音通话'}</span><span id="callTimer">正在呼叫…</span></div>
        <div class="call-person">
          <div class="call-avatar" id="callAvatar">${TP.ui.avatar(contact, 104)}</div>
          <h2>${esc(displayName(contact))}</h2>
          <p id="callStatus">正在等待对方接听…</p>
        </div>
        <div class="call-controls">
          <button class="call-control" id="callMute"><span>${TP.icon('mic', 22)}</span><small>静音</small></button>
          ${video ? `<button class="call-control active" id="callCamera"><span>${TP.icon('video', 22)}</span><small>相机</small></button>` : ''}
          <button class="call-control" id="callSpeaker"><span>${TP.icon('volume', 22)}</span><small>免提</small></button>
          <button class="call-control end" id="callEnd"><span>${TP.icon('phone', 24)}</span><small>挂断</small></button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));
    let stream = null;
    let startedAt = Date.now();
    let timer = null;
    let seconds = 0;
    let cameraOn = video;
    let muted = false;
    let miniEl = null;
    let miniTimerEl = null;
    const status = overlay.querySelector('#callStatus');
    const timerEl = overlay.querySelector('#callTimer');
    const videoEl = overlay.querySelector('#callLocalVideo');
    const avatarEl = overlay.querySelector('#callAvatar');
    const cameraBtn = overlay.querySelector('#callCamera');
    const muteBtn = overlay.querySelector('#callMute');
    const speakerBtn = overlay.querySelector('#callSpeaker');
    const formatTimer = () => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    function restoreCall() {
      overlay.hidden = false;
      requestAnimationFrame(() => overlay.classList.add('visible'));
      if (miniEl) { miniEl.remove(); miniEl = null; miniTimerEl = null; }
    }
    function minimizeCall() {
      if (overlay.hidden || miniEl) return;
      overlay.classList.remove('visible');
      overlay.hidden = true;
      miniEl = document.createElement('div');
      miniEl.className = 'call-mini tart-glass';
      miniEl.innerHTML = `<button class="call-mini-main" data-call-restore>
          <span class="call-mini-avatar">${TP.ui.avatar(contact, 32)}</span>
          <span class="call-mini-copy"><strong>${esc(displayName(contact))}</strong><small id="callMiniTimer">${seconds ? formatTimer() : '正在呼叫…'}</small></span>
        </button>
        <button class="call-mini-end" data-call-end aria-label="挂断">${TP.icon('phone', 17)}</button>`;
      document.body.appendChild(miniEl);
      miniTimerEl = miniEl.querySelector('#callMiniTimer');
      let miniMoved = false;
      let miniDrag = null;
      miniEl.querySelector('[data-call-restore]').addEventListener('click', () => {
        if (!miniMoved) restoreCall();
      });
      miniEl.querySelector('[data-call-end]').addEventListener('click', () => end());
      miniEl.addEventListener('pointerdown', (e) => {
        if (e.target.closest('[data-call-end]')) return;
        const rect = miniEl.getBoundingClientRect();
        miniMoved = false;
        miniDrag = { startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top, moved: false };
        try { miniEl.setPointerCapture?.(e.pointerId); } catch (_) {}
      });
      miniEl.addEventListener('pointermove', (e) => {
        if (!miniDrag) return;
        const dx = e.clientX - miniDrag.startX;
        const dy = e.clientY - miniDrag.startY;
        if (!miniDrag.moved && Math.hypot(dx, dy) < 5) return;
        miniDrag.moved = true;
        miniMoved = true;
        const width = miniEl.offsetWidth;
        const height = miniEl.offsetHeight;
        const left = Math.max(8, Math.min(window.innerWidth - width - 8, miniDrag.left + dx));
        const top = Math.max(8, Math.min(window.innerHeight - height - 8, miniDrag.top + dy));
        miniEl.style.left = `${left}px`;
        miniEl.style.top = `${top}px`;
        miniEl.style.right = 'auto';
        miniEl.style.bottom = 'auto';
      });
      miniEl.addEventListener('pointerup', () => {
        miniDrag = null;
        if (miniMoved) setTimeout(() => { miniMoved = false; }, 80);
      });
      miniEl.addEventListener('pointercancel', () => { miniDrag = null; if (miniMoved) setTimeout(() => { miniMoved = false; }, 80); });
    }

    async function openCamera() {
      if (!video || !navigator.mediaDevices?.getUserMedia) return;
      try {
        // 重新打开相机时先释放旧设备，避免重复占用摄像头。
        if (stream) stream.getTracks().forEach(t => t.stop());
        // This is a local camera preview only; requesting the microphone as well
        // causes an unnecessary audio-session conflict on iOS (especially with
        // background music playing) and is not needed for the call UI.
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        videoEl.srcObject = stream;
        videoEl.hidden = false;
        avatarEl.hidden = true;
        overlay.classList.add('camera-on');
        cameraOn = true;
        cameraBtn?.classList.add('active');
      } catch (err) {
        TP.ui.toast('无法打开相机，已切换为头像通话', { type: 'error' });
        cameraOn = false;
        cameraBtn?.classList.remove('active');
      }
    }
    function closeCamera() {
      if (stream) {
        stream.getVideoTracks().forEach(track => {
          track.stop();
          try { stream.removeTrack(track); } catch (_) {}
        });
      }
      try { videoEl.pause(); } catch (_) {}
      videoEl.srcObject = null;
      videoEl.hidden = true;
      avatarEl.hidden = false;
      overlay.classList.remove('camera-on');
    }
    setTimeout(() => {
      // Keep the real start time; this timeout only updates the status label.
      if (!startedAt) startedAt = Date.now();
      status.textContent = video ? '视频通话中 · 相机可随时开关' : '通话中';
      timer = setInterval(() => {
        seconds++;
        timerEl.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
        if (miniTimerEl) miniTimerEl.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
      }, 1000);
    }, 900);
    if (video) openCamera();
    muteBtn.addEventListener('click', () => {
      muted = !muted;
      if (stream) stream.getAudioTracks().forEach(t => { t.enabled = !muted; });
      muteBtn.classList.toggle('active', muted);
      muteBtn.querySelector('small').textContent = muted ? '已静音' : '静音';
    });
    speakerBtn.addEventListener('click', () => {
      speakerBtn.classList.toggle('active');
      TP.ui.toast(speakerBtn.classList.contains('active') ? '已开启免提' : '已关闭免提', { duration: 1200 });
    });
    cameraBtn?.addEventListener('click', async () => {
      if (cameraOn) {
        cameraOn = false;
        cameraBtn.classList.remove('active');
        closeCamera();
      } else {
        await openCamera();
      }
    });
    let ended = false;
    function end() {
      if (ended) return;
      ended = true;
      if (state.activeCall?.contactId === contact.id) state.activeCall = null;
      clearInterval(timer);
      if (miniEl) { miniEl.remove(); miniEl = null; miniTimerEl = null; }
      if (stream) stream.getTracks().forEach(t => t.stop());
      overlay.hidden = false;
      overlay.classList.remove('visible');
      setTimeout(() => overlay.remove(), 260);
      const elapsed = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;
      const total = Math.max(seconds, elapsed);
      const duration = total ? `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}` : '未接通';
      TP.chatEngine.addSystem(contact.id, `${video ? '视频通话' : '语音通话'} · ${duration}`).finally(() => TP.router.refresh());
    }
    overlay.querySelector('#callEnd').addEventListener('click', end);
    overlay.querySelector('#callMinimize').addEventListener('click', minimizeCall);
  }

  function markMessageContinuation(container) {
    if (!container) return;
    let previous = null;
    container.querySelectorAll(':scope > .msg-row, :scope > .system-line, :scope > .system-notice, :scope > .user-lock-note').forEach(node => {
      if (!node.classList.contains('msg-row')) { previous = null; return; }
      const sender = node.dataset.sender || '';
      const roleId = node.dataset.roleId || '';
      const same = previous && sender && previous.sender === sender && (sender !== 'role' || previous.roleId === roleId);
      node.classList.toggle('msg-continuation', !!same);
      previous = { sender, roleId };
    });
  }

  function renderMessages(contact, messages, locks) {
    let html = '';
    let lastTs = 0;
    messages.forEach((m, i) => {
      if (!lastTs || m.createdAt - lastTs > 5 * 60 * 1000) html += timeChip(m.createdAt);
      html += messageHTML(m, contact, locks, messages[i - 1]);
      lastTs = m.createdAt;
    });
    return html;
  }

  function lockBannerHTML(lock) {
    if (!lock) return '';
    if (lock.lockedBy === 'user') {
      return `<div class="chat-lock-banner active user-lock" data-lock-banner="${escAttr(lock.id)}">
        ${TP.icon('lock', 17)}
        <div class="lock-banner-copy"><strong>你锁定了这段聊天</strong><small>TA 可以申请解除，也会偶尔给你留一张纸条</small></div>
        <div class="lock-banner-actions"><button class="lock-banner-btn danger" data-user-lock-release="${escAttr(lock.id)}">解除锁定</button></div>
      </div>`;
    }
    if (lock.status === 'pending') {
      return `<div class="chat-lock-banner pending" data-lock-banner="${escAttr(lock.id)}">
        ${TP.icon('lock', 17)}
        <div class="lock-banner-copy"><strong>${esc(lock.requesterName || '对方')} 申请锁定这段聊天 20 分钟</strong><small>同意后将暂时无法发送消息</small></div>
        <div class="lock-banner-actions"><button class="lock-banner-btn strong" data-lock-approve="${escAttr(lock.id)}">同意</button><button class="lock-banner-btn" data-lock-decline="${escAttr(lock.id)}">拒绝</button></div>
      </div>`;
    }
    const requested = lock.unlockRequestedAt
      ? `<small class="lock-request-note">已向${esc(lock.requesterName || '对方')}申请提前解除，等待回应…</small>`
      : '';
    return `<div class="chat-lock-banner active" data-lock-banner="${escAttr(lock.id)}">
      ${TP.icon('lock', 17)}
      <div class="lock-banner-copy"><strong>${esc(lock.requesterName || '对方')} 锁定了这段聊天</strong><small>剩余 <b data-lock-countdown="${escAttr(lock.id)}" data-expires="${lock.expiresAt}">--:--</b></small>${requested}</div>
      <div class="lock-banner-actions">
        <button class="lock-banner-btn request" data-lock-request="${escAttr(lock.id)}" ${lock.unlockRequestedAt ? 'disabled' : ''}>申请解除</button>
        <button class="lock-banner-btn danger" data-lock-force="${escAttr(lock.id)}">强行解除</button>
      </div>
    </div>`;
  }

  function findRelevantLock(locks, contactId) {
    return locks
      .filter(l => l.targetContactId === contactId && (l.status === 'pending' || l.status === 'active'))
      .sort((a, b) => {
        if (a.lockedBy === 'user' && b.lockedBy !== 'user') return -1;
        if (b.lockedBy === 'user' && a.lockedBy !== 'user') return 1;
        return (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1);
      })[0] || null;
  }

  TP.screens.chat = {
    async render(params) {
      const contact = await TP.db.get('contacts', params.id);
      if (!contact) {
        return { html: `<div class="app-view">${TP.ui.navbar('聊天', { back: true })}<div class="screen-scroll">${TP.ui.emptyState('users', '这个人已经离开了', '角色可能已被删除。')}</div></div>` };
      }
      const messageLimit = initialMessageLimit();
      const [recentMessages, allLocks] = await Promise.all([
        TP.db.recentMessages(contact.id, messageLimit + 1),
        TP.db.all('locks')
      ]);
      const hasOlderMessages = recentMessages.length > messageLimit;
      const messages = hasOlderMessages ? recentMessages.slice(1) : recentMessages;
      messages.sort((a, b) => a.createdAt - b.createdAt);
      // Reuse this read in mount(). Previously render() and mount() each loaded
      // 121 messages, duplicating large image data URLs and creating a memory
      // spike exactly when opening a chat on iOS.
      state.initialChatMessages = { contactId: contact.id, rows: recentMessages };
      // clean expired active locks
      const now = Date.now();
      for (const lock of allLocks) {
        if (lock.status === 'active' && lock.expiresAt && lock.expiresAt <= now) {
          lock.status = 'ended';
          lock.endReason = 'expired';
          lock.endedAt = now;
          await TP.db.put('locks', lock);
        }
      }
      const locks = allLocks;
      const relevant = findRelevantLock(locks, contact.id);
      let lock = null;
      if (relevant) {
        if (relevant.lockedBy === 'user') {
          lock = { ...relevant, requesterName: '你' };
        } else {
          const requester = await TP.db.get('contacts', relevant.requesterId);
          lock = { ...relevant, requesterName: requester ? requester.name : '对方' };
        }
      }
      const userLocked = !!(lock && lock.lockedBy === 'user' && lock.status === 'active');
      const locked = !!(lock && lock.status === 'active' && !userLocked);
      let contactBg = contact.chatBg;
      if (document.documentElement.classList.contains('ios-safe') && contactBg &&
          contactBg.startsWith('data:image') && contactBg.length > 1500000) {
        try {
          const compressed = await TP.files.compressDataUrl(contactBg, { max: 1600, quality: 0.86 });
          if (compressed && compressed.length < contactBg.length) {
            contactBg = compressed;
            contact.chatBg = compressed;
            contact.updatedAt = Date.now();
            await TP.db.put('contacts', contact);
          }
        } catch (_) {
          contactBg = null;
        }
      }
      const customBg = contactBg ? `style="--chat-bg-image:url('${escAttr(contactBg)}')"` : '';
      // Keep the initial DOM bounded on long chats; iOS memory is the limiting
      // factor when music, images and bubble CSS are used together.
      const visibleMessages = messages;
      const body = messages.length
        ? `${hasOlderMessages ? '<button class="group-load-earlier" id="chatLoadEarlier" type="button">查看更早之前的消息</button>' : ''}${renderMessages(contact, visibleMessages, locks)}`
        : `<div class="chat-empty-intro">
        <div class="chat-empty-avatar">${TP.ui.avatar(contact, 66)}</div>
        <h3>${esc(displayName(contact))}</h3>
        <p>${esc(contact.signature || contact.persona || '你们的故事，从这里开始。')}</p>
        <span class="empty-tip">说第一句话吧</span>
      </div>`;
      // Bubble CSS goes through the same guarded base rule so hand-written
      // overrides still win against the bundled stylesheet, while stickers
      // keep their squared look.
      const customBubbleStyle = contact.bubbleCss
        ? `<style id="chatBubbleCustomCss">${bubbleCssText(contact.bubbleCss).replace(/<\/style/gi, '<\\/style')}</style>`
        : '';
      const themeFlags = bubbleThemeFlags(contact.bubbleCss);
      const chatSkin = ['ios6', 'pink', 'sms', 'liquid'].includes(TP.settings.chatSkin) ? TP.settings.chatSkin : 'default';
      const smsSkin = chatSkin === 'sms';
      const liquidSkin = chatSkin === 'liquid';
      const ios6 = chatSkin === 'ios6' || chatSkin === 'pink' || smsSkin || liquidSkin;
      const html = `<div class="app-view chat-view hb-chat-page chat-skin-${ios6 ? 'ios6' : 'default'} ${chatSkin === 'pink' ? 'chat-skin-pink' : ''} ${smsSkin ? 'chat-skin-sms' : ''} ${liquidSkin ? 'chat-skin-liquid' : ''} ${contact.bubbleCss ? 'has-custom-bubble' : 'no-custom-bubble'} ${contactBg ? 'has-chat-bg' : ''} ${locked ? 'chat-locked' : ''}" ${customBg} ${themeFlags}>
        ${customBubbleStyle}
        ${liquidSkin ? `<header class="chat-navbar liquid-nav">
          <button class="chat-back js-nav-back liquid-back" aria-label="返回">
            <span class="liquid-capsule">
              <span class="liquid-avatars">${TP.ui.avatar(TP.settings.user, 34)}<b class="liquid-amp">&amp;</b>${TP.ui.avatar(contact, 34)}</span>
              <span class="liquid-name">${esc(displayName(contact))}</span>
            </span>
            <span class="liquid-online">Tart Online</span>
          </button>
          <div class="chat-nav-right liquid-nav-right">
            <div class="liquid-actions">
              <button class="chat-more liquid-circle" id="chatMore" aria-label="更多">${TP.icon('ellipsis', 22)}</button>
              <button class="chat-call-btn liquid-circle" id="chatVoiceCall" aria-label="语音通话">${TP.icon('phone', 18)}</button>
              <button class="chat-call-btn liquid-circle" id="chatVideoCall" aria-label="视频通话">${TP.icon('video', 18)}</button>
            </div>
          </div>
        </header>` : `<header class="chat-navbar tart-glass">
          <div class="chat-nav-left"><button class="chat-back js-nav-back" aria-label="返回"><span class="chat-back-label">Messages</span>${TP.icon('chevron-left', 27)}</button></div>
          <button class="chat-title" id="chatTitle">
            <span class="chat-sms-avatar">${TP.ui.avatar(contact, 68)}</span>
            <strong>${esc(displayName(contact))}</strong>
            <small>${esc(contact.relation || '联系人')} · ${contact.behavior?.proactive ? '主动发言中' : '安静陪伴'}</small>
          </button>
          <div class="chat-nav-right">
            <button class="chat-call-btn" id="chatVoiceCall" aria-label="语音通话">${TP.icon('phone', 19)}</button>
            <button class="chat-call-btn" id="chatVideoCall" aria-label="视频通话">${TP.icon('video', 20)}</button>
            <button class="chat-more" id="chatMore" aria-label="更多"><span class="chat-more-label">Edit</span>${TP.icon('ellipsis', 24)}</button>
          </div>
        </header>`}
        ${lock ? lockBannerHTML(lock) : ''}
        ${userLocked ? `<button class="user-lock-play" id="userLockPlay">${TP.icon('sparkles', 16)} 出气玩法 <small>收缴 TA 的私房钱</small></button>` : ''}
        <div class="chat-scroll" id="chatScroll">
          <div class="chat-messages" id="chatMessages">${body}</div>
          <div class="chat-scroll-anchor"></div>
        </div>
        <div class="chat-composer-wrap tart-glass" ${contact.composerColor ? `style="--composer-color:${escAttr(contact.composerColor)}"` : ''}>
          <div class="typing-pill" id="typingPill" ${(state.replying[contact.id] || 0) > 0 ? '' : 'hidden'}>
            <span class="typing-pill-dots"><i></i><i></i><i></i></span>
            <span>正在输入</span>
          </div>
          <div class="chat-quote-bar" id="chatQuoteBar" hidden>
            <span class="quote-mark">${TP.icon('quote', 17)}</span>
            <span class="quote-copy"><strong>引用</strong><small id="quoteText"></small></span>
            <button class="quote-close" id="quoteClose" aria-label="取消引用">${TP.icon('x', 16)}</button>
          </div>
          <div class="chat-composer">
            ${liquidSkin ? `<button class="composer-tool ios6-plus liquid-plus" id="plusToggle" aria-label="更多"><svg viewBox="0 0 24 24" width="27" height="24" aria-hidden="true"><defs><pattern id="liquidCloudStripes" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="4" fill="#111"/><rect x="2" width="2" height="4" fill="transparent"/></pattern></defs><path d="M17.5 19a4.5 4.5 0 0 0 .5-9 6 6 0 0 0-11.6 1.5A4 4 0 0 0 6 19h11.5Z" fill="url(#liquidCloudStripes)"/></svg></button>
            <div class="composer-input-wrap ios6-capsule sms-capsule liquid-input-capsule">
              <input id="chatInput" type="text" placeholder="${locked ? '聊天已被锁定' : 'Tart Online'}" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other" ${locked ? 'disabled' : ''}>
            </div>
            <button class="composer-tool ios6-emoji liquid-emoji-btn" id="emojiToggle" aria-label="表情">${TP.icon('smile', 21)}</button>
            <button class="send-btn ios6-send sms-send liquid-send" id="sendBtn" disabled>Send</button>` : smsSkin ? `<button class="composer-tool ios6-plus" id="plusToggle" aria-label="更多">${TP.icon('plus', 24)}</button>
            <div class="composer-input-wrap ios6-capsule sms-capsule">
              <input id="chatInput" type="text" placeholder="${locked ? '聊天已被锁定' : '短信'}" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other" ${locked ? 'disabled' : ''}>
              <button class="composer-tool ios6-emoji" id="emojiToggle" aria-label="表情">${TP.icon('smile', 21)}</button>
            </div>
            <button class="send-btn ios6-send sms-send" id="sendBtn" disabled>Send</button>` : ios6 ? `<button class="composer-tool ios6-plus" id="plusToggle" aria-label="更多">${TP.icon('plus', 24)}</button>
            <div class="composer-input-wrap ios6-capsule">
              <button class="composer-tool ios6-emoji" id="emojiToggle" aria-label="表情">${TP.icon('smile', 21)}</button>
              <input id="chatInput" type="text" placeholder="${locked ? '聊天已被锁定' : 'iMessage'}" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other" ${locked ? 'disabled' : ''}>
            </div>
            <button class="send-btn ios6-send" id="sendBtn" disabled>Send</button>` : `<button class="composer-tool" id="emojiToggle" aria-label="表情">${TP.icon('smile', 23)}</button>
            <div class="composer-input-wrap">
              <input id="chatInput" type="text" placeholder="${locked ? '聊天已被锁定' : '发消息…'}" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" inputmode="text" enterkeyhint="send" aria-autocomplete="none" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-dashlane-ignore="true" data-form-type="other" ${locked ? 'disabled' : ''}>
            </div>
            <button class="send-btn" id="sendBtn" disabled>发送</button>
            <button class="composer-tool" id="plusToggle" aria-label="更多">${TP.icon('plus', 24)}</button>`}
          </div>
          <div class="chat-panel" id="emojiPanel" hidden>
            <div class="panel-tabs">
              <button class="active" data-emoji-tab="emoji">表情</button>
              <button data-emoji-tab="stickers">贴纸</button>
              <span class="panel-tip">长按消息可以引用</span>
            </div>
            <div class="emoji-panel-body" id="emojiPanelBody"></div>
          </div>
          <div class="chat-panel plus-panel" id="plusPanel" hidden>
            <div class="plus-grid">
              <button data-plus-action="photo"><span class="plus-icon">${TP.icon('photo', 23)}</span>相册照片</button>
              <button data-plus-action="nudge"><span class="plus-icon">${TP.icon('message', 23)}</span>让 TA 发一条</button>
              <button data-plus-action="pat"><span class="plus-icon">${TP.icon('hand', 23)}</span>拍一拍</button>
              <button data-plus-action="survey"><span class="plus-icon">${TP.icon('survey', 23)}</span>问卷调查</button>
              <button data-plus-action="transfer"><span class="plus-icon">${TP.icon('wallet', 23)}</span>转账</button>
              <button data-plus-action="phone"><span class="plus-icon">${TP.icon('shield', 23)}</span>查手机</button>
              <button data-plus-action="avatar"><span class="plus-icon">${TP.icon('user', 23)}</span>换头像</button>
              <button data-plus-action="userAvatarRequest"><span class="plus-icon">${TP.icon('user', 23)}</span>申请换我头像</button>
              <button data-plus-action="remark"><span class="plus-icon">${TP.icon('pen', 23)}</span>改备注</button>
              <button data-plus-action="lock"><span class="plus-icon">${TP.icon('lock', 23)}</span>锁定聊天</button>
              <button data-plus-action="background"><span class="plus-icon">${TP.icon('image', 23)}</span>聊天背景</button>
              <button data-plus-action="bubblecss"><span class="plus-icon">${TP.icon('edit', 23)}</span>气泡 CSS</button>
            </div>
          </div>
          <div class="composer-safe"></div>
        </div>
      </div>`;
      return { html, status: 'auto' };
    },
    async mount(root, params, ctx) {
      const contact = await TP.db.get('contacts', params.id);
      if (!contact) return;
      const chatBack = root.querySelector('.chat-back');
      if (chatBack) {
        let backTapped = false;
        chatBack.addEventListener('pointerup', () => {
          backTapped = true;
          setTimeout(() => { backTapped = false; }, 700);
          TP.router.back();
        });
        chatBack.addEventListener('click', (e) => {
          if (backTapped) { e.preventDefault(); e.stopImmediatePropagation(); return; }
          TP.router.back();
        });
      }
      root.querySelector('#userLockPlay')?.addEventListener('click', () => openConfiscateGame(contact));
      const chatMountedAt = Date.now();
      function startUserCall(video) {
        if (state.activeCall) return;
        // Android Edge can deliver a synthetic click while the chat screen is
        // mounting, which used to start a call and then show a rejection notice.
        if (Date.now() - chatMountedAt < 800) return;
        const freshBehavior = contact.behavior || {};
        const reject = clamp(video ? (freshBehavior.rejectVideoChance ?? 8) : (freshBehavior.rejectVoiceChance ?? 8), 5, 10);
        if (Math.random() * 100 < reject) {
          // A toast is enough; do not leave a persistent system line that can be
          // mistaken for a missed incoming call.
          TP.ui.toast(`${contact.name} 拒绝了这次${video ? '视频' : '语音'}通话`, { type: 'error', icon: 'phone' });
          return;
        }
        openCallScreen(contact, video);
      }
      function bindCallButton(btn, video) {
        if (!btn) return;
        let armed = false;
        btn.addEventListener('pointerdown', () => { armed = true; });
        btn.addEventListener('pointerup', () => {
          if (!armed) return;
          armed = false;
          startUserCall(video);
        });
        btn.addEventListener('pointercancel', () => { armed = false; });
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            startUserCall(video);
          }
        });
      }
      bindCallButton(root.querySelector('#chatVoiceCall'), false);
      bindCallButton(root.querySelector('#chatVideoCall'), true);
      const scroll = root.querySelector('#chatScroll');
      const messagesEl = root.querySelector('#chatMessages');
      markMessageContinuation(messagesEl);
      const continuationObserver = new MutationObserver(() => markMessageContinuation(messagesEl));
      continuationObserver.observe(messagesEl, { childList: true });
      if (ctx) ctx.onDestroy(() => continuationObserver.disconnect());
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
      messagesEl.addEventListener('click', async (e) => {
        const roleAvatarBtn = e.target.closest('[data-role-avatar-request]');
        if (roleAvatarBtn) {
          const mid = roleAvatarBtn.closest('[data-mid]')?.dataset.mid;
          const request = mid ? await TP.db.get('messages', mid) : null;
          if (request) showAvatarPrompt(request);
          else openAvatarRequest({ fromRole: true });
          return;
        }
        const recallBtn = e.target.closest('[data-recall-expand]');
        if (recallBtn) {
          const line = recallBtn.closest('.recalled-line');
          const preview = line?.querySelector('.recalled-preview');
          if (preview) {
            preview.hidden = !preview.hidden;
            recallBtn.textContent = preview.hidden ? '展开' : '收起';
          }
          return;
        }
        if (!e.target.closest('[data-chat-listen]')) return;
        const existing = await TP.db.getMeta('listenParty', null);
        await TP.db.setMeta('listenParty', {
          contactIds: Array.from(new Set([...(existing?.contactIds || []), contact.id])),
          trackId: TP.music?.player?.queue?.[TP.music.player.index]?.id || null,
          startedAt: existing?.startedAt || Date.now(),
          updatedAt: Date.now()
        });
        TP.router.go({ name: 'music', params: {} });
      });
      const input = root.querySelector('#chatInput');
      const sendBtn = root.querySelector('#sendBtn');
      const quoteBar = root.querySelector('#chatQuoteBar');
      const quoteTextEl = root.querySelector('#quoteText');
      const emojiPanel = root.querySelector('#emojiPanel');
      const plusPanel = root.querySelector('#plusPanel');
      let quote = null;
      let lastMessageTs = 0;
      let initialRecent;
      const messageLimit = initialMessageLimit();
      if (state.initialChatMessages?.contactId === contact.id) {
        initialRecent = state.initialChatMessages.rows;
        state.initialChatMessages = null;
      } else {
        initialRecent = await TP.db.recentMessages(contact.id, messageLimit + 1);
      }
      const initialMessages = initialRecent.length > messageLimit ? initialRecent.slice(1) : initialRecent;
      initialMessages.sort((a, b) => a.createdAt - b.createdAt);
      initialMessages.forEach(message => {
        if (message.type === 'survey' && message.meta?.answering) scheduleSurveyAnswer(message, contact);
      });
      lastMessageTs = initialMessages.length ? initialMessages[initialMessages.length - 1].createdAt : Date.now();

      // Batch the read flags instead of one IndexedDB transaction per message.
      const unread = initialMessages.filter(m => m.sender === 'role' && !m.read);
      if (unread.length) {
        unread.forEach(m => { m.read = true; });
        await TP.db.bulkPut('messages', unread).catch(() => {});
      }
      await clearUnread(contact.id);

      const getLocks = () => TP.db.all('locks');
      const loadEarlierBtn = root.querySelector('#chatLoadEarlier');
      if (loadEarlierBtn && messagesEl) {
        loadEarlierBtn.addEventListener('click', async () => {
          const first = messagesEl.querySelector('[data-mid]');
          const oldestId = first?.dataset.mid;
          const oldest = oldestId ? await TP.db.get('messages', oldestId) : null;
          if (!oldest) { loadEarlierBtn.remove(); return; }
          const chunk = await TP.db.messagesBefore(contact.id, oldest.createdAt, 60);
          if (!chunk.length) { loadEarlierBtn.remove(); return; }
          const locks = await getLocks().catch(() => []);
          let html = '';
          let lastTs = 0;
          chunk.forEach(message => {
            if (!lastTs || message.createdAt - lastTs > 5 * 60 * 1000) html += timeChip(message.createdAt);
            html += messageHTML(message, contact, locks, null);
            lastTs = message.createdAt;
          });
          const oldHeight = scroll.scrollHeight;
          const oldTop = scroll.scrollTop;
          loadEarlierBtn.insertAdjacentHTML('afterend', html);
          markMessageContinuation(messagesEl);
          scroll.scrollTop = oldTop + (scroll.scrollHeight - oldHeight);
          if (chunk.length < 60) loadEarlierBtn.remove();
        });
      }
      const lockNow = await isChatLocked(contact.id);
      let locked = !!lockNow && lockNow.lockedBy !== 'user';
      if (locked) {
        root.querySelector('.chat-view').classList.add('chat-locked');
        input.disabled = true;
        input.placeholder = '聊天已被锁定';
        sendBtn.disabled = true;
      }

      function scrollToBottom(behavior = 'auto') {
        if (!scroll) return;
        requestAnimationFrame(() => {
          scroll.scrollTo({ top: scroll.scrollHeight, behavior });
        });
      }

      function pinBottom() {
        if (!scroll) return;
        // iOS keyboard geometry and the input focus scroll can settle after
        // the message DOM insert. Re-pin a few times so the latest message
        // stays visible without the user dragging the chat.
        [0, 60, 180, 360, 700, 1100, 1600].forEach(delay => {
          setTimeout(() => {
            if (!scroll) return;
            scroll.scrollTop = scroll.scrollHeight;
            // scrollIntoView is more reliable than scrollTop alone when iOS
            // finishes its keyboard/focus layout animation late.
            if (messagesEl?.lastElementChild) {
              messagesEl.lastElementChild.scrollIntoView({ block: 'end', behavior: 'auto' });
            }
          }, delay);
        });
      }
      scrollToBottom('auto');

      function isNearBottom() {
        return scroll ? scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 140 : true;
      }

      function setTyping(value) {
        if (value) scrollToBottom();
      }
      if (state.typing[contact.id]) setTyping(true);

      function bindLockButtons(container) {
        container.querySelectorAll('[data-user-lock-release]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            await TP.chatEngine.unlockUserLock(btn.dataset.userLockRelease);
            TP.router.refresh();
          });
        });
        container.querySelectorAll('[data-user-lock-approve]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            await TP.chatEngine.resolveUserLockUnlock(btn.dataset.userLockApprove, true);
            TP.router.refresh();
          });
        });
        container.querySelectorAll('[data-user-lock-decline]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            await TP.chatEngine.resolveUserLockUnlock(btn.dataset.userLockDecline, false);
            TP.router.refresh();
          });
        });
        container.querySelectorAll('[data-lock-approve]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            await TP.chatEngine.approveLock(btn.dataset.lockApprove);
            TP.router.refresh();
          });
        });
        container.querySelectorAll('[data-lock-decline]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            await TP.chatEngine.unlockLock(btn.dataset.lockDecline, 'declined');
            TP.router.refresh();
          });
        });
        container.querySelectorAll('[data-lock-force]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            await TP.chatEngine.unlockLock(btn.dataset.lockForce, 'force');
            TP.router.refresh();
          });
        });
        container.querySelectorAll('[data-lock-request]').forEach(btn => {
          if (btn.dataset.bound) return; btn.dataset.bound = '1';
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            await TP.chatEngine.requestUnlock(btn.dataset.lockRequest);
            TP.router.refresh();
          });
        });
      }
      bindLockButtons(root);
      root.addEventListener('click', async (e) => {
        const accept = e.target.closest('[data-transfer-accept]');
        const decline = e.target.closest('[data-transfer-return]');
        if (!accept && !decline) return;
        const button = accept || decline;
        button.disabled = true;
        const ok = await TP.chatEngine.resolveRoleTransfer(button.dataset.transferAccept || button.dataset.transferReturn, !!accept);
        if (!ok) button.disabled = false;
      });

      function updateCountdowns() {
        let expired = false;
        root.querySelectorAll('[data-lock-countdown]').forEach(el => {
          const expires = Number(el.dataset.expires || 0);
          const left = Math.max(0, expires - Date.now());
          if (left <= 0) { expired = true; el.textContent = '00:00'; return; }
          const m = Math.floor(left / 60000);
          const s = Math.floor((left % 60000) / 1000);
          el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        });
        if (expired) {
          clearInterval(countdownTimer);
          setTimeout(() => TP.router.refresh(), 500);
        }
      }
      const countdownTimer = setInterval(updateCountdowns, 1000);
      updateCountdowns();
      ctx.onDestroy(() => clearInterval(countdownTimer));

      function trimChatDom() {
        if (!document.documentElement.classList.contains('ios-safe')) return;
        // Only trim when the "load earlier" control exists, so short chats keep
        // their complete scroll history.
        if (!root.querySelector('#chatLoadEarlier')) return;
        const rows = Array.from(messagesEl.querySelectorAll('[data-mid]'));
        if (rows.length <= 140) return;
        const removeCount = rows.length - 100;
        const oldHeight = scroll.scrollHeight;
        for (let i = 0; i < removeCount; i++) {
          const row = rows[i];
          if (!row) continue;
          const prev = row.previousElementSibling;
          if (prev && prev.classList.contains('chat-time')) prev.remove();
          row.remove();
        }
        scroll.scrollTop = Math.max(0, scroll.scrollTop - (oldHeight - scroll.scrollHeight));
      }

      function appendChatMessage(message, locks) {
        if (root.querySelector(`[data-mid="${message.id}"]`)) return;
        const shouldStick = isNearBottom() || message.sender === 'user';
        let html = '';
        if (message.createdAt - lastMessageTs > 5 * 60 * 1000) html += timeChip(message.createdAt);
        html += messageHTML(message, contact, locks, null);
        messagesEl.insertAdjacentHTML('beforeend', html);
        markMessageContinuation(messagesEl);
        if (message.type === 'lock' || message.meta?.userLockUnlockRequest) bindLockButtons(messagesEl);
        lastMessageTs = message.createdAt;
        if (message.sender === 'role') {
          message.read = true;
          TP.db.put('messages', message);
        }
        if (shouldStick) {
          scrollToBottom(message.sender === 'user' ? 'auto' : 'smooth');
          if (message.sender === 'user') pinBottom();
        } else showNewMessageHint();
        trimChatDom();
        if (message.sender === 'user') pinBottom();
      }
      function onChatMessage(e) {
        const message = e.detail;
        if (message.contactId !== contact.id) return;
        setTyping(false);
        if (root.querySelector(`[data-mid="${message.id}"]`)) return;
        getLocks().catch(() => []).then(locks => appendChatMessage(message, locks));
      }
      function onMessageUpdated(e) {
        const message = e.detail;
        if (message.contactId !== contact.id) return;
        const el = messagesEl.querySelector(`[data-mid="${message.id}"]`);
        if (!el) return;
        getLocks().catch(() => []).then(locks => {
          el.outerHTML = messageHTML(message, contact, locks, null);
        });
      }
      // Android Edge can freeze a backgrounded tab, so a role message created while
      // hidden may never reach the DOM event listener. Reconcile against IndexedDB
      // whenever the chat becomes visible again.
      let syncingVisibleMessages = false;
      async function syncVisibleMessages() {
        // Android WebViews can keep reporting hidden=true after returning, so
        // only skip hidden work on iOS where background polling drains memory.
        if (document.hidden && document.documentElement.classList.contains('ios-safe')) return;
        // Do not check document.hidden here for Android: some WebViews keep
        // reporting hidden=true after returning, which used to stop reconciliation.
        if (syncingVisibleMessages) return;
        syncingVisibleMessages = true;
        try {
          const all = await TP.db.recentMessageSummaries(contact.id, document.documentElement.classList.contains('low-power') ? 12 : (document.documentElement.classList.contains('ios-safe') ? 20 : 80));
          const rendered = Array.from(messagesEl.querySelectorAll('[data-mid]')).map(el => el.dataset.mid);
          const renderedSet = new Set(rendered);
          const latestDb = all.length ? all[all.length - 1].id : '';
          const latestRendered = rendered.length ? rendered[rendered.length - 1] : '';
          const latestIndex = latestRendered ? all.findIndex(m => m.id === latestRendered) : -1;
          if (latestIndex < 0) {
            if (all.length) TP.router.refresh();
            return;
          }
          // Compare by ordered DB position, not by millisecond timestamp: two
          // messages can share the same createdAt value.
          const newerMissing = all.slice(latestIndex + 1).filter(m => !renderedSet.has(m.id));
          if (!newerMissing.length && latestDb === latestRendered) return;
          if (!newerMissing.length) { TP.router.refresh(); return; }
          const locks = await getLocks().catch(() => []);
          setTyping(false);
          for (const summary of newerMissing) {
            const message = await TP.db.get('messages', summary.id);
            if (message) appendChatMessage(message, locks);
          }
          if (newerMissing.length && document.documentElement.classList.contains('android-safe')) {
            setTimeout(() => scrollToBottom('auto'), 80);
          }
        } catch (_) {
          // Next visibility change will retry.
        } finally {
          syncingVisibleMessages = false;
        }
      }
      function onTyping(e) {
        if (e.detail.contactId !== contact.id) return;
        setTyping(e.detail.value);
        if (e.detail.value && isNearBottom()) scrollToBottom();
      }
      function onReplying(e) {
        if (e.detail.contactId !== contact.id) return;
        const pill = root.querySelector('#typingPill');
        if (pill) pill.hidden = !e.detail.value;
        if (e.detail.value) scrollToBottom();
      }
      function onLockChange() {
        // update banner and composer state without a hard refresh
        TP.router.refresh();
      }
      let avatarPrompting = null;

      async function declineAvatarRequest(requestMessage) {
        const now = Date.now();
        const fresh = await TP.db.get('contacts', contact.id).catch(() => null);
        if (fresh) {
          fresh.avatarCooldownUntil = now + 5 * 60 * 60 * 1000;
          fresh.updatedAt = now;
          await TP.db.put('contacts', fresh);
        }
        const pending = await TP.db.recentMessages(contact.id, document.documentElement.classList.contains('low-power') ? 20 : 100).catch(() => []);
        for (const message of pending) {
          if (message.meta?.roleAvatarRequest && !message.meta?.roleAvatarResolved) {
            message.meta = { ...message.meta, roleAvatarResolved: true, roleAvatarDecision: 'declined' };
            await TP.db.put('messages', message);
          }
        }
        TP.ui.toast(`${contact.name} 会在 5 小时后才能再次申请`, { type: 'success', duration: 2600 });
      }

      async function showAvatarPrompt(requestMessage, { force = false } = {}) {
        if (!requestMessage || avatarPrompting || document.hidden) return;
        if (requestMessage.meta?.roleAvatarResolved) return;
        const fresh = await TP.db.get('contacts', contact.id).catch(() => null);
        if (!fresh) return;
        if (!force && Number(fresh.avatarCooldownUntil || 0) > Date.now()) return;
        avatarPrompting = requestMessage.id;
        const accepted = await TP.ui.dialog({
          title: `${contact.name} 想换一个新头像`,
          message: 'TA 主动提出想换头像。你同意的话，可以帮 TA 从相册、本地图片或字卡库里选一个新头像。',
          confirmText: '同意更换',
          cancelText: '暂不更换'
        });
        if (accepted) {
          avatarPrompting = null;
          openAvatarRequest({ fromRole: true });
        } else {
          await declineAvatarRequest(requestMessage);
          avatarPrompting = null;
        }
      }

      async function maybeShowAvatarPrompt() {
        if (document.hidden || avatarPrompting) return;
        const fresh = await TP.db.get('contacts', contact.id).catch(() => null);
        if (!fresh || Number(fresh.avatarCooldownUntil || 0) > Date.now()) return;
        const messages = await TP.db.recentMessages(contact.id, document.documentElement.classList.contains('low-power') ? 20 : 100).catch(() => []);
        const request = messages
          .filter(message => message.meta?.roleAvatarRequest && !message.meta?.roleAvatarResolved)
          .sort((a, b) => b.createdAt - a.createdAt)[0];
        if (request) showAvatarPrompt(request);
      }

      function onAvatarRequest(e) {
        if (e.detail?.contactId !== contact.id) return;
        showAvatarPrompt(e.detail.message, { force: !!e.detail.force });
      }

      let userAvatarPrompting = null;
      async function resolveUserAvatarRequest(requestMessage) {
        const freshMessage = await TP.db.get('messages', requestMessage.id).catch(() => null);
        if (!freshMessage || freshMessage.meta?.userAvatarResolved) return;
        const cards = await TP.db.sampleCards({ scope: 'user', kind: 'avatar', limit: document.documentElement.classList.contains('low-power') ? 20 : 100 }).catch(() => []);
        const pool = cards.filter(card => card.scope === 'user' && card.kind === 'avatar' &&
          card.dataUrl && !TP.cardlib.isCardDisabled(card));
        if (!pool.length) {
          freshMessage.meta = { ...(freshMessage.meta || {}), userAvatarResolved: true, userAvatarDecision: 'no-avatar' };
          await TP.db.put('messages', freshMessage);
          TP.ui.toast('你的专属字卡库里还没有头像图片', { type: 'error' });
          return;
        }
        const picked = pool[Math.floor(Math.random() * pool.length)];
        await TP.theme.updateSettings({ user: { ...(TP.settings.user || {}), avatar: picked.dataUrl } });
        freshMessage.meta = { ...(freshMessage.meta || {}), userAvatarResolved: true, userAvatarDecision: 'accepted' };
        await TP.db.put('messages', freshMessage);
        await TP.chatEngine.addSystem(contact.id, `你同意了 ${contact.userRemark || contact.name} 的申请，TA 从你的字卡库里选了一个新头像。`).catch(() => {});
        TP.ui.toast('头像已更换', { type: 'success' });
        TP.router.refresh();
      }

      async function showUserAvatarPrompt(requestMessage) {
        if (!requestMessage || userAvatarPrompting || document.hidden) return;
        if (requestMessage.meta?.userAvatarResolved) return;
        userAvatarPrompting = requestMessage.id;
        const accepted = await TP.ui.dialog({
          title: `${contact.userRemark || contact.name} 想帮你换头像`,
          message: '同意后，TA 会从你的专属字卡库里随机选一张头像图片。',
          confirmText: '同意',
          cancelText: '拒绝'
        });
        if (accepted) {
          await resolveUserAvatarRequest(requestMessage);
        } else {
          const freshMessage = await TP.db.get('messages', requestMessage.id).catch(() => null);
          if (freshMessage && !freshMessage.meta?.userAvatarResolved) {
            freshMessage.meta = { ...(freshMessage.meta || {}), userAvatarResolved: true, userAvatarDecision: 'declined' };
            await TP.db.put('messages', freshMessage);
          }
          TP.ui.toast('已拒绝 TA 的换头像申请', { duration: 1600 });
        }
        userAvatarPrompting = null;
      }

      async function maybeShowUserAvatarPrompt() {
        if (document.hidden || userAvatarPrompting) return;
        const messages = await TP.db.recentMessages(contact.id, document.documentElement.classList.contains('low-power') ? 20 : 100).catch(() => []);
        const request = messages
          .filter(message => message.meta?.userAvatarRequest && !message.meta?.userAvatarResolved)
          .sort((a, b) => b.createdAt - a.createdAt)[0];
        if (request) showUserAvatarPrompt(request);
      }

      function onUserAvatarRequest(e) {
        if (e.detail?.contactId !== contact.id) return;
        showUserAvatarPrompt(e.detail.message);
      }

      let userLockPrompting = false;
      async function maybeShowUserLockPrompt(preferredLockId = '') {
        if (document.hidden || userLockPrompting) return;
        const locks = await TP.db.all('locks').catch(() => []);
        const lock = locks.find(l => l.lockedBy === 'user' && l.targetContactId === contact.id &&
          l.status === 'active' && l.unlockRequestPending && (!preferredLockId || l.id === preferredLockId));
        if (!lock || lock.unlockPromptedAt) return;
        lock.unlockPromptedAt = Date.now();
        await TP.db.put('locks', lock);
        userLockPrompting = true;
        try {
          const agree = await TP.ui.dialog({
            title: `${contact.name} 想解除聊天锁定`,
            message: `TA 希望你能解除这段聊天的锁定。同意后你就可以继续给 TA 发消息；拒绝则会继续保持锁定。`,
            confirmText: '同意解除',
            cancelText: '继续锁定'
          });
          await TP.chatEngine.resolveUserLockUnlock(lock.id, !!agree);
        } finally {
          userLockPrompting = false;
        }
      }
      function onUserLockRequest(e) {
        if (e.detail?.contactId !== contact.id) return;
        maybeShowUserLockPrompt(e.detail.lockId || '');
      }

      function onVisible() {
        syncVisibleMessages();
        maybeShowAvatarPrompt();
        maybeShowUserAvatarPrompt();
        maybeShowUserLockPrompt();
        getLocks().then(async () => {
          const current = await isChatLocked(contact.id);
          const roleLocked = !!(current && current.lockedBy !== 'user');
          if (roleLocked !== locked) TP.router.refresh();
        }).catch(() => {});
      }
      const onDocumentVisible = () => {
        // Reconcile even if the WebView still reports hidden=true.
        syncVisibleMessages();
        maybeShowAvatarPrompt();
        maybeShowUserAvatarPrompt();
        // Android Edge may fire visibilitychange before IndexedDB/DOM have
        // settled after a frozen background tab. Retry without affecting iOS.
        if (document.documentElement.classList.contains('android-safe')) {
          setTimeout(syncVisibleMessages, 280);
          setTimeout(syncVisibleMessages, 1100);
        }
      };
      window.addEventListener('tp:chat-message', onChatMessage);
      window.addEventListener('tp:chat-message-updated', onMessageUpdated);
      window.addEventListener('tp:chat-typing', onTyping);
      window.addEventListener('tp:chat-replying', onReplying);
      window.addEventListener('tp:lock-change', onLockChange);
      window.addEventListener('tp:visible', onVisible);
      window.addEventListener('tp:avatar-request', onAvatarRequest);
      window.addEventListener('tp:user-avatar-request', onUserAvatarRequest);
      window.addEventListener('tp:user-lock-request', onUserLockRequest);
      document.addEventListener('visibilitychange', onDocumentVisible);
      window.addEventListener('focus', onDocumentVisible);
      window.addEventListener('pageshow', onDocumentVisible);
      // Last-resort reconciliation: some WebViews drop custom events entirely
      // while a tab is frozen; a lightweight visible-only poll catches them.
      const visibleSyncTimer = setInterval(syncVisibleMessages, document.documentElement.classList.contains('low-power') ? 20000 : 10000);
      setTimeout(() => { maybeShowAvatarPrompt(); maybeShowUserAvatarPrompt(); maybeShowUserLockPrompt(); }, 500);
      ctx.onDestroy(() => {
        clearInterval(visibleSyncTimer);
        window.removeEventListener('tp:chat-message', onChatMessage);
        window.removeEventListener('tp:chat-message-updated', onMessageUpdated);
        window.removeEventListener('tp:chat-typing', onTyping);
        window.removeEventListener('tp:chat-replying', onReplying);
        window.removeEventListener('tp:lock-change', onLockChange);
        window.removeEventListener('tp:visible', onVisible);
        window.removeEventListener('tp:avatar-request', onAvatarRequest);
        window.removeEventListener('tp:user-avatar-request', onUserAvatarRequest);
        window.removeEventListener('tp:user-lock-request', onUserLockRequest);
        document.removeEventListener('visibilitychange', onDocumentVisible);
        window.removeEventListener('focus', onDocumentVisible);
        window.removeEventListener('pageshow', onDocumentVisible);
      });

      function showNewMessageHint() {
        if (root.querySelector('.new-msg-hint')) return;
        const hint = document.createElement('button');
        hint.className = 'new-msg-hint';
        hint.innerHTML = '有新消息 ↓';
        hint.addEventListener('click', () => { hint.remove(); scrollToBottom('smooth'); });
        root.querySelector('.chat-view').appendChild(hint);
        setTimeout(() => hint.remove(), 5000);
      }

      function closePanels() {
        emojiPanel.hidden = true;
        plusPanel.hidden = true;
      }
      function updateSendBtn() {
        sendBtn.disabled = locked || !input.value.trim();
        sendBtn.classList.toggle('visible', !!input.value.trim());
      }
      input.addEventListener('input', updateSendBtn);
      input.addEventListener('focus', () => {
        setTimeout(() => scrollToBottom('smooth'), 300);
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          doSend();
        }
      });
      sendBtn.addEventListener('click', doSend);

      async function doSend() {
        const text = input.value.trim();
        if (!text || locked) return;
        const userLock = await activeUserLock(contact.id);
        const activeLock = userLock || await isChatLocked(contact.id);
        if (activeLock && !userLock && activeLock.lockedBy !== 'user') {
          locked = true;
          TP.ui.toast(`这段聊天已被${activeLock.requesterName || '对方'}锁定`, { type: 'error' });
          return;
        }
        const payload = { type: 'text', text, quote };
        const result = await TP.chatEngine.send(contact, payload);
        if (result && result.blocked) {
          TP.ui.toast('聊天已被锁定，暂时无法发送', { type: 'error' });
          return;
        }
        input.value = '';
        quote = null;
        quoteBar.hidden = true;
        updateSendBtn();
        closePanels();
        scrollToBottom('auto');
        pinBottom();
      }
      updateSendBtn();

      document.querySelector('#quoteClose')?.addEventListener('click', () => {});
      root.querySelector('#quoteClose').addEventListener('click', () => {
        quote = null;
        quoteBar.hidden = true;
      });

      root.querySelector('#emojiToggle').addEventListener('click', () => {
        plusPanel.hidden = true;
        emojiPanel.hidden = !emojiPanel.hidden;
        if (!emojiPanel.hidden) renderEmojiTab('emoji');
      });
      root.querySelector('#plusToggle').addEventListener('click', () => {
        emojiPanel.hidden = true;
        plusPanel.hidden = !plusPanel.hidden;
      });
      function insertAtCursor(text) {
        const start = input.selectionStart || 0;
        const end = input.selectionEnd || 0;
        input.value = input.value.slice(0, start) + text + input.value.slice(end);
        input.selectionStart = input.selectionEnd = start + text.length;
        input.focus();
        updateSendBtn();
      }
      function renderEmojiTab(tab) {
        const body = root.querySelector('#emojiPanelBody');
        root.querySelectorAll('[data-emoji-tab]').forEach(b => b.classList.toggle('active', b.dataset.emojiTab === tab));
        if (tab === 'emoji') {
          body.innerHTML = Object.entries(EMOJI_GROUPS).map(([name, list]) => `<div class="emoji-group"><h4>${name}</h4><div class="emoji-grid">${list.map(e => `<button class="emoji-item" data-emoji="${e}">${e}</button>`).join('')}</div></div>`).join('') +
            `<div class="emoji-group user-emoji-group" id="userEmojiGroup" hidden><h4>我的字卡 · emoji</h4><div class="emoji-grid" id="userEmojiGrid"></div></div>` +
            `<div class="emoji-backspace"><button id="emojiBackspace" title="删除">${TP.icon('x', 18)}</button></div>`;
          body.querySelectorAll('[data-emoji]').forEach(btn => btn.addEventListener('click', () => insertAtCursor(btn.dataset.emoji)));
          body.querySelector('#emojiBackspace').addEventListener('click', () => {
            input.value = input.value.slice(0, -1);
            updateSendBtn();
          });
          TP.db.sampleCards({ scope: 'user', kind: 'emoji', limit: 200 }).then(cards => {
            const custom = TP.cardlib.cardsIn(cards, { scope: 'user', kind: 'emoji' }).filter(card => !TP.cardlib.isSystemCard(card));
            const group = body.querySelector('#userEmojiGroup');
            const grid = body.querySelector('#userEmojiGrid');
            if (!group || !grid || !custom.length) return;
            group.hidden = false;
            grid.innerHTML = custom.map(card => `<button class="emoji-item" data-user-emoji="${escAttr(card.id)}">${esc(card.front || '🫧')}</button>`).join('');
            grid.querySelectorAll('[data-user-emoji]').forEach(btn => btn.addEventListener('click', () => {
              const card = custom.find(c => c.id === btn.dataset.userEmoji);
              if (card) sendEmoji(card);
            }));
          });
        } else {
          body.innerHTML = `<div class="sticker-section-head"><h4>用户字卡库 · 表情包</h4><button class="text-action" id="goStickerLibrary">${TP.icon('plus', 14)} 添加表情包</button></div><div class="sticker-library-groups"><span class="sticker-loading">正在读取…</span></div>`;
          body.querySelector('#goStickerLibrary').addEventListener('click', () => {
            closePanels();
            TP.router.go({ name: 'cards', params: { scope: 'user', kind: 'sticker' } });
          });
          Promise.all([
            TP.db.sampleCards({ scope: 'user', kind: 'sticker', limit: document.documentElement.classList.contains('low-power') ? 20 : 60 }),
            TP.db.all('cardGroups')
          ]).then(([cards, groups]) => {
            const box = body.querySelector('.sticker-library-groups');
            if (!box) return;
            const stickers = TP.cardlib.cardsIn(cards, { scope: 'user', kind: 'sticker' });
            if (!stickers.length) {
              box.innerHTML = `<div class="sticker-library-empty">${TP.icon('sticker', 26)}<p>用户专属字卡库里还没有表情包。</p><button class="btn btn-primary btn-sm" id="goStickerLibraryEmpty">去添加</button></div>`;
              box.querySelector('#goStickerLibraryEmpty').addEventListener('click', () => { closePanels(); TP.router.go({ name: 'cards', params: { scope: 'user', kind: 'sticker' } }); });
              return;
            }
            const visibleGroups = TP.cardlib.groupsIn(groups, { scope: 'user', kind: 'sticker' }).filter(g => stickers.some(s => s.groupId === g.id));
            const ungrouped = stickers.filter(s => !s.groupId);
            const sections = [];
            visibleGroups.forEach(group => {
              const list = stickers.filter(s => s.groupId === group.id);
              sections.push(`<div class="sticker-group-block"><h5>${TP.icon('folder', 13)} ${esc(group.name)}</h5><div class="sticker-grid">${list.map(s => `<button class="sticker-item custom" data-sticker-card="${escAttr(s.id)}"><img src="${escAttr(s.dataUrl)}" alt="${escAttr(s.front || '表情包')}" loading="lazy"></button>`).join('')}</div></div>`);
            });
            if (ungrouped.length) {
              sections.push(`<div class="sticker-group-block"><h5>${TP.icon('sticker', 13)} 未分组</h5><div class="sticker-grid">${ungrouped.map(s => `<button class="sticker-item custom" data-sticker-card="${escAttr(s.id)}"><img src="${escAttr(s.dataUrl)}" alt="${escAttr(s.front || '表情包')}" loading="lazy"></button>`).join('')}</div></div>`);
            }
            box.innerHTML = sections.join('');
            box.querySelectorAll('[data-sticker-card]').forEach(btn => {
              btn.addEventListener('click', () => {
                const sticker = stickers.find(s => s.id === btn.dataset.stickerCard);
                if (sticker) sendSticker({ stickerUrl: sticker.dataUrl, text: sticker.front || '' });
              });
            });
          });
        }
      }
      async function addCustomSticker() {
        const files = await TP.files.pickFiles({ accept: 'image/*' });
        if (!files[0]) return;
        try {
          const dataUrl = await TP.files.compressImage(files[0], { max: 420, quality: 0.86 });
          await TP.db.put('stickers', { id: TP.util.uid('sticker'), name: files[0].name.replace(/\.[^.]+$/, ''), dataUrl, createdAt: Date.now() });
          TP.ui.toast('贴纸已添加', { type: 'success' });
          renderEmojiTab('stickers');
        } catch (err) { TP.ui.toast(err.message || '添加失败', { type: 'error' }); }
      }
      async function sendEmoji(card) {
        if (locked) { TP.ui.toast('聊天已被锁定', { type: 'error' }); return; }
        const result = await TP.chatEngine.send(contact, {
          type: 'emoji',
          text: card.front || '🫧',
          meta: { cardId: card.id, cardKind: 'emoji' }
        });
        if (result && result.blocked) TP.ui.toast('聊天已被锁定，暂时无法发送', { type: 'error' });
        else { closePanels(); scrollToBottom('smooth'); }
      }
      async function sendSticker(payload) {
        if (locked) { TP.ui.toast('聊天已被锁定', { type: 'error' }); return; }
        const result = await TP.chatEngine.send(contact, { type: 'sticker', ...payload });
        if (result && result.blocked) TP.ui.toast('聊天已被锁定，暂时无法发送', { type: 'error' });
        closePanels();
      }
      root.querySelectorAll('[data-emoji-tab]').forEach(btn => btn.addEventListener('click', () => renderEmojiTab(btn.dataset.emojiTab)));

      async function sendImages() {
        if (locked) { TP.ui.toast('聊天已被锁定', { type: 'error' }); return; }
        const files = await TP.files.pickFiles({ accept: 'image/*', multiple: true });
        if (!files.length) return;
        const images = [];
        for (const file of files) {
          try { images.push(await TP.files.compressImage(file, { max: 1600, quality: 0.84 })); } catch (_) {}
        }
        if (!images.length) return;
        for (let i = 0; i < images.length; i++) {
          const result = await TP.chatEngine.send(contact, { type: 'image', imageUrl: images[i] }, { respond: i === images.length - 1 });
          if (result && result.blocked) break;
        }
        closePanels();
        scrollToBottom('smooth');
      }

      root.querySelectorAll('[data-plus-action]').forEach(btn => {
        btn.addEventListener('click', async () => {
          closePanels();
          const action = btn.dataset.plusAction;
          if (action === 'photo') sendImages();
          if (action === 'nudge') sendNudge();
          if (action === 'pat') openPatPicker();
          if (action === 'survey') openSurvey();
          if (action === 'transfer') openTransfer();
          if (action === 'phone') runPhoneCheckFromUI();
          if (action === 'avatar') openAvatarRequest();
          if (action === 'userAvatarRequest') {
            const ok = await TP.chatEngine.requestUserAvatarChange(contact.id, { force: true });
            if (!ok) TP.ui.toast('暂时无法发起换头像申请', { type: 'error' });
          }
          if (action === 'remark') openRemarkRequest();
          if (action === 'background') openChatBackground();
          if (action === 'bubblecss') openBubbleCss();
          if (action === 'lock') {
            await TP.chatEngine.toggleUserLock(contact.id);
            TP.router.refresh();
          }
        });
      });

      async function sendNudge() {
        if (locked) { TP.ui.toast('聊天已被锁定，暂时无法发送', { type: 'error' }); return; }
        const activeLock = await isChatLocked(contact.id);
        if (activeLock && activeLock.lockedBy !== 'user') { TP.ui.toast(`这段聊天已被${activeLock.requesterName || '对方'}锁定`, { type: 'error' }); return; }
        emitReplying(contact.id, true);
        try {
          emitTyping(contact.id, true);
          await sleep(randomInt(450, 900));
          emitTyping(contact.id, false);
          const message = await TP.chatEngine.addRoleCard(contact.id);
          if (!message) TP.ui.toast('字卡库里还没有可发送的字卡', { type: 'error' });
          else scrollToBottom('smooth');
        } catch (err) {
          TP.ui.toast(err.message || '发送失败', { type: 'error' });
        } finally {
          emitTyping(contact.id, false);
          emitReplying(contact.id, false);
        }
      }

      async function runPhoneCheckFromUI() {
        const fresh = await TP.db.get('contacts', contact.id);
        if (!fresh.behavior?.phoneCheck) {
          const ok = await TP.ui.dialog({ title: '还没有权限', message: '查手机功能当前未开启。要先在角色行为设置里允许 TA 查手机吗？', confirmText: '去设置' });
          if (ok) openBehaviorPanel();
          return;
        }
        await TP.chatEngine.runPhoneCheck(contact.id, { manual: true });
      }

      root.querySelector('#chatMore').addEventListener('click', async () => {
        const fresh = await TP.db.get('contacts', contact.id);
        const result = await TP.ui.actionSheet({
          title: contact.name,
          options: [
            { label: '角色行为设置', icon: 'sliders', value: 'behavior', sub: '回复概率 · 速度 · 查手机' },
            { label: '输入栏文字颜色', icon: 'palette', value: 'composerColor', sub: contact.composerColor ? '已应用' : '可选' },
            { label: '查看 TA 的朋友圈', icon: 'camera', value: 'moments' },
            { label: fresh.behavior?.phoneCheck ? '让 TA 查手机' : '查手机（未开启）', icon: 'shield', value: 'phone' },
            { label: '清空聊天记录', icon: 'trash', value: 'clear', danger: true }
          ]
        });
        if (!result) return;
        if (result === 'behavior') openBehaviorPanel();
        if (result === 'bubblecss') openBubbleCss();
        if (result === 'composerColor') openComposerColor();
        if (result === 'background') openChatBackground();
        if (result === 'moments') TP.router.go({ name: 'contacts', params: { tab: 'moments', author: contact.id } });
        if (result === 'avatar') openAvatarRequest();
        if (result === 'survey') openSurvey();
        if (result === 'remark') openRemarkRequest();
        if (result === 'phone') runPhoneCheckFromUI();
        if (result === 'clear') {
          const ok = await TP.ui.dialog({ title: '清空聊天记录？', message: `与「${contact.name}」的所有消息都会被删除。`, confirmText: '清空', danger: true });
          if (!ok) return;
          const messages = await TP.db.getAllBy('messages', 'contactId', contact.id);
          for (const m of messages) await TP.db.remove('messages', m.id);
          TP.router.refresh();
          TP.ui.toast('聊天记录已清空');
        }
      });
      root.querySelector('#chatTitle')?.addEventListener('click', () => {
        if (TP.settings.chatSkin === 'sms') {
          // In the SMS skin the name pill opens the same function menu as the
          // hidden Edit button.
          root.querySelector('#chatMore')?.click();
          return;
        }
        TP.ui.sheet({
          title: contact.name,
          subtitle: contact.relation || '联系人',
          body: `<div class="contact-profile-sheet">${TP.ui.avatar(contact, 82)}
            <p class="contact-profile-sign">${esc(contact.signature || '')}</p>
            <div class="tag-row">${(contact.tags || []).map(t => `<span class="mini-tag">${esc(t)}</span>`).join('')}</div>
            <p class="contact-bio">${esc(contact.persona || '还没有写下角色人设。')}</p>
            <div class="contact-profile-meta"><span>TA 称呼你</span><strong>${esc(contact.nicknameForUser || TP.settings.user.name)}</strong></div>
          </div>`,
          footer: `<button class="btn btn-primary btn-block" data-close-modal>关闭</button>`
        });
      });

      /* ---- long press & quote ---- */
      let pressTimer = null;
      let pressStart = null;
      let pressedRow = null;
      function clearPress() {
        clearTimeout(pressTimer); pressTimer = null; pressedRow = null;
      }
      scroll.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        const row = e.target.closest('.msg-row');
        if (!row) return;
        pressedRow = row;
        pressStart = { x: e.clientX, y: e.clientY };
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) {} }
          openMessageActions(row);
        }, 520);
      });
      scroll.addEventListener('pointermove', (e) => {
        if (!pressStart) return;
        if (Math.abs(e.clientX - pressStart.x) > 10 || Math.abs(e.clientY - pressStart.y) > 10) clearPress();
      });
      scroll.addEventListener('pointerup', clearPress);
      scroll.addEventListener('pointercancel', clearPress);
      scroll.addEventListener('scroll', () => { if (pressTimer) clearPress(); }, { passive: true });
      scroll.addEventListener('contextmenu', (e) => {
        const row = e.target.closest('.msg-row');
        if (!row) return;
        e.preventDefault();
        // A long-press can also fire contextmenu right after the timer; do not
        // stack a second action sheet on top of the first one.
        clearPress();
        openMessageActions(row);
      });
      scroll.addEventListener('click', async (e) => {
        const img = e.target.closest('.chat-image-img');
        if (img) {
          const handle = TP.ui.modal(`<div class="image-viewer"><img src="${escAttr(img.src)}" alt="查看图片"><button class="image-viewer-close" data-close-modal>${TP.icon('x', 22)}</button></div>`, { className: 'image-viewer-card', type: 'center' });
          return;
        }
      });
      async function openMessageActions(row) {
        // Never stack two message-action sheets; Android Edge can fire both the
        // long-press timer and the native contextmenu event.
        if (document.querySelector('#modalRoot .action-sheet')) return;
        const id = row.dataset.mid;
        const message = id ? await TP.db.get('messages', id) : null;
        if (!message) return;
        const canQuote = ['text', 'image', 'survey'].includes(message.type);
        const options = [];
        if (message.type === 'text') options.push({ label: '复制', icon: 'copy', value: 'copy' });
        if (canQuote) options.push({ label: '引用', icon: 'quote', value: 'quote' });
        if (message.sender === 'role' && message.type === 'text' && TP.settings.translateEnabled) {
          options.push({ label: message.meta?.translation ? '重新翻译为中文' : '翻译为中文', icon: 'globe', value: 'translate' });
        }
        options.push({ label: '删除这条消息', icon: 'trash', value: 'delete', danger: true });
        const action = await TP.ui.actionSheet({ title: '消息操作', options });
        if (action === 'copy') {
          await TP.files.copyText(message.text || '');
          TP.ui.toast('已复制', { type: 'success', duration: 1200 });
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
            const bubble = row.querySelector('.bubble');
            let block = bubble.querySelector('.bubble-translation');
            if (!block) {
              block = document.createElement('div');
              block.className = 'bubble-translation';
              bubble.appendChild(block);
            }
            block.innerHTML = `<span>译</span><p>${esc(translated)}</p>`;
            TP.ui.toast('翻译完成', { type: 'success', duration: 1400 });
          } catch (err) {
            console.error(err);
            TP.ui.toast(`翻译失败：${err.message || '请检查 AI 接口'}`, { type: 'error', duration: 3600 });
          }
        }
        if (action === 'quote') {
          quote = {
            sender: message.sender,
            text: message.type === 'image' ? '[图片]' : message.type === 'survey' ? '[问卷调查]' : (message.text || '').slice(0, 140),
            name: message.sender === 'user' ? TP.settings.user.name : contact.name
          };
          quoteTextEl.textContent = `${quote.sender === 'user' ? '你' : contact.name}：${quote.text}`;
          quoteBar.hidden = false;
          input.focus();
        }
        if (action === 'delete') {
          const ok = await TP.ui.dialog({ title: '删除这条消息？', message: '只删除本机上的这一条记录。', confirmText: '删除', danger: true });
          if (!ok) return;
          await TP.db.remove('messages', message.id);
          row.remove();
        }
      }

      /* ---- behavior panel ---- */
      function openBehaviorPanel() {
        const b = TP.util.deepMerge(TP.seed.defaultBehavior(), contact.behavior || {});
        const range = (key, label, min, max, step, value, unit = '%', desc = '') => {
          const pct = max > min ? ((Number(value) - min) / (max - min)) * 100 : 0;
          return `<div class="probability-slider" data-prob-wrap="${key}">
            <div class="probability-slider-head">
              <span class="probability-copy"><strong>${label}</strong>${desc ? `<small>${desc}</small>` : ''}</span>
              <span class="probability-stepper">
                <button type="button" class="prob-step" data-prob-step="-1" data-prob-key="${key}" aria-label="减少">−</button>
                <output id="out_${key}">${value}${unit}</output>
                <button type="button" class="prob-step" data-prob-step="1" data-prob-key="${key}" aria-label="增加">＋</button>
              </span>
            </div>
            <input type="range" id="beh_${key}" min="${min}" max="${max}" step="${step}" value="${value}" data-unit="${unit}" style="--progress:${pct}%">
            <div class="probability-scale"><span>${min}${unit}</span><span class="prob-mid">拖动或点按调整</span><span>${max}${unit}</span></div>
          </div>`;
        };
        const tab = (id, label, icon) => `<button class="behavior-tab" data-behavior-tab="${id}">${TP.icon(icon, 15)}<span>${label}</span></button>`;
        const body = `<div class="behavior-panel behavior-panel-v2">
          <section class="behavior-hero">
            <div class="behavior-hero-person">${TP.ui.avatar(contact, 46)}<div><strong>${esc(contact.name)}</strong><small>${esc(contact.relation || '角色')} · 所有互动只使用字卡素材</small></div></div>
            <div class="behavior-hero-chips"><span>${TP.icon('cards', 13)} 公用 + 专属字卡</span><span>${TP.icon('shield', 13)} 不调用 AI</span></div>
          </section>
          <nav class="behavior-tabs">
            ${tab('reply', '回复', 'message')}
            ${tab('proactive', '主动', 'sparkles')}
            ${tab('call', '通话', 'phone')}
            ${tab('identity', '头像备注', 'user')}
            ${tab('phone', '查手机', 'shield')}
          </nav>
          <div class="behavior-pane active" data-behavior-pane="reply">
            <section class="behavior-section">
              <h3>${TP.icon('message', 18)} 聊天回复</h3>
              ${range('textChance', '发送文字概率', 0, 100, 1, b.textChance, '%', '没有文字字卡时会自动改发其他字卡')}
              <div class="behavior-dual">
                <label><span>每次回复条数 · 最少</span><select id="beh_repliesMin">${[1,2,3,4,5].map(n => `<option ${Number(b.repliesMin) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
                <label><span>最多</span><select id="beh_repliesMax">${[1,2,3,4,5,6,7,8,9,10].map(n => `<option ${Number(b.repliesMax) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
              </div>
              <div class="behavior-dual">
                <label><span>被动回复速度 · 最少（秒）</span><input type="number" id="beh_delayMin" min="1" max="60" value="${b.delayMin}"></label>
                <label><span>最多（秒）</span><input type="number" id="beh_delayMax" min="1" max="720" value="${b.delayMax}"></label>
              </div>
              ${range('quoteChance', '引用用户消息概率', 10, 100, 1, b.quoteChance)}
            </section>
            <section class="behavior-section">
              <h3>${TP.icon('sticker', 18)} 字卡素材</h3>
              ${range('stickerChance', '发送表情包概率', 10, 50, 1, b.stickerChance)}
              <div class="behavior-dual">
                <label><span>每次表情包 · 最少</span><select id="beh_stickerMin">${[1,2,3,4,5].map(n => `<option ${clamp(b.stickerMin || 1,1,5) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
                <label><span>最多</span><select id="beh_stickerMax">${[1,2,3,4,5,6,7,8,9,10].map(n => `<option ${clamp(b.stickerMax || 3,1,10) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
              </div>
              ${range('patChance', '拍一拍概率', 10, 30, 1, b.patChance)}
              ${range('emojiWithTextChance', 'emoji 与文字一起出现', 10, 20, 1, b.emojiWithTextChance)}
              ${range('emojiAloneChance', 'emoji 单独出现', 10, 20, 1, b.emojiAloneChance)}
              ${range('recallChance', '角色撤回消息概率', 0, 20, 1, b.recallChance)}
            </section>
            <section class="behavior-section">
              <h3>${TP.icon('message', 18)} 聊天行为</h3>
              <label class="toggle-row inline-toggle"><span><strong>拾取聊天记录</strong><small>随机把你说过的一句话当作 TA 的字卡发回来</small></span><span class="toggle"><input type="checkbox" id="beh_chatPickup" ${b.chatPickup ? 'checked' : ''}><span class="toggle-track"></span></span></label>
              <div class="behavior-conditional" id="pickupChanceWrap" ${b.chatPickup ? '' : 'hidden'}>
                ${range('chatPickupChance', '拾取触发概率', 1, 20, 1, b.chatPickupChance, '%', '每次回复时可能偷走一句你说过的话')}
              </div>
              <label class="toggle-row inline-toggle"><span><strong>已读不回</strong><small>触发后 TA 不回复，只通知你已读</small></span><span class="toggle"><input type="checkbox" id="beh_readNoReply" ${b.readNoReply ? 'checked' : ''}><span class="toggle-track"></span></span></label>
              <div class="behavior-conditional" id="readNoReplyChanceWrap" ${b.readNoReply ? '' : 'hidden'}>
                ${range('readNoReplyChance', '已读不回触发概率', 1, 5, 1, b.readNoReplyChance, '%', '每次回复时可能直接不回复')}
              </div>
            </section>
          </div>
          <div class="behavior-pane" data-behavior-pane="proactive">
            <section class="behavior-section">
              <h3>${TP.icon('sparkles', 18)} 主动联系</h3>
              <label class="toggle-row inline-toggle"><span><strong>主动发言模式</strong><small>在独处时偶尔主动发来字卡</small></span><span class="toggle"><input type="checkbox" id="beh_proactive" ${b.proactive ? 'checked' : ''}><span class="toggle-track"></span></span></label>
              <div class="behavior-conditional" id="proactiveChanceWrap" ${b.proactive ? '' : 'hidden'}>
                ${range('proactiveChance', '主动发言触发概率', 5, 50, 1, b.proactiveChance, '%', '角色主动发来字卡的概率')}
                ${range('proactiveIntervalMin', '最短主动间隔', 30, 60, 1, b.proactiveIntervalMin ?? 30, '分钟', '后台 tick 的最短判定间隔')}
                ${range('proactiveIntervalMax', '最长主动间隔', 60, 1440, 1, b.proactiveIntervalMax ?? 60, '分钟', '后台 tick 的最长判定间隔')}
              </div>
              ${range('letterChance', '角色主动寄信概率', 5, 35, 1, b.letterChance)}
              ${range('giftChance', '角色主动送礼物概率', 10, 50, 1, b.giftChance ?? 20, '%', '从商店随机买一份礼物，5 小时送达')}
              ${range('transferChance', '角色主动转账概率', 10, 50, 1, b.transferChance ?? 20, '%', '随机转账 10～10000 元')}
              ${range('rejectGroupChance', '拒绝加入群聊概率', 0, 10, 1, b.rejectGroupChance)}
            </section>
          </div>
          <div class="behavior-pane" data-behavior-pane="call">
            <section class="behavior-section">
              <h3>${TP.icon('phone', 18)} 角色打给你</h3>
              ${range('callVoiceChance', '角色打电话概率', 0, 20, 1, b.callVoiceChance ?? 15, '%', '收到你的消息后，TA 可能改为打来语音电话')}
              ${range('callVideoChance', '角色打视频概率', 0, 20, 1, b.callVideoChance ?? 15, '%', '收到你的消息后，TA 可能改为打来视频电话')}
            </section>
            <section class="behavior-section">
              <h3>${TP.icon('phone', 18)} 你打给角色</h3>
              ${range('rejectVoiceChance', '角色拒绝电话概率', 5, 10, 1, b.rejectVoiceChance, '%', '你拨打语音电话时，TA 可能直接拒绝')}
              ${range('rejectVideoChance', '角色拒绝视频概率', 5, 10, 1, b.rejectVideoChance, '%', '你拨打视频电话时，TA 可能直接拒绝')}
            </section>
          </div>
          <div class="behavior-pane" data-behavior-pane="identity">
            <section class="behavior-section">
              <h3>${TP.icon('user', 18)} 头像与称呼</h3>
              ${range('avatarRequestChance', '角色申请换头像概率', 1, 10, 1, b.avatarRequestChance, '%', 'TA 可能主动请你帮 TA 选一个新头像')}
              ${range('userAvatarRequestChance', '角色申请给用户换头像概率', 2, 10, 1, b.userAvatarRequestChance ?? 5, '%', 'TA 可能主动申请帮你换一个头像')}
              ${range('remarkAgreeChance', '角色同意修改备注概率', 10, 50, 1, b.remarkAgreeChance, '%', '你提交改备注申请后，TA 同意的概率')}
              <button class="btn btn-secondary btn-sm" id="beh_requestAvatar">${TP.icon('user', 15)} 立即让 TA 申请换头像</button>
            </section>
          </div>
          <div class="behavior-pane" data-behavior-pane="phone">
            <section class="behavior-section">
              <h3>${TP.icon('shield', 18)} 查手机权限</h3>
              <label class="toggle-row inline-toggle"><span><strong>允许查手机</strong><small>允许 TA 查看你与别人的聊天</small></span><span class="toggle"><input type="checkbox" id="beh_phoneCheck" ${b.phoneCheck ? 'checked' : ''}><span class="toggle-track"></span></span></label>
              <div id="phoneCheckOptions" class="${b.phoneCheck ? '' : 'disabled'}">
                ${range('phoneCheckAuto', '自动触发概率', 1, 30, 1, b.phoneCheckAuto)}
                <div class="permission-list">
                  <label><input type="checkbox" id="beh_lockChat" ${b.phoneCheckActions?.lockChat !== false ? 'checked' : ''}><span><strong>锁住另一个联系人的聊天</strong><small>发起 20 分钟锁定申请</small></span></label>
                  <label class="permission-sub"><input type="checkbox" id="beh_lockNoConsent" ${b.phoneCheckActions?.noConsentLock === true ? 'checked' : ''}><span><strong>锁聊天不需要我同意</strong><small>开启后角色直接锁定，不再弹允许/不允许</small></span></label>
                  <label><input type="checkbox" id="beh_sendAsUser" ${b.phoneCheckActions?.sendAsUser !== false ? 'checked' : ''}><span><strong>代你给另一个角色发消息</strong><small>以你的名义发送一条消息</small></span></label>
                  <label class="permission-sub"><input type="checkbox" id="beh_sendNoConsent" ${b.phoneCheckActions?.noConsentSend === true ? 'checked' : ''}><span><strong>代发消息不需要我同意</strong><small>开启后角色直接代发，不再弹允许/不允许</small></span></label>
                </div>
              </div>
              <button class="btn btn-secondary btn-sm" id="beh_runPhone">${TP.icon('shield', 15)} 立即让 TA 查一次手机</button>
            </section>
          </div>
          <div class="behavior-actions">
            <button class="btn btn-ghost btn-sm" id="beh_chatBgFromPanel">${TP.icon('image', 15)} 设置聊天背景</button>
            <button class="btn btn-ghost btn-sm" id="beh_bubbleCssFromPanel">${TP.icon('edit', 15)} 自定义气泡 CSS</button>
          </div>
        </div>`;
        const handle = TP.ui.sheet({
          title: '角色行为设置',
          subtitle: '分类调整概率；保存后只影响与 TA 的聊天。',
          body,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveBehavior">保存设置</button>`
        });
        const card = handle.card;
        const panes = card.querySelectorAll('[data-behavior-pane]');
        const tabs = card.querySelectorAll('[data-behavior-tab]');
        tabs.forEach(btn => btn.addEventListener('click', () => {
          tabs.forEach(t => t.classList.toggle('active', t === btn));
          panes.forEach(p => p.classList.toggle('active', p.dataset.behaviorPane === btn.dataset.behaviorTab));
          card.querySelector('.sheet-body')?.scrollTo({ top: 0, behavior: 'smooth' });
        }));
        const probabilityKeys = ['textChance', 'quoteChance', 'stickerChance', 'patChance', 'emojiWithTextChance', 'emojiAloneChance', 'recallChance', 'rejectGroupChance', 'letterChance', 'giftChance', 'transferChance', 'phoneCheckAuto', 'callVoiceChance', 'callVideoChance', 'rejectVoiceChance', 'rejectVideoChance', 'avatarRequestChance', 'userAvatarRequestChance', 'remarkAgreeChance', 'chatPickupChance', 'readNoReplyChance', 'proactiveChance', 'proactiveIntervalMin', 'proactiveIntervalMax'];
        const syncRange = (key) => {
          const inputEl = card.querySelector(`#beh_${key}`);
          const out = card.querySelector(`#out_${key}`);
          if (!inputEl) return;
          const min = Number(inputEl.min);
          const max = Number(inputEl.max);
          const pct = max > min ? ((Number(inputEl.value) - min) / (max - min)) * 100 : 0;
          inputEl.style.setProperty('--progress', `${pct}%`);
          if (out) out.textContent = `${inputEl.value}${inputEl.dataset.unit || '%'}`;
        };
        probabilityKeys.forEach(key => {
          const inputEl = card.querySelector(`#beh_${key}`);
          if (!inputEl) return;
          syncRange(key);
          inputEl.addEventListener('input', () => syncRange(key));
        });
        card.querySelectorAll('[data-prob-step]').forEach(btn => {
          btn.addEventListener('click', () => {
            const inputEl = card.querySelector(`#beh_${btn.dataset.probKey}`);
            if (!inputEl) return;
            const step = Number(inputEl.step) || 1;
            const min = Number(inputEl.min);
            const max = Number(inputEl.max);
            inputEl.value = clamp(Number(inputEl.value) + Number(btn.dataset.probStep) * step, min, max);
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
          });
        });
        card.querySelector('#beh_phoneCheck').addEventListener('change', (e) => {
          card.querySelector('#phoneCheckOptions').classList.toggle('disabled', !e.target.checked);
        });
        card.querySelector('#beh_chatPickup').addEventListener('change', (e) => {
          card.querySelector('#pickupChanceWrap').hidden = !e.target.checked;
        });
        card.querySelector('#beh_readNoReply').addEventListener('change', (e) => {
          card.querySelector('#readNoReplyChanceWrap').hidden = !e.target.checked;
        });
        card.querySelector('#beh_proactive').addEventListener('change', (e) => {
          card.querySelector('#proactiveChanceWrap').hidden = !e.target.checked;
        });
        card.querySelector('#beh_chatBgFromPanel').addEventListener('click', () => { handle.close(); openChatBackground(); });
        card.querySelector('#beh_bubbleCssFromPanel').addEventListener('click', () => { handle.close(); openBubbleCss(); });
        card.querySelector('#beh_requestAvatar').addEventListener('click', async () => {
          await saveBehavior(false);
          handle.close();
          await TP.chatEngine.requestAvatarChange(contact.id, { force: true });
          TP.router.refresh();
        });
        card.querySelector('#beh_runPhone').addEventListener('click', async () => {
          await saveBehavior(false);
          handle.close();
          await TP.ui.sheet({
            title: '正在查手机',
            body: `<div class="loading-block small"><span class="spinner"></span><p>${esc(contact.name)}正拿起你的手机……</p></div>`
          });
          await TP.chatEngine.runPhoneCheck(contact.id, { manual: true });
          TP.router.refresh();
        });
        async function saveBehavior(close = true) {
          const num = (key) => Number(card.querySelector(`#beh_${key}`).value);
          let repliesMin = clamp(num('repliesMin'), 1, 5);
          let repliesMax = clamp(num('repliesMax'), 1, 10);
          if (repliesMax < repliesMin) repliesMax = repliesMin;
          let delayMin = clamp(num('delayMin'), 1, 60);
          let delayMax = clamp(num('delayMax'), 1, 720);
          if (delayMax < delayMin) delayMax = delayMin;
          let stickerMin = clamp(num('stickerMin'), 1, 5);
          let stickerMax = clamp(num('stickerMax'), 1, 10);
          if (stickerMax < stickerMin) stickerMax = stickerMin;
          const updated = {
            ...contact.behavior,
            textChance: clamp(num('textChance'), 0, 100),
            repliesMin, repliesMax, delayMin, delayMax,
            quoteChance: clamp(num('quoteChance'), 10, 100),
            stickerChance: clamp(num('stickerChance'), 10, 50),
            stickerMin, stickerMax,
            patChance: clamp(num('patChance'), 10, 30),
            emojiWithTextChance: clamp(num('emojiWithTextChance'), 10, 20),
            emojiAloneChance: clamp(num('emojiAloneChance'), 10, 20),
            recallChance: clamp(num('recallChance'), 0, 20),
            rejectGroupChance: clamp(num('rejectGroupChance'), 0, 10),
            letterChance: clamp(num('letterChance'), 5, 35),
            giftChance: clamp(num('giftChance'), 10, 50),
            transferChance: clamp(num('transferChance'), 10, 50),
            callVoiceChance: clamp(num('callVoiceChance'), 0, 20),
            callVideoChance: clamp(num('callVideoChance'), 0, 20),
            rejectVoiceChance: clamp(num('rejectVoiceChance'), 5, 10),
            rejectVideoChance: clamp(num('rejectVideoChance'), 5, 10),
            avatarRequestChance: clamp(num('avatarRequestChance'), 1, 10),
            userAvatarRequestChance: clamp(num('userAvatarRequestChance'), 2, 10),
            remarkAgreeChance: clamp(num('remarkAgreeChance'), 10, 50),
            chatPickup: card.querySelector('#beh_chatPickup').checked,
            chatPickupChance: clamp(num('chatPickupChance'), 1, 20),
            readNoReply: card.querySelector('#beh_readNoReply').checked,
            readNoReplyChance: clamp(num('readNoReplyChance'), 1, 5),
            proactive: card.querySelector('#beh_proactive').checked,
            proactiveChance: clamp(num('proactiveChance'), 5, 50),
            proactiveIntervalMin: clamp(num('proactiveIntervalMin'), 30, 60),
            proactiveIntervalMax: clamp(num('proactiveIntervalMax'), 60, 1440),
            phoneCheck: card.querySelector('#beh_phoneCheck').checked,
            phoneCheckAuto: clamp(num('phoneCheckAuto'), 1, 30),
            phoneCheckActions: {
              lockChat: card.querySelector('#beh_lockChat').checked,
              sendAsUser: card.querySelector('#beh_sendAsUser').checked,
              noConsentLock: card.querySelector('#beh_lockNoConsent').checked,
              noConsentSend: card.querySelector('#beh_sendNoConsent').checked
            }
          };
          contact.behavior = updated;
          if (updated.proactiveIntervalMax < updated.proactiveIntervalMin) {
            updated.proactiveIntervalMax = updated.proactiveIntervalMin;
          }
          await TP.db.put('contacts', contact);
          if (TP.backgroundTicks) await TP.backgroundTicks.reset('contact', contact.id);
          TP.ui.toast('角色行为设置已保存', { type: 'success' });
          if (close) TP.router.refresh();
        }
        card.querySelector('#saveBehavior').addEventListener('click', () => saveBehavior(true));
      }

      /* ---- background ---- */
      function openChatBackground() {
        const handle = TP.ui.sheet({
          title: '聊天背景',
          subtitle: '只应用到当前这段聊天。',
          body: `<div class="form-stack">
            <div class="chat-bg-preview" ${contact.chatBg ? `style="background-image:url('${escAttr(contact.chatBg)}')"` : ''}>${contact.chatBg ? '' : '<span>默认浅灰背景</span>'}</div>
            <button class="btn btn-secondary btn-block" id="bgAlbum">${TP.icon('photos', 17)} 从相册选择</button>
            <button class="btn btn-secondary btn-block" id="bgFile">${TP.icon('file', 17)} 使用本地图片</button>
            ${contact.chatBg ? `<button class="btn btn-ghost btn-block danger-text" id="bgReset">恢复默认背景</button>` : ''}
          </div>`
        });
        async function apply(dataUrl) {
          contact.chatBg = dataUrl;
          contact.updatedAt = Date.now();
          await TP.db.put('contacts', contact);
          // Apply in place instead of rebuilding the whole chat. Re-rendering
          // every message while music is playing can exhaust iOS memory.
          const view = root.querySelector('.chat-view');
          if (view) {
            if (dataUrl) view.style.setProperty('--chat-bg-image', `url("${dataUrl}")`);
            else view.style.removeProperty('--chat-bg-image');
          }
          handle.close();
          TP.ui.toast('聊天背景已更新', { type: 'success' });
        }
        handle.card.querySelector('#bgAlbum').addEventListener('click', async () => {
          const url = await TP.ui.pickAlbumPhoto();
          if (!url) return;
          try {
            apply(await TP.files.compressDataUrl(url, { max: 1600, quality: 0.86 }));
          } catch (_) { TP.ui.toast('背景处理失败，请换一张图片', { type: 'error' }); }
        });
        handle.card.querySelector('#bgFile').addEventListener('click', async () => {
          const files = await TP.files.pickFiles({ accept: 'image/*' });
          if (!files[0]) return;
          try { apply(await TP.files.compressImage(files[0], { max: 1600, quality: 0.86 })); } catch (err) { TP.ui.toast('图片处理失败', { type: 'error' }); }
        });
        handle.card.querySelector('#bgReset')?.addEventListener('click', () => apply(null));
      }

      /* ---- custom bubble CSS ---- */
      /* ---- composer text color ---- */
      function openComposerColor() {
        const presets = ['#121216', '#4f4f59', '#0a84ff', '#c56f8d', '#3f9c6b', '#8a5cf6'];
        let chosen = contact.composerColor || null;
        const handle = TP.ui.sheet({
          title: '输入栏文字颜色',
          subtitle: `只作用于与 ${contact.name} 的聊天输入栏，不影响 + 号里的功能。`,
          body: `<div class="form-stack">
            <div class="composer-color-preview" id="composerColorPreview" style="--composer-color:${chosen || '#121216'}">
              <span class="composer-preview-tool">${TP.icon('smile', 20)}</span>
              <span class="composer-preview-input">发消息…</span>
              <span class="composer-preview-tool">${TP.icon('plus', 20)}</span>
            </div>
            <label class="field"><span>色盘选择</span><input type="color" id="composerColorPicker" value="${chosen || '#121216'}"></label>
            <div class="composer-color-presets">${presets.map(color => `<button type="button" class="composer-color-dot ${chosen === color ? 'selected' : ''}" data-composer-color="${color}" style="--swatch:${color}" aria-label="${color}"></button>`).join('')}</div>
            <p class="form-hint">${TP.icon('palette', 14)} 输入文字、表情按钮和 + 按钮会使用这个颜色；只保存在本机。</p>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-ghost danger-text" id="clearComposerColor">恢复默认</button><button class="btn btn-primary" id="saveComposerColor">保存并应用</button>`
        });
        const preview = handle.card.querySelector('#composerColorPreview');
        const picker = handle.card.querySelector('#composerColorPicker');
        const applyPreview = (color) => {
          chosen = color || null;
          preview.style.setProperty('--composer-color', color || '#121216');
          picker.value = color || '#121216';
          handle.card.querySelectorAll('[data-composer-color]').forEach(btn => btn.classList.toggle('selected', btn.dataset.composerColor === color));
        };
        picker.addEventListener('input', () => applyPreview(picker.value));
        handle.card.querySelectorAll('[data-composer-color]').forEach(btn => btn.addEventListener('click', () => applyPreview(btn.dataset.composerColor)));
        const persist = async (color) => {
          contact.composerColor = color || null;
          contact.updatedAt = Date.now();
          await TP.db.put('contacts', contact);
          const wrap = root.querySelector('.chat-composer-wrap');
          if (wrap) {
            if (color) wrap.style.setProperty('--composer-color', color);
            else wrap.style.removeProperty('--composer-color');
          }
          handle.close();
          TP.ui.toast(color ? '输入栏文字颜色已应用' : '已恢复默认输入栏颜色', { type: 'success' });
        };
        handle.card.querySelector('#saveComposerColor').addEventListener('click', () => persist(chosen));
        handle.card.querySelector('#clearComposerColor').addEventListener('click', () => persist(null));
      }

      function openBubbleCss() {
        const current = contact.bubbleCss || '';
        const handle = TP.ui.sheet({
          title: '自定义聊天气泡 CSS',
          subtitle: `只作用于与 ${contact.name} 的聊天；用户和角色的气泡都会应用这段 CSS。`,
          body: `<div class="form-stack">
            <label class="field"><span>CSS 指令</span><textarea id="bubbleCssInput" rows="10" spellcheck="false" placeholder="/* 例如：\n.bubble { border-radius: 16px; }\n.msg-row.mine .bubble { background: #95ec69; color: #111; }\n.msg-row.theirs .bubble { background: #ffffff; }\n*/">${esc(current)}</textarea></label>
            <p class="form-hint">${TP.icon('shield', 14)} 留空并保存即可恢复默认微信气泡。也可以只粘贴属性，例如 border-radius: 18px; background: #fff;。CSS 只保存在本机。</p>
            <div class="bubble-css-preview">
              <span class="bubble message message-received bc-preview-role">对方气泡</span>
              <span class="bubble message message-sent bc-preview-me">我的气泡</span>
            </div>
            <style id="bubbleCssPreviewStyle"></style>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-ghost danger-text" id="clearBubbleCss">清除 CSS</button><button class="btn btn-primary" id="saveBubbleCss">保存并应用</button>`
        });
        const save = async (value) => {
          const css = value.trim();
          contact.bubbleCss = css || null;
          contact.updatedAt = Date.now();
          await TP.db.put('contacts', contact);
          // Update the existing <style> in place. A full router refresh while
          // music is playing can recreate every DOM node and crash iOS WebKit.
          let styleEl = root.querySelector('#chatBubbleCustomCss');
          if (css) {
            if (!styleEl) {
              styleEl = document.createElement('style');
              styleEl.id = 'chatBubbleCustomCss';
              root.querySelector('.chat-view')?.appendChild(styleEl);
            }
            styleEl.textContent = bubbleCssText(css);
          } else if (styleEl) {
            styleEl.remove();
          }
          handle.close();
          TP.ui.toast(css ? '自定义气泡已应用' : '已恢复默认微信气泡', { type: 'success' });
        };
        const previewStyle = handle.card.querySelector('#bubbleCssPreviewStyle');
        const syncPreview = () => {
          const value = handle.card.querySelector('#bubbleCssInput').value;
          previewStyle.textContent = forceBubbleCss(value).replace(/#chatMessages/g, '.bubble-css-preview');
        };
        handle.card.querySelector('#bubbleCssInput').addEventListener('input', syncPreview);
        syncPreview();
        handle.card.querySelector('#saveBubbleCss').addEventListener('click', () => save(handle.card.querySelector('#bubbleCssInput').value));
        handle.card.querySelector('#clearBubbleCss').addEventListener('click', () => save(''));
      }

      /* ---- pat ---- */
      async function openPatPicker() {
        const cards = await TP.db.replyCards(contact.id, document.documentElement.classList.contains('low-power') ? 10 : 40);
        const pats = TP.cardlib.replyCards(cards, contact.id, ['pat']);
        if (!pats.length) {
          const go = await TP.ui.dialog({ title: '还没有拍一拍字卡', message: '公用字卡库或 TA 的专属字卡库里还没有「拍一拍」素材。要先添加一张吗？', confirmText: '去字卡库' });
          if (go) TP.router.go({ name: 'cards', params: {} });
          return;
        }
        const body = `<div class="pat-pick-grid">
          ${pats.map(card => `<button class="pat-pick-item" data-pat-card="${escAttr(card.id)}">
            <span class="pat-pick-icon">${TP.icon('hand', 20)}</span>
            <span><strong>${esc(card.front || '拍了拍你')}</strong><small>${esc(card.scope === 'public' ? '公用字卡' : `${contact.name} 的专属字卡`)}</small></span>
          </button>`).join('')}
        </div>`;
        const handle = TP.ui.sheet({
          title: '拍一拍',
          subtitle: '选择一个拍一拍字卡发给 TA。',
          body,
          footer: `<button class="btn btn-ghost btn-block" data-close-modal>取消</button>`
        });
        handle.card.querySelectorAll('[data-pat-card]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const card = pats.find(c => c.id === btn.dataset.patCard);
            if (!card) return;
            handle.close();
            const result = await TP.chatEngine.send(contact, {
              type: 'pat', text: card.front || '拍了拍你',
              meta: { cardId: card.id, cardKind: 'pat' }
            });
            if (result && result.blocked) TP.ui.toast('聊天已被锁定，暂时无法发送', { type: 'error' });
            scrollToBottom('smooth');
          });
        });
      }

      /* ---- transfer ---- */
      function openTransfer() {
        if (!TP.money) { TP.ui.toast('钱包尚未加载', { type: 'error' }); return; }
        const handle = TP.ui.sheet({
          title: '转账',
          className: 'wx-transfer-sheet',
          body: `<div class="wx-transfer-compose">
            <div class="wx-transfer-person">${TP.ui.avatar(contact, 46)}<div><strong>转账给 ${esc(displayName(contact))}</strong><small>对方有 50% 概率收下或退还</small></div></div>
            <div class="wx-transfer-amount-row"><span>¥</span><input id="transferAmount" type="number" inputmode="numeric" min="1" max="999999" placeholder="0.00"></div>
            <input class="wx-transfer-note" id="transferNote" maxlength="40" placeholder="添加转账说明">
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="sendTransfer">转账</button>`
        });
        handle.card.querySelector('#sendTransfer').addEventListener('click', async () => {
          const amount = Math.round(Number(handle.card.querySelector('#transferAmount').value));
          const note = handle.card.querySelector('#transferNote').value.trim();
          if (!amount || amount < 1) { TP.ui.toast('请输入正确金额', { type: 'error' }); return; }
          const spend = await TP.money.spendMoney(amount, `转账给 ${displayName(contact)}`);
          if (!spend.ok) { TP.ui.toast(spend.reason || '余额不足', { type: 'error' }); return; }
          const message = await TP.chatEngine.send(contact, {
            type: 'transfer', text: '转账',
            meta: { transfer: { amount, note, status: 'pending', from: 'user', to: contact.id } }
          }, { respond: false });
          if (!message || message.blocked) {
            await TP.money.refundMoney(amount, '转账未发出退回');
            TP.ui.toast('聊天已被锁定，转账未发出', { type: 'error' });
            return;
          }
          handle.close();
          const delay = 1200 + Math.random() * 1000;
          setTimeout(async () => {
            const fresh = await TP.db.get('messages', message.id).catch(() => null);
            if (!fresh) { await TP.money.refundMoney(amount, '转账未送达退回'); return; }
            const accepted = Math.random() < 0.5;
            fresh.meta = { ...(fresh.meta || {}), transfer: { ...(fresh.meta?.transfer || {}), status: accepted ? 'accepted' : 'returned' } };
            await TP.db.put('messages', fresh);
            if (!accepted) await TP.money.refundMoney(amount, `退还转账 · ${displayName(contact)}`);
            window.dispatchEvent(new CustomEvent('tp:chat-message-updated', { detail: fresh }));
            await TP.chatEngine.addSystem(contact.id,
              accepted ? `${displayName(contact)} 收下了你的转账 ¥${amount.toLocaleString()}。` : `${displayName(contact)} 退还了你的转账 ¥${amount.toLocaleString()}。`
            ).catch(() => {});
          }, delay);
        });
      }

      /* ---- survey ---- */
      function openSurvey() {
        const handle = TP.ui.sheet({
          title: '问卷调查',
          subtitle: `把这些问题交给 ${contact.name}，看 TA 会怎么回答。`,
          body: `<div class="form-stack">
            <label class="field"><span>问卷类型</span>
              <select id="surveyType">
                <option value="plain">普通问答</option>
                <option value="single">单选题</option>
                <option value="multiple">多选题</option>
                <option value="card">字卡回复</option>
              </select>
            </label>
            <label class="field"><span>问题（每行一个）</span><textarea id="surveyQuestions" rows="6" placeholder="每次打开都是空白，发送后会清空"></textarea></label>
            <label class="field" id="surveyOptionsField" hidden><span>选项（每行一个，用于单选 / 多选）</span><textarea id="surveyOptions" rows="4" placeholder="每行一个选项"></textarea></label>
            <p class="form-hint" id="surveyHint">${TP.icon('survey', 14)} 选择题由 TA 从选项中选择；字卡回复会从字卡库随机取字卡作答。</p>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="sendSurvey">发送问卷</button>`
        });
        const typeSel = handle.card.querySelector('#surveyType');
        const optionsField = handle.card.querySelector('#surveyOptionsField');
        const optionsInput = handle.card.querySelector('#surveyOptions');
        typeSel.addEventListener('change', () => {
          const choice = typeSel.value === 'single' || typeSel.value === 'multiple';
          optionsField.hidden = !choice;
          handle.card.querySelector('#surveyHint').innerHTML = `${TP.icon('survey', 14)} ${choice ? 'TA 会从你填写的选项中作答。' : typeSel.value === 'card' ? 'TA 会从字卡库随机抽取字卡作答。' : 'TA 的回答会以一条消息发送到聊天里。'}`;
        });
        handle.card.querySelector('#sendSurvey').addEventListener('click', async () => {
          const questions = handle.card.querySelector('#surveyQuestions').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8);
          if (!questions.length) { TP.ui.toast('请至少写一个问题', { type: 'error' }); return; }
          const surveyType = typeSel.value;
          const options = optionsInput.value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12);
          if ((surveyType === 'single' || surveyType === 'multiple') && !options.length) {
            TP.ui.toast('请至少填写一个选项', { type: 'error' });
            return;
          }
          const result = await TP.chatEngine.sendSurvey(contact, questions, { surveyType, options });
          if (result && result.blocked) { TP.ui.toast('聊天已被锁定，暂时无法发送', { type: 'error' }); return; }
          handle.close();
          scrollToBottom('smooth');
        });
      }

      /* ---- avatar request ---- */
      function openAvatarRequest({ fromRole = false } = {}) {
        let chosen = null;
        const avatarLimit = document.documentElement.classList.contains('low-power') ? 20 : 100;
        const cardsPromise = Promise.all([
          TP.db.sampleCards({ scope: 'public', kind: 'avatar', limit: avatarLimit }),
          TP.db.sampleCards({ scope: 'user', kind: 'avatar', limit: avatarLimit }),
          TP.db.sampleCards({ scope: 'character', ownerId: contact.id, kind: 'avatar', limit: avatarLimit })
        ]).then(parts => {
          const all = parts.flat();
          const seen = new Set();
          return [
            ...TP.cardlib.libraryCards(all, contact.id, 'avatar'),
            ...TP.cardlib.cardsIn(all, { scope: 'user', kind: 'avatar' })
          ].filter(card => {
            if (!card || !card.dataUrl || seen.has(card.id)) return false;
            seen.add(card.id);
            return true;
          });
        });
        const handle = TP.ui.sheet({
          title: fromRole ? `帮 ${contact.name} 换头像` : `更换 ${contact.name} 的头像`,
          subtitle: fromRole ? 'TA 主动请你来选一个新头像。' : '直接从相册、本地图片或字卡库选择；手动更换不受冷却限制。',
          body: `<div class="form-stack">
            <div class="avatar-request-preview" id="avatarRequestPreview">${TP.ui.avatar(contact, 88)}<span>当前头像</span></div>
            <div class="avatar-source-actions">
              <button class="btn btn-secondary btn-sm" id="avatarFromAlbum">${TP.icon('photos', 16)} 相册</button>
              <button class="btn btn-secondary btn-sm" id="avatarFromFile">${TP.icon('file', 16)} 本地图片</button>
              <button class="btn btn-secondary btn-sm" id="avatarFromCards">${TP.icon('user', 16)} 字卡库头像</button>
            </div>
            <section class="avatar-card-section" id="avatarCardSection" hidden>
              <div class="avatar-card-head"><strong>${TP.icon('cards', 14)} 字卡库 · 头像</strong><button class="text-action" id="avatarGoLibrary">去添加</button></div>
              <div class="avatar-card-grid" id="avatarCardGrid"><span class="sticker-loading">正在读取…</span></div>
            </section>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="applyAvatar" disabled>确定新头像</button>`
        });
        const preview = handle.card.querySelector('#avatarRequestPreview');
        const applyBtn = handle.card.querySelector('#applyAvatar');
        function setPreview(dataUrl) {
          chosen = dataUrl;
          preview.innerHTML = TP.ui.avatar({ ...contact, avatar: dataUrl }, 88) + '<span>新头像预览</span>';
          applyBtn.disabled = false;
        }
        handle.card.querySelector('#avatarFromAlbum').addEventListener('click', async () => {
          const url = await TP.ui.pickAlbumPhoto();
          if (url) setPreview(url);
        });
        handle.card.querySelector('#avatarFromFile').addEventListener('click', async () => {
          const files = await TP.files.pickFiles({ accept: 'image/png,image/jpeg,.png,.jpg,.jpeg' });
          if (!files[0]) return;
          try { setPreview(await TP.files.compressImage(files[0], { max: 500, quality: 0.86 })); } catch (err) { TP.ui.toast('图片处理失败', { type: 'error' }); }
        });
        handle.card.querySelector('#avatarFromCards').addEventListener('click', async () => {
          const section = handle.card.querySelector('#avatarCardSection');
          section.hidden = false;
          const grid = handle.card.querySelector('#avatarCardGrid');
          const avatars = await cardsPromise;
          if (!avatars.length) {
            grid.innerHTML = `<p class="form-note">字卡库的「头像」里还没有素材。可以在公用或 ${esc(contact.name)} 的专属字卡库里添加 .jpg / .png 头像。</p>`;
            return;
          }
          grid.innerHTML = avatars.map(card => `<button class="avatar-card-item" data-avatar-card="${escAttr(card.id)}">
            <img src="${escAttr(card.dataUrl)}" alt="${escAttr(card.front || '头像')}">
            <span>${esc(card.scope === 'public' ? '公用' : '专属')}</span>
          </button>`).join('');
          grid.querySelectorAll('[data-avatar-card]').forEach(btn => {
            btn.addEventListener('click', () => {
              const card = avatars.find(c => c.id === btn.dataset.avatarCard);
              if (card) setPreview(card.dataUrl);
            });
          });
        });
        handle.card.querySelector('#avatarGoLibrary').addEventListener('click', () => {
          handle.close();
          TP.router.go({ name: 'cards', params: {} });
        });
        applyBtn.addEventListener('click', async () => {
          if (!chosen) return;
          contact.avatar = chosen;
          contact.updatedAt = Date.now();
          if (fromRole) contact.avatarCooldownUntil = Date.now() + 12 * 60 * 60 * 1000;
          await TP.db.put('contacts', contact);
          const pendingRequests = await TP.db.recentMessages(contact.id, document.documentElement.classList.contains('low-power') ? 20 : 100).catch(() => []);
          for (const request of pendingRequests) {
            if (request.meta?.roleAvatarRequest && !request.meta?.roleAvatarResolved) {
              request.meta = { ...request.meta, roleAvatarResolved: true };
              await TP.db.put('messages', request);
            }
          }
          await TP.chatEngine.addSystem(contact.id, fromRole ? `你帮${contact.name}换了一个新头像。` : `${contact.name} 同意了你的换头像申请。`);
          await TP.chatEngine.addRoleCard(contact.id);
          handle.close();
          TP.router.refresh();
          TP.ui.toast('头像已更换', { type: 'success' });
        });
      }

      /* ---- remark request ---- */
      async function openRemarkRequest() {
        const cards = await TP.db.replyCards(contact.id, document.documentElement.classList.contains('low-power') ? 10 : 40);
        const notes = TP.cardlib.replyCards(cards, contact.id, ['note']);
        if (!notes.length) {
          const go = await TP.ui.dialog({ title: '还没有备注字卡', message: '改备注只能从字卡库的「备注」栏随机抽取。要先添加备注字卡吗？', confirmText: '去字卡库' });
          if (go) TP.router.go({ name: 'cards', params: {} });
          return;
        }
        const note = pick(notes);
        const newName = String(note.front || TP.cardlib.replyTextOf(note) || '').trim().slice(0, 20);
        if (!newName) { TP.ui.toast('这张备注字卡没有可用内容', { type: 'error' }); return; }
        const handle = TP.ui.sheet({
          title: '请 TA 改备注',
          subtitle: '只能从字卡库的「备注」栏随机抽取，不能手动输入。',
          body: `<div class="form-stack">
            <p class="form-note">当前 TA 称呼你为「${esc(contact.nicknameForUser || TP.settings.user.name)}」</p>
            <div class="remark-card-preview">
              <span class="eyebrow">REMARK CARD</span>
              <strong>${esc(newName)}</strong>
              ${note.back ? `<p>${esc(note.back)}</p>` : ''}
            </div>
            <p class="form-hint">${TP.icon('cards', 14)} 这次从备注字卡库抽到了「${esc(newName)}」。</p>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="applyRemark">提交申请</button>`
        });
        handle.card.querySelector('#applyRemark').addEventListener('click', async () => {
          const agree = clamp(contact.behavior?.remarkAgreeChance ?? 30, 10, 50);
          if (Math.random() * 100 >= agree) {
            await TP.chatEngine.addSystem(contact.id, `${contact.name} 拒绝了这次改备注申请。`);
            await TP.chatEngine.addRoleCard(contact.id);
            handle.close();
            TP.router.refresh();
            TP.ui.toast(`${contact.name} 拒绝了修改备注`, { type: 'error' });
            return;
          }
          contact.nicknameForUser = newName;
          contact.updatedAt = Date.now();
          await TP.db.put('contacts', contact);
          await TP.chatEngine.addSystem(contact.id, `${contact.name} 同意了你的改备注申请，以后 TA 会叫你「${newName}」。`);
          await TP.chatEngine.addRoleCard(contact.id);
          handle.close();
          TP.router.refresh();
          TP.ui.toast('称呼已更新', { type: 'success' });
        });
      }

    }
  };

  TP.chatEngine = {
    send,
    sendSurvey,
    runPhoneCheck,
    approveLock,
    unlockLock,
    requestUnlock,
    lockChatByUser,
    unlockUserLock,
    toggleUserLock,
    requestUserLockUnlock,
    resolveUserLockUnlock,
    sendUserLockNote,
    sendRoleTransfer,
    resolveRoleTransfer,
    isChatLocked,
    proactive,
    requestAvatarChange,
    requestUserAvatarChange,
    async addSystem(contactId, text) {
      return createMessage(contactId, { sender: 'system', type: 'event', text });
    },
    async addRoleCard(contactId) {
      const contact = await TP.db.get('contacts', contactId);
      if (!contact) return null;
      const library = await getCardLibrary(contactId);
      const pool = replyPool(library);
      if (!pool.length) return null;
      return createRoleMessage(contact, cardPayload(pick(pool)));
    }
  };

  function aiConfigured() {
    const api = TP.settings?.api;
    return !!(api && api.enabled && api.baseUrl && api.model && api.apiKey);
  }

  TP.ai = {
    isConfigured: aiConfigured,
    async test(vals) {
      const messages = [
        { role: 'system', content: '你是一个接口连通性测试助手。' },
        { role: 'user', content: '请只回复四个字：连接成功' }
      ];
      return requestAPI(vals, messages, { maxTokens: 24, timeout: 25000 });
    },
    async translate(text) {
      if (!aiConfigured()) throw new Error('AI 尚未配置或未启用');
      if (!text || !String(text).trim()) throw new Error('没有可翻译的文字');
      const api = TP.settings.api;
      const messages = [
        {
          role: 'system',
          content: '你是一个精准、克制的翻译助手。请把用户给出的文字翻译成自然、通顺的简体中文；保留原有的语气、动作描写和分行。只输出译文，不要解释，不要添加引号或标题。'
        },
        { role: 'user', content: String(text) }
      ];
      return requestAPI(api, messages, { maxTokens: 800, temperature: 0.2, timeout: 45000 });
    },
    async forumPost(netizen, context = {}) {
      if (!aiConfigured()) return null;
      const api = TP.settings.api;
      const world = context.world ? `\n【共同世界设定】${context.world}` : '';
      const recent = context.recent ? `\n【最近论坛里的话题】\n${context.recent}` : '';
      const messages = [
        {
          role: 'system',
          content: `你是 Tart 论坛里的一位普通网友，网名是「${netizen.name}」。${netizen.bio ? `你的个人简介：${netizen.bio}` : ''}${world}${recent}
请以网友身份发一条自然、有生活感、简短的中文论坛动态，像推特一样。不要提到AI、提示词或系统，不要使用 Markdown，不要写标题，不要每次都和字卡有关。长度 15–80 个汉字，只输出动态正文。`
        },
        { role: 'user', content: '请发一条你此刻想发的论坛动态。' }
      ];
      return requestAPI(api, messages, { maxTokens: 180, temperature: Math.min(1.2, Number(api.temperature) || 0.85) });
    },
    async forumComment(netizen, post, context = {}) {
      if (!aiConfigured()) return null;
      const api = TP.settings.api;
      const messages = [
        {
          role: 'system',
          content: `你是 Tart 论坛里的网友「${netizen.name}」，${netizen.bio || '说话简短自然'}。你要在一条论坛动态下留一句评论。模仿推特回复：短、自然、有观点或情绪，不要复述原文，不要提到AI、提示词或系统，不要 Markdown，只输出评论正文，15–60 个汉字。`
        },
        { role: 'user', content: `原动态：${String(post.text || '').slice(0, 300)}` }
      ];
      return requestAPI(api, messages, { maxTokens: 120, temperature: Math.min(1.15, Number(api.temperature) || 0.85) });
    },
    requestAPI
  };
})();
