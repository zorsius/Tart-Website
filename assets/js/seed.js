(function () {
  const TP = window.TP;
  const DEMO_CONTACT_IDS = ['c_shenyan', 'c_jiangyu', 'c_sunian', 'c_chenche', 'c_xuzhiwei'];

  const defaultBehavior = (overrides = {}) => ({
    textChance: 92,
    repliesMin: 1,
    repliesMax: 2,
    delayMin: 3,
    delayMax: 9,
    quoteChance: 35,
    stickerCount: 2,
    stickerChance: 25,
    stickerMin: 1,
    stickerMax: 3,
    patChance: 15,
    emojiWithTextChance: 15,
    emojiAloneChance: 12,
    momentsChance: 20,
    recallChance: 7,
    rejectGroupChance: 5,
    letterChance: 15,
    giftChance: 20,
    transferChance: 20,
    callVoiceChance: 15,
    callVideoChance: 15,
    rejectVoiceChance: 8,
    rejectVideoChance: 8,
    avatarRequestChance: 5,
    userAvatarRequestChance: 5,
    remarkAgreeChance: 30,
    chatPickup: false,
    chatPickupChance: 8,
    readNoReply: false,
    readNoReplyChance: 2,
    proactive: false,
    proactiveChance: 18,
    proactiveIntervalMin: 30,
    proactiveIntervalMax: 60,
    phoneCheck: false,
    phoneCheckAuto: 10,
    phoneCheckActions: { lockChat: true, sendAsUser: true },
    ...overrides
  });

  function contactDefaults(overrides = {}) {
    return {
      id: TP.util.uid('c'),
      name: '',
      handle: '',
      avatar: null,
      relation: '朋友',
      relationTone: 'green',
      tags: [],
      persona: '',
      signature: '',
      nicknameForUser: '',
      greeting: '',
      gender: '',
      age: '',
      personality: '',
      appearance: '',
      background: '',
      forumChance: 20,
      forumFollowChance: 15,
      forumLikeChance: 20,
      forumCommentChance: 15,
      forumBookmarkChance: 15,
      forumRepostChance: 10,
      pinned: false,
      chatBg: null,
      behavior: defaultBehavior(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...overrides
    };
  }

  async function removeRows(store, predicate) {
    try {
      const rows = await TP.db.all(store);
      const matched = rows.filter(predicate);
      for (const row of matched) await TP.db.remove(store, row.id);
      return matched.length;
    } catch (_) {
      return 0;
    }
  }

  async function cleanDemoData() {
    // 删除上一版内置演示内容，保留用户自己创建的数据。
    for (const id of DEMO_CONTACT_IDS) {
      try { await TP.db.remove('contacts', id); } catch (_) {}
    }
    await removeRows('messages', row => DEMO_CONTACT_IDS.includes(row.contactId));
    await removeRows('photos', row => String(row.id).startsWith('photo_seed_'));
    await removeRows('moments', row => String(row.id).startsWith('moment_seed_'));
    await removeRows('letters', row => String(row.id).startsWith('letter_seed_'));
    await removeRows('cards', row => String(row.id).startsWith('card_seed_'));
    await removeRows('worldbook', row => String(row.id).startsWith('wbk_seed_'));
    await removeRows('weibo', row => String(row.id).startsWith('wb_seed_'));
    await removeRows('locks', row => DEMO_CONTACT_IDS.includes(row.requesterId) || DEMO_CONTACT_IDS.includes(row.targetContactId));
    try { await TP.db.remove('meta', 'momentsCover'); } catch (_) {}
    try {
      const settings = await TP.db.getMeta('settings', null);
      if (settings && settings.user && settings.user.name === '林晚') {
        settings.user = { name: '', bio: '', avatar: null };
        await TP.db.setMeta('settings', settings);
      }
    } catch (_) {}
  }

  async function ensureSeed() {
    const migrated = await TP.db.getMeta('seeded_v2', false);
    if (migrated) return false;
    await cleanDemoData();
    await TP.db.setMeta('seeded_v2', true);
    await TP.db.setMeta('seed_version', 2);
    return true;
  }

  TP.seed = { ensureSeed, cleanDemoData, defaultBehavior, contactDefaults };
})();
