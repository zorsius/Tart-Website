(function () {
  const TP = window.TP;

  const KINDS = [
    { key: 'text', label: '文字', icon: 'align-left', desc: '词句、台词与想记住的话' },
    { key: 'sticker', label: '表情包', icon: 'sticker', desc: '从本地图片导入的表情包' },
    { key: 'avatar', label: '头像', icon: 'user', desc: '从相册或本地图片添加的头像素材' },
    { key: 'pat', label: '拍一拍', icon: 'hand', desc: '一个轻轻的动作' },
    { key: 'emoji', label: 'emoji', icon: 'smile', desc: '单个或一小串 emoji' },
    { key: 'note', label: '备注', icon: 'edit', desc: '更长的记录和备注' }
  ];
  const KIND_MAP = Object.fromEntries(KINDS.map(k => [k.key, k]));

  const SYSTEM_EMOJI_GROUP_ID = 'grp_sys_emoji';
  const CARD_MISSING_HINT = '（字卡库里还没有可用的字卡。请先到字卡库添加文字、表情包、拍一拍、emoji 或备注字卡，我才能回复你。）';
  const REPLY_KINDS = ['text', 'sticker', 'pat', 'emoji', 'note'];
  const SYSTEM_EMOJI = [
    '😀', '😄', '😂', '🥰', '😊', '😌', '😉', '😭', '😡', '🤔',
    '😴', '🙌', '👏', '❤️', '✨', '🌙', '☕', '🌧️', '🫧', '🥹',
    '😳', '😤', '🤍', '🌿'
  ];
  let disabledGroupIds = new Set();

  function scopeOf(card) {
    if (card.scope === 'character') return 'character';
    if (card.scope === 'user') return 'user';
    return 'public';
  }
  function kindOf(card) { return KIND_MAP[card.kind] ? card.kind : 'text'; }
  function ownerOf(card) { return scopeOf(card) === 'character' ? (card.ownerId || '') : ''; }

  function normalizeCard(card) {
    const kind = kindOf(card);
    return {
      ...card,
      scope: scopeOf(card),
      kind,
      ownerId: ownerOf(card),
      groupId: card.groupId || null,
      front: card.front || (kind === 'sticker' || kind === 'avatar' ? (card.name || (kind === 'avatar' ? '头像' : '表情包')) : ''),
      back: card.back || '',
      tag: card.tag || '',
      known: !!card.known
    };
  }

  function normalizeGroup(group) {
    const scope = group.scope === 'character' ? 'character' : group.scope === 'user' ? 'user' : 'public';
    return {
      ...group,
      scope,
      ownerId: scope === 'character' ? (group.ownerId || '') : '',
      kind: KIND_MAP[group.kind] ? group.kind : 'text',
      name: group.name || '未命名分组'
    };
  }

  function kindLabel(kind) { return (KIND_MAP[kind] || KIND_MAP.text).label; }

  function inScope(item, scope, ownerId) {
    const itemScope = scopeOf(item);
    if (scope === 'public') return itemScope === 'public';
    if (scope === 'user') return itemScope === 'user';
    return itemScope === 'character' && item.ownerId === ownerId;
  }

  function cardsIn(cards, { scope = 'public', ownerId = '', kind = 'text', groupId = undefined } = {}) {
    return (cards || []).map(normalizeCard).filter(card => {
      if (card.kind !== kind) return false;
      if (!inScope(card, scope, ownerId)) return false;
      if (isCardDisabled(card)) return false;
      if (groupId !== undefined && (card.groupId || null) !== groupId) return false;
      return true;
    });
  }

  function groupsIn(groups, { scope = 'public', ownerId = '', kind = 'text' } = {}) {
    return (groups || []).map(normalizeGroup)
      .filter(group => group.kind === kind && inScope(group, scope, ownerId))
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  // 系统自带的 emoji 只是入门占位，不属于角色可以主动发送的素材。
  function isSystemCard(card) {
    const c = normalizeCard(card || {});
    return c.system === true
      || /^sys_emoji_/.test(String(c.id || ''))
      || c.groupId === SYSTEM_EMOJI_GROUP_ID
      || /^sys_emoji_group_/.test(String(c.groupId || ''));
  }

  function hasContent(card) {
    const c = normalizeCard(card || {});
    if (c.kind === 'sticker') return !!(c.dataUrl || c.front);
    return !!(c.front || c.back);
  }

  function setDisabledGroups(ids) {
    disabledGroupIds = new Set((ids || []).filter(Boolean));
  }

  async function refreshDisabledGroups() {
    try {
      const groups = await TP.db.all('cardGroups');
      setDisabledGroups(groups.filter(group => group.disabled === true).map(group => group.id));
    } catch (_) {
      setDisabledGroups([]);
    }
  }

  // 单张字卡被禁用，或所在分组被禁用时，角色不能使用这张字卡。
  function isCardDisabled(card) {
    const c = normalizeCard(card || {});
    return c.disabled === true || (!!c.groupId && disabledGroupIds.has(c.groupId));
  }

  function inLibrary(card, ownerId) {
    return card.scope === 'public' || (card.scope === 'character' && card.ownerId === ownerId);
  }

  // 角色可抽取的素材：公用库 + 该角色专属库，排除系统 emoji。
  function replyCards(cards, ownerId, kinds = REPLY_KINDS) {
    const set = new Set(Array.isArray(kinds) ? kinds : [kinds]);
    return (cards || []).map(normalizeCard).filter(card => {
      if (!set.has(card.kind) || !inLibrary(card, ownerId) || isSystemCard(card) || isCardDisabled(card) || !hasContent(card)) return false;
      // 公用库支持表情包；emoji 仍只使用角色专属库。
      if (card.scope === 'public' && card.kind === 'emoji') return false;
      return true;
    });
  }

  function libraryCards(cards, ownerId, kind) {
    return (cards || []).map(normalizeCard)
      .filter(card => {
        if (card.kind !== kind || !inLibrary(card, ownerId) || isSystemCard(card) || isCardDisabled(card) || !hasContent(card)) return false;
        if (card.scope === 'public' && kind === 'emoji') return false;
        return true;
      });
  }

  function pickFrom(cards, ownerId, kinds) {
    const available = replyCards(cards, ownerId, kinds);
    return available.length ? available[Math.floor(Math.random() * available.length)] : null;
  }

  function contentOf(card) {
    const c = normalizeCard(card || {});
    if (c.kind === 'sticker') return c.front || '表情包';
    if (c.kind === 'avatar') return c.front || '头像';
    if (c.kind === 'emoji') return c.front || '🫧';
    if (c.kind === 'pat') return c.front || '轻轻拍了拍你';
    if (c.kind === 'note') return c.front || c.back || '一条备注';
    return c.front || c.back || '';
  }

  function detailOf(card) {
    const c = normalizeCard(card || {});
    if (c.kind === 'note') return c.back || '';
    return c.back || '';
  }

  function replyTextOf(card) {
    const c = normalizeCard(card || {});
    if (c.kind === 'note') return [c.front, c.back].filter(Boolean).join('：') || '一条备注';
    return contentOf(c);
  }

  // 把字卡转换成聊天消息负载；聊天、群聊、主动消息共用，保证发送内容只来自字卡。
  function messagePayload(card) {
    const c = normalizeCard(card || {});
    const meta = { cardId: c.id, cardKind: c.kind };
    if (c.kind === 'sticker') {
      return { type: 'sticker', text: '', stickerUrl: c.dataUrl || null, stickerEmoji: c.dataUrl ? null : (c.front || '🫧'), meta };
    }
    if (c.kind === 'emoji') return { type: 'emoji', text: c.front || '🫧', meta };
    if (c.kind === 'pat') return { type: 'pat', text: c.front || '轻轻拍了拍你', meta };
    return { type: 'text', text: replyTextOf(c), meta };
  }

  function isDuplicate(cards, candidate, { scope = 'public', ownerId = '', kind = 'text', ignoreId = null } = {}) {
    const next = normalizeCard({ ...candidate, scope, ownerId, kind });
    const norm = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
    return (cards || []).map(normalizeCard).some(card => {
      if (card.id === ignoreId) return false;
      if (card.kind !== next.kind) return false;
      if (next.scope === 'public' ? card.scope !== 'public' : next.scope === 'user' ? card.scope !== 'user' : !(card.scope === 'character' && card.ownerId === next.ownerId)) return false;
      if (next.kind === 'sticker' || next.kind === 'avatar') return !!card.dataUrl && card.dataUrl === next.dataUrl;
      return norm(card.front) === norm(next.front) && norm(card.back) === norm(next.back);
    });
  }

  async function ensureSystemEmoji() {
    try {
      // Avoid scanning the whole card table (including large images) on every
      // app launch. One cheap lookup is enough; if the public system emoji is
      // missing (e.g. after clearing/importing cards), recreate it.
      const flagged = await TP.db.getMeta('systemEmojiV6', false);
      const sample = await TP.db.get('cards', 'sys_emoji_0');
      if (flagged && sample && scopeOf(sample) === 'public') return;
      const cards = await TP.db.all('cards');
      const existing = new Set(cards.map(c => c.id));
      const rows = SYSTEM_EMOJI
        .map((emoji, i) => ({ id: `sys_emoji_${i}`, emoji, i }))
        .filter(row => !existing.has(row.id))
        .map(row => ({
          id: row.id,
          scope: 'public',
          ownerId: '',
          kind: 'emoji',
          groupId: null,
          front: row.emoji,
          back: '',
          tag: '系统 emoji',
          system: true,
          known: true,
          createdAt: Date.now() + row.i
        }));
      if (rows.length) await TP.db.bulkPut('cards', rows);
      // System emoji belongs in the public library. Character-specific
      // sys_emoji_<ownerId>_<i> cards remain in that character's library.
      for (const card of cards) {
        if (card.system === true && card.kind === 'emoji' && /^sys_emoji_\d+$/.test(String(card.id || ''))) {
          if (card.scope !== 'public' || card.ownerId) {
            card.scope = 'public';
            card.ownerId = '';
            await TP.db.put('cards', card);
          }
        }
      }
      await TP.db.setMeta('systemEmojiV6', true);
    } catch (err) {
      console.warn('System emoji seed skipped', err);
    }
  }

  async function ensureCharacterEmoji(ownerId) {
    if (!ownerId) return;
    try {
      const rows = [];
      for (let i = 0; i < SYSTEM_EMOJI.length; i++) {
        const id = `sys_emoji_${ownerId}_${i}`;
        if (await TP.db.get('cards', id)) continue;
        rows.push({
          id,
          emoji: SYSTEM_EMOJI[i],
          i,
          scope: 'character',
          ownerId,
          kind: 'emoji',
          groupId: null,
          front: SYSTEM_EMOJI[i],
          back: '',
          tag: '系统 emoji',
          system: true,
          known: true,
          createdAt: Date.now() + i
        });
      }
      if (rows.length) await TP.db.bulkPut('cards', rows);
    } catch (err) {
      console.warn('Character emoji seed skipped', err);
    }
  }

  // 分组只能由用户手动创建，或由导入的 JSON 文件提供；清理旧版本自动生成的系统 emoji 分组。
  async function removeAutoGroups() {
    try {
      if (document.documentElement.classList.contains('low-power')) return;
      if (await TP.db.getMeta('autoGroupsCleanedV1', false)) return;
      const groups = await TP.db.all('cardGroups');
      const autoGroups = groups.filter(group => group.system === true
        || group.id === SYSTEM_EMOJI_GROUP_ID
        || /^sys_emoji_group_/.test(String(group.id || '')));
      const autoIds = new Set(autoGroups.map(group => group.id));
      const cards = await TP.db.all('cards');
      for (const card of cards) {
        if (card.groupId && (autoIds.has(card.groupId) || (card.system && /^sys_emoji/.test(String(card.groupId))))) {
          card.groupId = null;
          await TP.db.put('cards', card);
        }
      }
      for (const group of autoGroups) await TP.db.remove('cardGroups', group.id);
      if (!autoGroups.length) await TP.db.setMeta('autoGroupsCleanedV1', true);
      else await TP.db.setMeta('autoGroupsCleanedV1', true);
    } catch (err) {
      console.warn('Auto group cleanup skipped', err);
    }
  }

  // 清理旧版本或旧导入文件遗留的 customReplies / customPeplyGroups 模块分组与字卡。
  async function cleanupLegacyReplyOptions() {
    const legacy = /modules\s*[\\/]\s*customReplies|customPeplyGroups?|customReplyGroups?/i;
    const matches = (value) => legacy.test(String(value || ''));
    try {
      if (document.documentElement.classList.contains('low-power')) return;
      if (await TP.db.getMeta('legacyRepliesCleanedV1', false)) return;
      const [groups, cards] = await Promise.all([TP.db.all('cardGroups'), TP.db.all('cards')]);
      const legacyGroups = groups.filter(group => matches(group.name) || matches(group.id));
      const legacyGroupIds = new Set(legacyGroups.map(group => group.id));
      let removedCards = 0;
      for (const card of cards) {
        if (matches(card.front) || matches(card.back) || matches(card.tag) || matches(card.id)) {
          await TP.db.remove('cards', card.id);
          removedCards++;
          continue;
        }
        if (card.groupId && legacyGroupIds.has(card.groupId)) {
          card.groupId = null;
          await TP.db.put('cards', card);
        }
      }
      for (const group of legacyGroups) await TP.db.remove('cardGroups', group.id);
      await TP.db.setMeta('legacyRepliesCleanedV1', true);
      return { groups: legacyGroups.length, cards: removedCards };
    } catch (err) {
      console.warn('Legacy reply option cleanup skipped', err);
      return { groups: 0, cards: 0 };
    }
  }

  async function ensureAllCharacterEmoji() {
    try {
      if (document.documentElement.classList.contains('low-power')) return;
      const done = await TP.db.getMeta('characterEmojiV2', false);
      if (done) {
        await removeAutoGroups();
        return;
      }
      const contacts = await TP.db.all('contacts');
      for (const contact of contacts) await ensureCharacterEmoji(contact.id);
      await removeAutoGroups();
      await TP.db.setMeta('characterEmojiV2', true);
    } catch (err) {
      console.warn('Character emoji migration skipped', err);
    }
  }

  TP.cardlib = {
    KINDS,
    KIND_MAP,
    SYSTEM_EMOJI,
    SYSTEM_EMOJI_GROUP_ID,
    CARD_MISSING_HINT,
    REPLY_KINDS,
    normalizeCard,
    normalizeGroup,
    isSystemCard,
    isCardDisabled,
    setDisabledGroups,
    refreshDisabledGroups,
    cardsIn,
    groupsIn,
    libraryCards,
    replyCards,
    pickFrom,
    contentOf,
    detailOf,
    replyTextOf,
    messagePayload,
    isDuplicate,
    kindLabel,
    ensureSystemEmoji,
    ensureCharacterEmoji,
    ensureAllCharacterEmoji,
    cleanupLegacyReplyOptions
  };
})();
