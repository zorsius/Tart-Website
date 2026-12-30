(function () {
  const TP = window.TP;
  const { esc, escAttr, uid, relativeTime, formatDate } = TP.util;
  const FIVE_HOURS = 5 * 60 * 60 * 1000;
  let replyTimer = null;
  let replyTimerAt = 0;
  let replyProcessing = false;
  let letterHeartbeat = null;

  function untilLabel(ts) {
    const diff = Number(ts) - Date.now();
    if (!Number.isFinite(diff) || diff <= 0) return '即将送达';
    const totalMinutes = Math.max(1, Math.ceil(diff / 60000));
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    if (h > 0 && m > 0) return `${h} 小时 ${m} 分钟后送达`;
    if (h > 0) return `${h} 小时后送达`;
    return `${m} 分钟后送达`;
  }

  async function processDueReplies() {
    if (replyProcessing) return { count: 0 };
    replyProcessing = true;
    let count = 0;
    try {
      const [letters, contacts] = await Promise.all([TP.db.all('letters'), TP.db.all('contacts')]);
      const due = letters.filter(l => l.direction === 'out' && l.replyAt && !l.replied && Number(l.replyAt) <= Date.now());
      for (const letter of due) {
        const contact = contacts.find(c => c.id === letter.contactId);
        if (!contact) {
          letter.replied = true;
          letter.repliedAt = Date.now();
          await TP.db.put('letters', letter);
          continue;
        }
        const reply = await localLetterReply(contact, letter.subject || '没有主题的信', letter.body || '');
        const incoming = {
          id: uid('letter'), contactId: contact.id, direction: 'in',
          subject: reply.subject, subtitle: reply.subtitle || '', body: reply.body,
          createdAt: letter.replyAt || Date.now(), read: false, favorite: false
        };
        await TP.db.put('letters', incoming);
        letter.replied = true;
        letter.repliedAt = Date.now();
        await TP.db.put('letters', letter);
        count++;
        window.dispatchEvent(new CustomEvent('tp:new-letter', { detail: incoming }));
      }
      if (count) TP.ui.toast(`收到 ${count} 封回信`, { type: 'success', duration: 2800, icon: 'mail' });
      const next = (await TP.db.all('letters'))
        .filter(l => l.direction === 'out' && l.replyAt && !l.replied && Number(l.replyAt) > Date.now())
        .sort((a, b) => a.replyAt - b.replyAt)[0];
      if (next) scheduleReplyCheck(next.replyAt);
      return { count };
    } catch (err) {
      console.error('Process letter replies failed', err);
      return { count };
    } finally {
      replyProcessing = false;
    }
  }

  function scheduleReplyCheck(at) {
    const target = Number(at);
    if (!Number.isFinite(target)) return;
    if (replyTimer && replyTimerAt && replyTimerAt <= target) return;
    if (replyTimer) clearTimeout(replyTimer);
    replyTimerAt = target;
    const delay = Math.max(1000, Math.min(2147483647, target - Date.now() + 800));
    replyTimer = setTimeout(() => {
      replyTimer = null;
      replyTimerAt = 0;
      processDueReplies();
    }, delay);
  }

  async function pickLetterCards(contactId, count = 3) {
    const cards = await TP.db.replyCards(contactId, 0);
    const pool = TP.cardlib.replyCards(cards, contactId, ['text', 'note']);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.max(1, count));
  }

  function letterBodyFromCards(contact, cards) {
    const address = contact.nicknameForUser || TP.settings.user.name || '你';
    const lines = [`${address}：`, '', '见字如晤，', ''];
    cards.forEach(card => {
      const text = TP.cardlib.replyTextOf(card);
      if (text) lines.push(text, '');
    });
    lines.push(contact.name || '一个朋友');
    return lines.join('\n');
  }

  async function localProactiveLetter(contact) {
    const cards = await pickLetterCards(contact.id, 3);
    if (!cards.length) return null;
    return {
      subject: (cards[0].front || '今天想起你').slice(0, 24),
      subtitle: '见字如晤，',
      body: letterBodyFromCards(contact, cards)
    };
  }

  async function maybeProactiveLetters() {
    const [contacts, allLetters] = await Promise.all([TP.db.all('contacts'), TP.db.all('letters')]);
    const now = Date.now();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    // 角色主动寄信每天最多 3 封；回信不受此限制。
    const todayProactive = allLetters.filter(l => l.direction === 'in' && l.proactive && Number(l.createdAt) >= startOfDay.getTime()).length;
    if (todayProactive >= 3) return 0;
    let sent = 0;
    for (const contact of contacts) {
      if (sent >= 3 - todayProactive) break;
      if (now - Number(contact.lastLetterCheckAt || contact.lastProactiveLetterAt || 0) < 24 * 60 * 60 * 1000) continue;
      contact.lastLetterCheckAt = now;
      const chance = Math.min(35, Math.max(5, Number(contact.behavior?.letterChance ?? 15)));
      if (Math.random() * 100 >= chance) {
        await TP.db.put('contacts', contact);
        continue;
      }
      const letter = await localProactiveLetter(contact);
      if (!letter) {
        await TP.db.put('contacts', contact);
        continue;
      }
      const incoming = {
        id: uid('letter'), contactId: contact.id, direction: 'in',
        subject: letter.subject, subtitle: letter.subtitle || '', body: letter.body,
        createdAt: Date.now(), read: false, favorite: false, proactive: true
      };
      await TP.db.put('letters', incoming);
      contact.lastProactiveLetterAt = now;
      await TP.db.put('contacts', contact);
      sent++;
      window.dispatchEvent(new CustomEvent('tp:new-letter', { detail: incoming }));
    }
    if (sent) TP.ui.toast(`收到 ${sent} 封主动来信`, { type: 'success', duration: 3000, icon: 'mail' });
    return sent;
  }

  function startLetterHeartbeat() {
    if (letterHeartbeat) return;
    letterHeartbeat = setInterval(() => {
      processDueReplies();
      maybeProactiveLetters();
    }, 30 * 60 * 1000);
  }

  TP.screens.mail = {
    async render() {
      await processDueReplies();
      const [contacts, letters] = await Promise.all([TP.db.all('contacts'), TP.db.all('letters')]);
      const sorted = letters.sort((a, b) => b.createdAt - a.createdAt);
      const inbox = sorted.filter(l => l.direction === 'in');
      const sent = sorted.filter(l => l.direction === 'out');
      const unread = inbox.filter(l => !l.read).length;
      const nameOf = id => contacts.find(c => c.id === id)?.name || '已离开的人';
      const avatarOf = id => contacts.find(c => c.id === id) || { name: '?', avatar: '' };
      const renderLetter = (letter) => {
        const pending = letter.direction === 'out' && letter.replyAt && !letter.replied;
        return `<button class="mail-letter-row ${letter.read || letter.direction === 'out' ? '' : 'unread'}" data-letter-id="${escAttr(letter.id)}">
        <span class="mail-letter-avatar">${TP.ui.avatar(avatarOf(letter.contactId), 46)}${letter.direction === 'in' && !letter.read ? '<i></i>' : ''}</span>
        <span class="mail-letter-copy">
          <span class="mail-letter-top"><strong>${letter.direction === 'in' ? esc(nameOf(letter.contactId)) : '寄给 ' + esc(nameOf(letter.contactId))}</strong><span>${esc(relativeTime(letter.createdAt))}</span></span>
          <span class="mail-letter-subject">${esc(letter.subject || '无题')}${pending ? ' <em class="mail-pending-tag">等待回信</em>' : ''}</span>
          ${letter.subtitle ? `<span class="mail-letter-subtitle">${esc(letter.subtitle)}</span>` : ''}
          <span class="mail-letter-excerpt">${esc(pending ? `回信预计在 ${untilLabel(letter.replyAt)}` : (letter.body || '').replace(/\n+/g, ' ').slice(0, 70) + '…')}</span>
        </span>
        ${letter.favorite ? `<span class="mail-fav-mark">${TP.icon('star-fill', 13)}</span>` : ''}
      </button>`;
      };
      const user = TP.settings.user || {};
      const userAvatar = { name: user.name || '我', avatar: user.avatar || '' };
      const html = `<div class="app-view mail-view ios-mail mail-qq-view">
        ${TP.ui.navbar('Tart信箱', { back: true })}
        <header class="mail-qq-top">
          <button class="mail-qq-back js-nav-back" aria-label="返回">${TP.icon('chevron-left', 20)}</button>
          <span class="mail-qq-user-avatar">${TP.ui.avatar(userAvatar, 38)}</span>
          <span class="mail-qq-user-copy"><strong>${esc(user.name || '我')}</strong><small>QQ邮箱 · 在线</small></span>
          <button class="mail-qq-top-btn" id="composeLetter">写信</button>
          <button class="mail-qq-top-btn icon" id="mailMenu" aria-label="信箱菜单">${TP.icon('align-left', 16)}</button>
        </header>
        <div class="screen-scroll mail-scroll">
          <div class="mail-qq-folder-title">${TP.icon('mail', 14)} 我的信箱 <span>${inbox.length + sent.length} 封</span></div>
          <div class="mail-tabs mail-qq-tabs">
            <button class="active" data-mail-tab="in">收到的信 ${unread ? `<b>${unread}</b>` : ''}</button>
            <button data-mail-tab="out">寄出的信</button>
            <button data-mail-tab="fav">收藏的信</button>
          </div>
          <div class="mail-list mail-qq-list" id="mailList">
            <div class="mail-tab-panel" data-mail-panel="in">
              ${inbox.length ? inbox.map(renderLetter).join('') : TP.ui.emptyState('mail', '还没有来信', '给某个角色写一封信，等风把回信送来。', `<button class="btn btn-primary btn-sm" id="emptyWriteLetter">写第一封信</button>`)}
            </div>
            <div class="mail-tab-panel" data-mail-panel="out" hidden>
              ${sent.length ? sent.map(renderLetter).join('') : TP.ui.emptyState('send-plane', '还没有寄出的信', '有些话写下来，会比说出来更容易。', `<button class="btn btn-primary btn-sm" id="emptyWriteLetterOut">写一封信</button>`)}
            </div>
            <div class="mail-tab-panel" data-mail-panel="fav" hidden>
              ${sorted.filter(l => l.favorite).length ? sorted.filter(l => l.favorite).map(renderLetter).join('') : TP.ui.emptyState('star', '还没有收藏的信', '点开一封信，在右上角点亮星星。')}
            </div>
          </div>
          <p class="mail-foot">${TP.icon('pen', 14)} 信件仅保存在本机 · 回信会在寄出 5 小时后送达</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root, params, ctx) {
      const contacts = await TP.db.all('contacts');
      const openCompose = () => openLetterComposer(contacts, () => TP.router.refresh());
      root.querySelector('#composeLetter').addEventListener('click', openCompose);
      root.querySelector('#emptyWriteLetter')?.addEventListener('click', openCompose);
      root.querySelector('#emptyWriteLetterOut')?.addEventListener('click', openCompose);
      const openById = async (id) => {
        const letter = await TP.db.get('letters', id);
        if (!letter) return;
        if (letter.direction === 'in' && !letter.read) {
          letter.read = true;
          await TP.db.put('letters', letter);
        }
        openLetter(letter, contacts, () => TP.router.refresh());
      };
      root.querySelectorAll('[data-letter-id]').forEach(el => el.addEventListener('click', () => openById(el.dataset.letterId)));
      root.querySelectorAll('[data-mail-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          root.querySelectorAll('[data-mail-tab]').forEach(b => b.classList.toggle('active', b === btn));
          root.querySelectorAll('[data-mail-panel]').forEach(panel => { panel.hidden = panel.dataset.mailPanel !== btn.dataset.mailTab; });
        });
      });
      root.querySelector('#mailMenu').addEventListener('click', async () => {
        const value = await TP.ui.actionSheet({
          title: '信箱',
          options: [
            { label: '用户已寄出的信', icon: 'send-plane', value: 'out' },
            { label: '角色已寄出的信', icon: 'mail', value: 'in' },
            { label: '收藏的信', icon: 'star', value: 'fav' }
          ]
        });
        if (!value) return;
        if (value === 'out') {
          const tab = root.querySelector('[data-mail-tab="out"]');
          if (tab) tab.click();
          return;
        }
        if (value === 'fav') {
          const tab = root.querySelector('[data-mail-tab="fav"]');
          if (tab) tab.click();
          return;
        }
        const letters = (await TP.db.all('letters')).filter(l => l.direction === 'in').sort((a, b) => b.createdAt - a.createdAt);
        if (!letters.length) { TP.ui.toast('还没有角色寄出的信', { duration: 2200 }); return; }
        const groups = new Map();
        letters.forEach(letter => {
          if (!groups.has(letter.contactId)) groups.set(letter.contactId, []);
          groups.get(letter.contactId).push(letter);
        });
        const body = `<div class="mail-ios-groups">${Array.from(groups.entries()).map(([contactId, list]) => {
          const person = contacts.find(c => c.id === contactId) || { name: '已离开的人', avatar: '' };
          return `<section class="mail-ios-group">
            <header>${TP.ui.avatar(person, 26)}<strong>${esc(person.name)}</strong><small>${list.length} 封</small></header>
            ${list.map(letter => `<button class="mail-ios-letter" data-open-mail-letter="${escAttr(letter.id)}">
              <span><strong>${esc(letter.subject || '无题')}</strong>${letter.subtitle ? `<em>${esc(letter.subtitle)}</em>` : ''}<small>${esc(relativeTime(letter.createdAt))}</small></span>
              ${letter.read ? '' : '<i class="mail-ios-unread"></i>'}
            </button>`).join('')}
          </section>`;
        }).join('')}</div>`;
        const sheet = TP.ui.sheet({ title: '角色已寄出的信', subtitle: '按角色分类查看', body, footer: `<button class="btn btn-ghost btn-block" data-close-modal>关闭</button>` });
        sheet.card.querySelectorAll('[data-open-mail-letter]').forEach(btn => btn.addEventListener('click', () => {
          const id = btn.dataset.openMailLetter;
          sheet.close();
          setTimeout(() => openById(id), 120);
        }));
      });
      const onNewLetter = () => {
        if (TP.router.current.name === 'mail') TP.router.refresh();
      };
      window.addEventListener('tp:new-letter', onNewLetter);
      ctx.onDestroy(() => window.removeEventListener('tp:new-letter', onNewLetter));
    }
  };

  function openLetter(letter, contacts, onChanged) {
    const contact = contacts.find(c => c.id === letter.contactId) || { name: '已离开的人', avatar: '' };
    let openingReplyComposer = false;
    const handle = TP.ui.modal(`<div class="letter-view mail-qq-letter-view">
      <div class="letter-toolbar mail-qq-letter-top">
        <button data-close-modal class="letter-tool-btn">${TP.icon('chevron-left', 20)}</button>
        <span class="mail-qq-letter-person">${TP.ui.avatar(contact, 30)}<span><strong>${esc(contact.name)}</strong><small>${letter.direction === 'in' ? '写给你的信' : '你寄出的信'}</small></span></span>
        <div class="letter-tools">
          <button class="letter-tool-btn ${letter.favorite ? 'active' : ''}" id="favLetter" aria-label="收藏">${TP.icon(letter.favorite ? 'star-fill' : 'star', 18)}</button>
          <button class="letter-tool-btn" id="deleteLetter" aria-label="删除">${TP.icon('trash', 18)}</button>
        </div>
      </div>
      <div class="mail-qq-letter-scroll">
        <div class="mail-qq-letter-date">${esc(formatDate(letter.createdAt, true))}</div>
        <div class="mail-qq-letter-bubble ${letter.direction === 'in' ? 'received' : 'sent'}">
          <div class="mail-qq-letter-stamp">${TP.icon('mail', 14)} ${letter.direction === 'in' ? '收到一封信' : '寄出一封信'}</div>
          <h1>${esc(letter.subject || '无题')}</h1>
          ${letter.subtitle ? `<p class="letter-subtitle">${esc(letter.subtitle)}</p>` : ''}
          <div class="letter-body">${esc(letter.body || '').replace(/\n/g, '<br>')}</div>
          <div class="mail-qq-letter-meta">${letter.direction === 'in' ? `—— ${esc(contact.name)}` : `—— ${esc(TP.settings.user.name)}`}<small>${letter.direction === 'out' ? (letter.replied ? '已收到回信' : letter.replyAt ? `回信预计在 ${esc(untilLabel(letter.replyAt))}` : '等待回信') : esc(formatDate(letter.createdAt, true))}</small></div>
        </div>
      </div>
      <div class="mail-qq-letter-bottom">
        <span>${letter.direction === 'in' ? '读完后，给 TA 回一封信吧' : '这封信会慢慢送到 TA 手里'}</span>
        ${letter.direction === 'in' ? `<button id="replyLetter">回信</button>` : ''}
      </div>
    </div>`, { className: 'letter-modal mail-qq-chat-modal', type: 'center', onClose: () => {
      if (!openingReplyComposer && onChanged) onChanged();
    } });
    handle.card.querySelector('#favLetter').addEventListener('click', async () => {
      letter.favorite = !letter.favorite;
      await TP.db.put('letters', letter);
      handle.card.querySelector('#favLetter').classList.toggle('active', letter.favorite);
      handle.card.querySelector('#favLetter').innerHTML = TP.icon(letter.favorite ? 'star-fill' : 'star', 19);
    });
    handle.card.querySelector('#replyLetter')?.addEventListener('click', () => {
      openingReplyComposer = true;
      handle.close();
      // Open after the detail modal has fully unmounted. The mailbox refresh
      // is suppressed above so it cannot call closeAllModals() on this sheet.
      setTimeout(() => openLetterComposer([contact], () => { if (onChanged) onChanged(); }), 40);
    });
    handle.card.querySelector('#deleteLetter').addEventListener('click', async () => {
      const ok = await TP.ui.dialog({ title: '删除这封信？', message: '信件将从本机永久删除。', confirmText: '删除', danger: true });
      if (!ok) return;
      await TP.db.remove('letters', letter.id);
      handle.close();
      TP.ui.toast('信已删除');
    });
  }

  function openLetterComposer(contacts, onSent) {
    if (!contacts.length) {
      TP.ui.toast('请先添加一位联系人，再给 TA 写信', { type: 'error' });
      return;
    }
    const options = contacts.map(c => `<option value="${escAttr(c.id)}">${esc(c.name)}</option>`).join('');
    const handle = TP.ui.sheet({
      title: '写一封信',
      className: 'mail-qq-compose-sheet',
      subtitle: '慢一点也没关系，回信会在寄出 5 小时后送达。',
      body: `<div class="form-stack letter-compose">
        <label class="field"><span>收信人</span><select id="letterRecipient">${options}</select></label>
        <label class="field"><span>主题</span><input id="letterSubject" maxlength="60" placeholder="给这封信一个名字"></label>
        <label class="field"><span>正文</span><textarea id="letterBody" rows="10" maxlength="4000" placeholder="写下想对 TA 说的话……"></textarea></label>
        <div class="letter-prompts"><span>不知道写什么？</span><button data-letter-prompt="最近总想起你。">最近总想起你</button><button data-letter-prompt="今天发生了一件小事，想讲给你听。">今天的小事</button></div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="sendLetter">${TP.icon('send-plane', 16)} 寄出这封信</button>`
    });
    const subjectInput = handle.card.querySelector('#letterSubject');
    const bodyInput = handle.card.querySelector('#letterBody');
    handle.card.querySelectorAll('[data-letter-prompt]').forEach(btn => {
      btn.addEventListener('click', () => {
        bodyInput.value += (bodyInput.value ? '\n\n' : '') + btn.dataset.letterPrompt;
        bodyInput.focus();
      });
    });
    handle.card.querySelector('#sendLetter').addEventListener('click', async () => {
      const contactId = handle.card.querySelector('#letterRecipient').value;
      const subject = subjectInput.value.trim() || '没有主题的信';
      const body = bodyInput.value.trim();
      if (!body) { TP.ui.toast('信里还没有写字', { type: 'error' }); return; }
      const contact = contacts.find(c => c.id === contactId);
      const letter = {
        id: uid('letter'),
        contactId,
        direction: 'out',
        subject,
        body,
        createdAt: Date.now(),
        replyAt: Date.now() + FIVE_HOURS,
        replied: false,
        read: true,
        favorite: false
      };
      await TP.db.put('letters', letter);
      scheduleReplyCheck(letter.replyAt);
      handle.close();
      TP.ui.toast('信已寄出，回信将在 5 小时后送达', { type: 'success', duration: 2800 });
      if (onSent) onSent();
    });
  }

  async function localLetterReply(contact, subject, body) {
    const cards = await pickLetterCards(contact.id, 3);
    return {
      subject: `回信：${subject}`,
      subtitle: '见字如晤，',
      body: cards.length ? letterBodyFromCards(contact, cards) : TP.cardlib.CARD_MISSING_HINT
    };
  }

  TP.mail = {
    FIVE_HOURS,
    processDueReplies,
    maybeProactiveLetters,
    startLetterHeartbeat,
    scheduleReplyCheck
  };
})();
