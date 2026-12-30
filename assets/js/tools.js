(function () {
  const TP = window.TP;
  const { esc, escAttr, uid, clamp } = TP.util;

  /* ================= Divination data ================= */
  const TAROT = [
    ['愚者', 'The Fool', '0', '启程 · 纯真 · 未知', '带着一颗轻装的心出发。未知并不可怕，它只是邀请你迈出第一步。', '冲动还没有准备好落地。慢一点，先看清脚下再走。', '☁'],
    ['魔术师', 'The Magician', 'I', '创造 · 意志 · 行动', '你手里已经握着需要的全部。把想法变成现实，现在就是时候。', '力量分散在各个方向。先收回注意力，再谈创造。', '✶'],
    ['女祭司', 'The High Priestess', 'II', '直觉 · 静默 · 秘密', '答案在沉默里。相信那份尚未被语言说清的直觉。', '你太想从外界得到确认，反而听不见自己的声音。', '☾'],
    ['皇后', 'The Empress', 'III', '丰盛 · 滋养 · 温柔', '允许自己被爱，也允许自己慢下来。丰盛正在生长。', '过度照顾别人之前，先看看自己是否已经空了。', '❀'],
    ['皇帝', 'The Emperor', 'IV', '秩序 · 边界 · 承担', '建立清晰的边界，事情会开始有形状。稳住，你可以掌舵。', '控制并不等于安全。试着放松一点，让事情自然发生。', '♜'],
    ['教皇', 'The Hierophant', 'V', '传统 · 指引 · 信念', '向值得信任的人请教，或回到那些真正让你安心的信念里。', '不必为了合群而接受不适合自己的答案。', '⛪'],
    ['恋人', 'The Lovers', 'VI', '选择 · 靠近 · 一致', '跟随让你感到完整的选择。关系中需要诚实与对等。', '犹豫来自内心还没有统一。先问问自己真正想要什么。', '♡'],
    ['战车', 'The Chariot', 'VII', '前进 · 掌控 · 决心', '把两股相反的力量套在一起，你就能向前。专注目标。', '方向比速度重要。停下看看，你是否在往想去的地方。', '⚑'],
    ['力量', 'Strength', 'VIII', '勇气 · 温柔 · 驯服', '真正的力量不是压制，而是温柔地安抚内心的野兽。', '你正在用蛮力对抗自己。试着理解它，而不是打败它。', '∞'],
    ['隐士', 'The Hermit', 'IX', '独处 · 寻找 · 灯', '退后一步，回到自己的灯下。答案需要一段安静的路。', '独处变成了躲避。世界还在，你不需要永远一个人。', '✦'],
    ['命运之轮', 'Wheel of Fortune', 'X', '转折 · 周期 · 机会', '轮子正在转动。改变即将发生，顺着节奏走。', '抗拒变化只会让你更疲惫。承认事情已经不同了。', '◎'],
    ['正义', 'Justice', 'XI', '平衡 · 真相 · 选择', '把感受与事实放在同一张秤上。诚实会带来清晰。', '有些偏见藏在你的叙述里。换一个角度重新看。', '⚖'],
    ['倒吊人', 'The Hanged Man', 'XII', '暂停 · 换视角 · 放下', '暂停不是停滞。换个角度看，困局会松动。', '牺牲已经失去了意义。你不必继续等待一个不会来的答案。', '⌛'],
    ['死神', 'Death', 'XIII', '结束 · 蜕变 · 重生', '一个阶段真正结束了，新的空间才会出现。允许告别。', '你抓着旧东西不肯放手，让告别变得更疼。', '☠'],
    ['节制', 'Temperance', 'XIV', '调和 · 耐心 · 流动', '慢慢来，把两种不同的东西调和成自己的节奏。', '生活里某一处失去了平衡。先减少一点，再继续。', '⚱'],
    ['恶魔', 'The Devil', 'XV', '欲望 · 束缚 · 阴影', '看见那个让你反复回到原地的钩子。承认它，才有自由。', '锁链也许并没有你想的那么牢。试着挣开一次。', '⛓'],
    ['高塔', 'The Tower', 'XVI', '崩塌 · 真相 · 重建', '被击碎的东西可能本来就不稳。废墟上会有新的结构。', '变化已经在内部酝酿。主动拆掉，比被动崩塌更好。', '⚡'],
    ['星星', 'The Star', 'XVII', '希望 · 疗愈 · 指引', '在黑暗之后，光还在。许一个愿望，也给自己一点时间。', '希望被暂时的失望遮住了。别急着说永远不会好。', '★'],
    ['月亮', 'The Moon', 'XVIII', '潜意识 · 迷雾 · 梦境', '有些事还看不清楚。相信直觉，但不要急着下结论。', '迷雾来自内部。你害怕的可能并不是事实。', '☽'],
    ['太阳', 'The Sun', 'XIX', '喜悦 · 成功 · 明亮', '坦然站在光里。快乐不需要被证明，它本来就属于你。', '乌云遮住了快乐，但太阳还在。允许自己重新笑出来。', '☀'],
    ['审判', 'Judgement', 'XX', '觉醒 · 召唤 · 重来', '听见那个更深的召唤。你有机会重新选择一次。', '你在用旧标准审判自己。过去已经做完了它能做的。', '♬'],
    ['世界', 'The World', 'XXI', '完成 · 整合 · 回家', '一段旅程抵达了完整。庆祝它，然后准备下一次出发。', '差最后一步就能合上圆。别在门口转身离开。', '♁']
  ].map(([name, en, num, keywords, upright, reversed, glyph], i) => ({ id: `tarot_${i}`, name, en, num, keywords, upright, reversed, glyph, deck: 'tarot' }));

  const LENORMAND = [
    ['骑士', 'Rider', '消息 · 到来 · 行动', '一个消息正在靠近，或者你该主动出发了。'],
    ['四叶草', 'Clover', '幸运 · 小确幸 · 转机', '好运藏在很小的事情里，别忽略眼前的一点甜。'],
    ['船', 'Ship', '远方 · 离开 · 探索', '向外走会带来新的答案。也许是旅行，也许是新的方向。'],
    ['房子', 'House', '家 · 安全 · 根基', '回到让你感到安全的地方，或者建立属于自己的边界。'],
    ['树', 'Tree', '成长 · 健康 · 时间', '有些事需要时间慢慢长成，不必催促。'],
    ['云', 'Clouds', '迷惑 · 不确定 · 过渡', '看不清只是暂时的。先照顾情绪，再判断。'],
    ['蛇', 'Snake', '复杂 · 诱惑 · 绕路', '事情没有表面那么简单。留意绕开正面冲突的代价。'],
    ['棺材', 'Coffin', '结束 · 停止 · 疗愈', '一个阶段结束了。停下来，是为了让伤口真正闭合。'],
    ['花束', 'Bouquet', '礼物 · 欣赏 · 美好', '你值得被好好对待，也值得为自己准备一份礼物。'],
    ['镰刀', 'Scythe', '决断 · 切断 · 迅速', '有些事情需要一刀切断。快速决定，反而减少伤害。'],
    ['鞭子', 'Whip', '争执 · 反复 · 激情', '重复的冲突在提醒你，有些规则需要重新谈。'],
    ['鸟', 'Birds', '交谈 · 消息 · 紧张', '一次对话正在发生。说出你真心的那一句。'],
    ['孩子', 'Child', '开始 · 新意 · 单纯', '用第一次看见世界的方式，重新看这件事。'],
    ['狐狸', 'Fox', '谨慎 · 策略 · 保留', '保持聪明与警觉，但不要把所有靠近都当作威胁。'],
    ['熊', 'Bear', '力量 · 保护 · 边界', '你有能力保护自己。也留意力量是否用在了错误的地方。'],
    ['星星', 'Stars', '希望 · 梦想 · 清晰', '抬头看看更大的图景。愿望正在被重新点亮。'],
    ['鹳', 'Stork', '改变 · 迁移 · 更新', '变化正在发生，尤其是生活里需要移动的部分。'],
    ['狗', 'Dog', '忠诚 · 友谊 · 支持', '有人一直在你身边。也别忘了成为自己的朋友。'],
    ['塔', 'Tower', '边界 · 高处 · 孤独', '站高一点能看清，但别让自己被困在塔里。'],
    ['花园', 'Garden', '人群 · 社交 · 开放', '打开一点，让自己被看见。答案可能在人群里。'],
    ['山', 'Mountain', '阻碍 · 等待 · 重量', '眼前确实有一座山。先停下来评估，而不是硬闯。'],
    ['十字路口', 'Crossroads', '选择 · 犹豫 · 分岔', '你不能永远站在路口。选一个方向，路才会出现。'],
    ['老鼠', 'Mice', '消耗 · 焦虑 · 流失', '有什么在慢慢消耗你。先找出那个小小的缺口。'],
    ['心', 'Heart', '爱 · 喜欢 · 柔软', '心里有真实的情感。请诚实地对待它。'],
    ['戒指', 'Ring', '承诺 · 循环 · 联结', '一个关系或约定正在被确认。留意它是否仍然合适。'],
    ['书', 'Book', '秘密 · 知识 · 未知', '有些信息还没有被揭开。允许自己慢慢了解。'],
    ['信', 'Letter', '通讯 · 文书 · 消息', '一条重要的消息或文字正在路上。也适合主动写下心里话。'],
    ['男人', 'Man', '某个人 · 行动者', '关注一位重要的男性，或你内在主动、行动的一面。'],
    ['女人', 'Woman', '某个人 · 感受者', '关注一位重要的女性，或你内在柔软、直觉的一面。'],
    ['百合', 'Lily', '和解 · 成熟 · 平静', '让时间带来和解。成熟不是冷淡，而是不再伤害自己。'],
    ['太阳', 'Sun', '成功 · 明朗 · 温暖', '事情正在向光的一面发展。允许自己被照亮。'],
    ['月亮', 'Moon', '直觉 · 情绪 · 浪漫', '跟着感受走，但要分清直觉与想象中的恐惧。'],
    ['钥匙', 'Key', '答案 · 开启 · 确认', '一把钥匙出现了。你其实已经知道哪扇门属于你。'],
    ['鱼', 'Fish', '流动 · 丰盛 · 价值', '资源正在流动。关注真正让你觉得有价值的东西。'],
    ['锚', 'Anchor', '稳定 · 坚持 · 停靠', '找到一个可以停靠的地方，也留意别让自己被困住。'],
    ['十字架', 'Cross', '考验 · 信念 · 承担', '这是一段有重量的路。它考验的不是耐力，而是信念。']
  ].map(([name, en, keywords, meaning], i) => ({ id: `lenormand_${i}`, name, en, keywords, meaning, glyph: ['♞', '☘', '⛵', '⌂', '♣', '☁', '∿', '⌛', '✿', '⚔', '⌇', '◌', '☺', '◇', '♛', '★', '⌁', '♘', '♜', '❀', '▲', '╳', '∷', '♥', '◯', '▤', '✉', '♂', '♀', '⚜', '☀', '☾', '⚿', '◈', '⚓', '†'][i], deck: 'lenormand' }));
  const decks = { tarot: TAROT, lenormand: LENORMAND };

  function readInterpretation(deck, spread, cards, question) {
    if (deck === 'lenormand') {
      if (spread === 1) {
        return `<p>${esc(cards[0].meaning)}</p>`;
      }
      return `<p>三张牌连成一句话：<strong>${esc(cards.map(c => c.keywords.split(' · ')[0]).join(' → '))}</strong>。</p>
        <p>${esc(cards[0].meaning)} 而 ${esc(cards[1].name)} 提醒你，${esc(cards[1].meaning)} 最后，${esc(cards[2].name)} 给出方向：${esc(cards[2].meaning)}</p>`;
    }
    if (spread === 1) {
      const c = cards[0];
      return `<p>${esc(c.reversed ? c.reversed : c.upright)}</p>`;
    }
    const positions = ['过去的回声', '此刻的位置', '正在靠近的未来'];
    return cards.map((c, i) => `<p><strong>${positions[i]} · ${esc(c.name)}${c.reversed ? ' (逆位)' : ''}</strong><br>${esc(c.reversed ? c.reversed : c.upright)}</p>`).join('');
  }

  function drawCards(deckKey, spread) {
    const source = [...decks[deckKey]];
    for (let i = source.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [source[i], source[j]] = [source[j], source[i]];
    }
    return source.slice(0, spread).map(card => ({
      ...card,
      reversed: deckKey === 'tarot' && Math.random() < 0.3
    }));
  }

  function cardBackHTML(index, position) {
    return `<div class="divination-card-wrap" data-card-slot="${index}">
      <span class="card-position">${position}</span>
      <div class="divination-card">
        <div class="divination-card-inner">
          <div class="divination-card-back"><span>✦</span><i>TART</i></div>
          <div class="divination-card-face"></div>
        </div>
      </div>
    </div>`;
  }

  function cardFaceHTML(card, index, position) {
    return `<div class="divination-card-wrap revealed" data-card-slot="${index}">
      <span class="card-position">${position}</span>
      <div class="divination-card ${card.reversed ? 'is-reversed' : ''}">
        <div class="divination-card-inner">
          <div class="divination-card-back"><span>✦</span><i>TART</i></div>
          <div class="divination-card-face">
            <span class="tarot-number">${esc(card.num || '')}${card.reversed ? ' · 逆位' : ''}</span>
            <span class="tarot-glyph">${esc(card.glyph)}</span>
            <strong>${esc(card.name)}</strong>
            <em>${esc(card.en)}</em>
            <span class="tarot-keywords">${esc(card.keywords)}</span>
          </div>
        </div>
      </div>
    </div>`;
  }

  TP.screens.divination = {
    status: 'light',
    async render() {
      const history = (await TP.db.all('divinations')).sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
      const html = `<div class="app-view divination-view">
        <div class="divination-stars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        ${TP.ui.navbar('心灵求索', { back: true, className: 'divination-nav' })}
        <div class="screen-scroll divination-scroll">
          <header class="divination-hero">
            <span class="divination-overline">${TP.icon('sparkles', 15)} LISTEN TO THE UNSEEN</span>
            <h1>给心里的问题<br>一点回声</h1>
            <p>牌不会替你做决定，它只是把那些还没被说出口的感受，摊开在月光下。</p>
          </header>

          <section class="divination-controls">
            <div class="oracle-tabs">
              <button class="active" data-deck="tarot"><span>${TP.icon('star', 16)}</span><strong>塔罗牌</strong><small>Tarot · 22 张大牌</small></button>
              <button data-deck="lenormand"><span>${TP.icon('moon-stars', 16)}</span><strong>雷诺曼</strong><small>Lenormand · 36 张</small></button>
            </div>
            <label class="oracle-question">
              <span>你想问什么？<small>可以留空</small></span>
              <textarea id="oracleQuestion" rows="2" maxlength="160" placeholder="把问题写在这里，只有你和牌知道……"></textarea>
            </label>
            <div class="spread-selector">
              <button class="active" data-spread="1"><span>单张</span><small>此刻的答案</small></button>
              <button data-spread="3"><span>三张</span><small>过去 · 现在 · 未来</small></button>
            </div>
          </section>

          <section class="oracle-table">
            <div class="oracle-table-head"><span class="eyebrow">THE TABLE</span><span class="oracle-deck-name" id="oracleDeckName">Tarot · Major Arcana</span></div>
            <div class="oracle-cards" id="oracleCards">
              ${cardBackHTML(0, '此刻')}
            </div>
            <button class="oracle-draw-btn" id="oracleDraw"><span class="draw-star">${TP.icon('sparkles', 18)}</span><span>洗牌并抽取</span></button>
          </section>

          <section class="oracle-reading" id="oracleReading" hidden></section>

          <section class="divination-history-section">
            <div class="section-head"><h2>占卜记录</h2><span id="historyCount">${history.length} 次</span></div>
            <div id="divinationHistory">
              ${history.length ? history.map(record => `<button class="oracle-history-row" data-history-id="${escAttr(record.id)}">
                <span class="history-glyph">${record.deck === 'tarot' ? '☾' : '✦'}</span>
                <span class="history-copy"><strong>${esc(record.question || '没有写下的问题')}</strong><small>${esc(record.deck === 'tarot' ? '塔罗牌' : '雷诺曼')} · ${record.cards.length} 张 · ${esc(TP.util.relativeTime(record.createdAt))}</small></span>
                ${TP.icon('chevron-right', 16)}
              </button>`).join('') : `<p class="oracle-history-empty">还没有记录。第一次抽牌，会从这里开始。</p>`}
            </div>
          </section>
          <p class="oracle-disclaimer">${TP.icon('moon', 14)} 占卜仅供自我觉察与娱乐，不替代现实中的决定。</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      let deck = 'tarot';
      let spread = 1;
      let drawing = false;
      let currentCards = [];
      const positions = { 1: ['此刻'], 3: ['过去', '现在', '未来'] };
      const cardsArea = root.querySelector('#oracleCards');
      const drawBtn = root.querySelector('#oracleDraw');
      const readingArea = root.querySelector('#oracleReading');
      root.querySelectorAll('[data-deck]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (drawing) return;
          deck = btn.dataset.deck;
          root.querySelectorAll('[data-deck]').forEach(b => b.classList.toggle('active', b === btn));
          root.querySelector('#oracleDeckName').textContent = deck === 'tarot' ? 'Tarot · Major Arcana' : 'Lenormand · 36 Cards';
          renderBacks();
          readingArea.hidden = true;
        });
      });
      root.querySelectorAll('[data-spread]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (drawing) return;
          spread = Number(btn.dataset.spread);
          root.querySelectorAll('[data-spread]').forEach(b => b.classList.toggle('active', b === btn));
          renderBacks();
          readingArea.hidden = true;
        });
      });
      function renderBacks() {
        const positionsList = positions[spread];
        cardsArea.className = `oracle-cards spread-${spread}`;
        cardsArea.innerHTML = positionsList.map((p, i) => cardBackHTML(i, p)).join('');
      }
      drawBtn.addEventListener('click', async () => {
        if (drawing) return;
        drawing = true;
        const question = root.querySelector('#oracleQuestion').value.trim();
        const positionsList = positions[spread];
        drawBtn.classList.add('drawing');
        drawBtn.innerHTML = `<span class="draw-star spinning">${TP.icon('sparkles', 18)}</span><span>正在洗牌…</span>`;
        cardsArea.classList.add('shuffling');
        await TP.util.sleep(700);
        currentCards = drawCards(deck, spread);
        cardsArea.className = `oracle-cards spread-${spread}`;
        cardsArea.innerHTML = currentCards.map((card, i) => cardFaceHTML(card, i, positionsList[i])).join('');
        await TP.util.sleep(250);
        drawBtn.classList.remove('drawing');
        drawBtn.innerHTML = `<span class="draw-star">${TP.icon('refresh', 18)}</span><span>再抽一次</span>`;
        drawing = false;
        readingArea.hidden = false;
        readingArea.innerHTML = `<div class="reading-head"><span class="eyebrow">THE MESSAGE</span><h2>${question ? `关于「${esc(question)}」` : '牌面的回声'}</h2></div>
          <div class="reading-body">${readInterpretation(deck, spread, currentCards, question)}</div>
          <span class="reading-foot">${deck === 'tarot' ? '塔罗大牌 · 22' : '雷诺曼 · 36'} · ${new Date().toLocaleDateString('zh-CN')}</span>`;
        const record = {
          id: uid('divination'),
          deck,
          spread,
          question,
          cards: currentCards.map(c => ({ id: c.id, name: c.name, en: c.en, keywords: c.keywords, glyph: c.glyph, num: c.num, meaning: c.reversed ? c.reversed : (c.upright || c.meaning), reversed: c.reversed })),
          createdAt: Date.now()
        };
        await TP.db.put('divinations', record);
        prependHistory(root, record);
      });
      root.querySelectorAll('[data-history-id]').forEach(btn => btn.addEventListener('click', async () => {
        const record = await TP.db.get('divinations', btn.dataset.historyId);
        if (record) openHistoryRecord(record);
      }));
    }
  };

  function prependHistory(root, record) {
    const holder = root.querySelector('#divinationHistory');
    if (!holder) return;
    const empty = holder.querySelector('.oracle-history-empty');
    if (empty) empty.remove();
    holder.insertAdjacentHTML('afterbegin', `<button class="oracle-history-row" data-history-id="${escAttr(record.id)}">
      <span class="history-glyph">${record.deck === 'tarot' ? '☾' : '✦'}</span>
      <span class="history-copy"><strong>${esc(record.question || '没有写下的问题')}</strong><small>${esc(record.deck === 'tarot' ? '塔罗牌' : '雷诺曼')} · ${record.cards.length} 张 · 刚刚</small></span>
      ${TP.icon('chevron-right', 16)}
    </button>`);
    const btn = holder.querySelector(`[data-history-id="${record.id}"]`);
    btn && btn.addEventListener('click', () => openHistoryRecord(record));
    const count = root.querySelector('#historyCount');
    if (count) {
      const n = holder.querySelectorAll('[data-history-id]').length;
      count.textContent = `${n} 次`;
    }
  }

  function openHistoryRecord(record) {
    const cards = record.cards.map(c => ({ ...c, upright: c.meaning, reversed: c.meaning })).map(c => ({ ...c, deck: record.deck }));
    TP.ui.sheet({
      title: '占卜记录',
      subtitle: record.question || '没有写下的问题',
      body: `<div class="history-reading">
        <div class="history-reading-cards">${cards.map(c => `<div class="history-card ${c.reversed ? 'reversed' : ''}"><span>${esc(c.glyph || '✦')}</span><strong>${esc(c.name)}</strong><small>${c.reversed ? '逆位' : '正位'}</small></div>`).join('')}</div>
        <div class="reading-body">${readInterpretation(record.deck, record.spread, cards, record.question)}</div>
        <p class="history-date">${new Date(record.createdAt).toLocaleString('zh-CN')}</p>
      </div>`,
      footer: `<button class="btn btn-primary btn-block" data-close-modal>收好这张牌</button>`
    });
  }

  /* ================= Flashcard library ================= */
  const CARD_KIND_META = () => TP.cardlib.KINDS;
  const cardKindMeta = (kind) => TP.cardlib.KIND_MAP[kind] || TP.cardlib.KIND_MAP.text;

  function cardScopeLabel(scope, ownerId, contacts) {
    if (scope === 'public') return '公用字卡';
    if (scope === 'user') return '用户专属字卡';
    const person = (contacts || []).find(c => c.id === ownerId);
    return person ? `${person.name} 的专属字卡` : '角色专属字卡';
  }

  function cardSearchText(card) {
    return [card.front, card.back, card.tag, card.name, card.emoji].filter(Boolean).join(' ').toLowerCase();
  }

  let cardImageObserver = null;

  function hydrateCardImages(container) {
    const images = Array.from(container.querySelectorAll('img[data-card-src]'));
    if (!images.length) return;
    if (!('IntersectionObserver' in window)) {
      images.forEach(img => { img.src = img.dataset.cardSrc; img.removeAttribute('data-card-src'); });
      return;
    }
    if (cardImageObserver) cardImageObserver.disconnect();
    const scrollRoot = container.closest('.screen-scroll');
    cardImageObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const img = entry.target;
        if (img.dataset.cardSrc) {
          img.src = img.dataset.cardSrc;
          img.removeAttribute('data-card-src');
        }
        cardImageObserver?.unobserve(img);
      });
    }, { root: scrollRoot || null, rootMargin: '240px 0px' });
    images.forEach(img => cardImageObserver.observe(img));
  }

  function cardPreviewHTML(card, small = false) {
    const kind = card.kind || 'text';
    if ((kind === 'sticker' || kind === 'avatar') && card.dataUrl) {
      return `<img class="flashcard-thumb ${small ? 'small' : ''} ${kind === 'avatar' ? 'avatar-thumb' : ''}" data-card-src="${escAttr(card.dataUrl)}" alt="${escAttr(card.front || (kind === 'avatar' ? '头像' : '表情包'))}" loading="lazy" decoding="async">`;
    }
    if (kind === 'emoji') return `<span class="card-emoji-preview">${esc(card.front || '🫧')}</span>`;
    if (kind === 'pat') return `<span class="card-pat-preview">${TP.icon('hand', 19)} ${esc(card.front || '轻轻拍了拍你')}</span>`;
    return `<span class="flashcard-front">${esc(card.front || '')}</span>`;
  }

  function groupSelectHTML(groups, selected) {
    return `<select id="cardGroupSelect">
      <option value="">未分组</option>
      ${groups.map(g => `<option value="${escAttr(g.id)}" ${g.id === selected ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
    </select>`;
  }

  TP.screens.cards = {
    async render(params = {}) {
      const [cards, contacts] = await Promise.all([TP.db.all('cards'), TP.db.all('contacts')]);
      const html = `<div class="app-view cards-view card-library-view">
        ${TP.ui.navbar('字卡库', {
          back: true,
          right: `<button class="nav-text-btn" id="bulkManageCards">管理</button>`
        })}
        <div class="screen-scroll cards-scroll">
          <section class="cards-hero card-library-hero">
            <div class="cards-hero-copy">
              <span class="eyebrow">WORDS TO KEEP</span>
              <h1><b id="cardsTotal">${cards.length}</b> 张字卡</h1>
              <p>公用字卡人人都能用；你的专属字卡只用于你发送的表情包 / emoji / 拍一拍，不会参与角色回复；角色专属字卡只属于那一个角色。添加时会自动跳过重复项，也可以随时搜索或点「查重」清理已有重复字卡。</p>
              <div class="cards-stats">
                <span><b id="cardsPublicCount">0</b> 公用</span>
                <span><b id="cardsUserCount">0</b> 我的</span>
                <span><b id="cardsRoleCount">0</b> 角色专属</span>
                <span><b id="cardsGroupCount">0</b> 分组</span>
              </div>
            </div>
          </section>

          <div class="card-library-tabs" id="cardLibraryTabs"></div>
          <div class="card-kind-tabs" id="cardKindTabs"></div>
          <div class="card-group-bar" id="cardGroupBar"></div>

          <div class="cards-toolbar card-library-toolbar">
            <div class="contacts-search">${TP.icon('search', 17)}<input id="cardSearch" placeholder="搜索当前字卡库" autocomplete="off"></div>
            <div class="cards-toolbar-actions">
              <button class="cards-import-btn" id="exportCards">${TP.icon('download', 16)} 导出字卡</button>
              <button class="cards-import-btn" id="dedupeCards">${TP.icon('search', 16)} 查重</button>
              <button class="cards-import-btn" id="bulkImportCards">${TP.icon('upload', 16)} 导入文字</button>
              <button class="cards-import-btn" id="importJsonCards">${TP.icon('upload', 16)} 导入 JSON</button>
            </div>
          </div>

          <div class="card-group-list" id="cardGroupList"></div>
          <div class="no-search-result" id="noCardResult" hidden>${TP.icon('search', 22)}<p>没有找到匹配的字卡</p></div>
          <div class="cards-bottom-bar" id="cardsBottomBar" hidden>
            <label class="select-all"><input type="checkbox" id="selectAllCards"> 全选</label>
            <span>已选 <b id="selectedCount">0</b> 张</span>
            <button class="btn btn-secondary btn-sm" id="copyCurrentGroup" hidden>${TP.icon('copy', 14)} 复制分组</button>
            <button class="btn btn-ghost btn-sm danger-text" id="deleteCurrentGroup" hidden>${TP.icon('trash', 14)} 删除分组</button>
            <button class="btn btn-danger btn-sm" id="deleteSelectedCards" disabled>删除</button>
            <button class="btn btn-ghost btn-sm" id="exitBulkManage">完成</button>
          </div>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },

    async mount(root, params = {}) {
      await TP.cardlib.ensureSystemEmoji();
      let cards = [];
      let groups = [];
      let contacts = [];
      const initialScope = ['public', 'user', 'character'].includes(params.scope) ? params.scope : 'public';
      const state = { scope: initialScope, ownerId: initialScope === 'character' ? (params.ownerId || '') : '', kind: params.kind || 'text', groupId: 'all', query: '', bulk: false, showAllGroups: false, limit: document.documentElement.classList.contains('low-power') ? 36 : (document.documentElement.classList.contains('ios-safe') ? 60 : 120) };
      const tabsEl = root.querySelector('#cardLibraryTabs');
      const kindsEl = root.querySelector('#cardKindTabs');
      const groupsEl = root.querySelector('#cardGroupBar');
      const listEl = root.querySelector('#cardGroupList');
      const search = root.querySelector('#cardSearch');
      const noResult = root.querySelector('#noCardResult');
      const bottomBar = root.querySelector('#cardsBottomBar');
      const importBtn = root.querySelector('#bulkImportCards');
      const jsonImportBtn = root.querySelector('#importJsonCards');
      const dedupeBtn = root.querySelector('#dedupeCards');
      const exportCardsBtn = root.querySelector('#exportCards');

      async function reload({ keepQuery = true } = {}) {
        [cards, groups, contacts] = await Promise.all([TP.db.all('cards'), TP.db.all('cardGroups'), TP.db.all('contacts')]);
        cards = cards.map(TP.cardlib.normalizeCard);
        groups = groups.map(TP.cardlib.normalizeGroup);
        TP.cardlib.setDisabledGroups(groups.filter(group => group.disabled === true).map(group => group.id));
        if (state.scope === 'character' && !contacts.some(c => c.id === state.ownerId)) {
          state.scope = 'public'; state.ownerId = '';
        }
        if (!keepQuery) { state.query = ''; search.value = ''; }
        renderAll();
      }

      function updateStats() {
        root.querySelector('#cardsTotal').textContent = cards.length;
        root.querySelector('#cardsPublicCount').textContent = cards.filter(c => c.scope === 'public').length;
        root.querySelector('#cardsUserCount').textContent = cards.filter(c => c.scope === 'user').length;
        root.querySelector('#cardsRoleCount').textContent = cards.filter(c => c.scope === 'character').length;
        root.querySelector('#cardsGroupCount').textContent = groups.length;
      }

      function scopeCards() {
        if (state.scope === 'public') return cards.filter(card => card.scope === 'public');
        if (state.scope === 'user') return cards.filter(card => card.scope === 'user');
        return cards.filter(card => card.scope === 'character' && card.ownerId === state.ownerId);
      }

      function currentKindCards() {
        return scopeCards().filter(card => card.kind === state.kind);
      }

      function currentGroups() {
        return TP.cardlib.groupsIn(groups, { scope: state.scope, ownerId: state.ownerId, kind: state.kind });
      }

      function renderLibraryTabs() {
        tabsEl.innerHTML = `<button class="card-lib-tab ${state.scope === 'public' ? 'active' : ''}" data-lib-scope="public">
          <span class="card-lib-icon">${TP.icon('users', 18)}</span><span><strong>公用字卡</strong><small>${cards.filter(c => c.scope === 'public').length} 张</small></span>
        </button><button class="card-lib-tab ${state.scope === 'user' ? 'active' : ''}" data-lib-scope="user">
          <span class="card-lib-icon">${TP.icon('user', 18)}</span><span><strong>我的字卡</strong><small>${cards.filter(c => c.scope === 'user').length} 张</small></span>
        </button>${contacts.map(contact => {
          const count = cards.filter(c => c.scope === 'character' && c.ownerId === contact.id).length;
          return `<button class="card-lib-tab ${state.scope === 'character' && state.ownerId === contact.id ? 'active' : ''}" data-lib-scope="character" data-owner="${escAttr(contact.id)}">
            ${TP.ui.avatar(contact, 24)}<span><strong>${esc(contact.name)}</strong><small>${count} 张专属</small></span>
          </button>`;
        }).join('')}`;
        tabsEl.querySelectorAll('[data-lib-scope]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.scope = btn.dataset.libScope;
            state.ownerId = btn.dataset.owner || '';
            state.groupId = 'all';
            state.limit = document.documentElement.classList.contains('low-power') ? 36 : (document.documentElement.classList.contains('ios-safe') ? 60 : 120);
            renderAll();
          });
        });
      }

      function renderKindTabs() {
        const scope = scopeCards();
        const allowedKinds = state.scope === 'public'
          ? CARD_KIND_META()
          : state.scope === 'user'
            ? CARD_KIND_META().filter(meta => meta.key !== 'note')
            : CARD_KIND_META();
        if (!allowedKinds.some(meta => meta.key === state.kind)) state.kind = allowedKinds[0]?.key || 'text';
        kindsEl.innerHTML = allowedKinds.map(meta => {
          const count = scope.filter(card => card.kind === meta.key).length;
          return `<button class="card-kind-tab ${state.kind === meta.key ? 'active' : ''}" data-kind="${meta.key}">
            ${TP.icon(meta.icon, 16)}<span>${meta.label}</span><b>${count}</b>
          </button>`;
        }).join('');
        kindsEl.querySelectorAll('[data-kind]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.kind = btn.dataset.kind;
            state.groupId = 'all';
            state.bulk = false;
            state.limit = document.documentElement.classList.contains('low-power') ? 36 : (document.documentElement.classList.contains('ios-safe') ? 60 : 120);
            renderAll();
          });
        });
      }

      function renderGroupBar() {
        const gs = currentGroups();
        const meta = cardKindMeta(state.kind);
        const visibleGroups = state.showAllGroups ? gs : gs.slice(0, 2);
        const hiddenCount = Math.max(0, gs.length - visibleGroups.length);
        groupsEl.innerHTML = `<div class="card-group-filter">
          <button class="${state.groupId === 'all' ? 'active' : ''}" data-group-filter="all">全部</button>
          <button class="${state.groupId === 'none' ? 'active' : ''}" data-group-filter="none">未分组</button>
          ${visibleGroups.map(g => `<button class="${state.groupId === g.id ? 'active' : ''}" data-group-filter="${escAttr(g.id)}">${TP.icon('folder', 13)} ${esc(g.name)}</button>`).join('')}
          ${gs.length > 2 ? `<button class="card-group-fold" data-group-fold>${state.showAllGroups ? '收起' : `更多 ${hiddenCount}`}</button>` : ''}
        </div>
        <div class="card-group-actions">
          <button class="card-add-group" id="addCardGroup">${TP.icon('plus', 15)} 分组</button>
          <button class="card-add-entry" id="addCardEntry">${TP.icon('plus', 15)} ${meta.label}</button>
        </div>`;
        groupsEl.querySelectorAll('[data-group-filter]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.groupId = btn.dataset.groupFilter;
            state.limit = document.documentElement.classList.contains('low-power') ? 36 : (document.documentElement.classList.contains('ios-safe') ? 60 : 120);
            renderAll();
          });
        });
        groupsEl.querySelector('[data-group-fold]')?.addEventListener('click', () => { state.showAllGroups = !state.showAllGroups; renderGroupBar(); });
        groupsEl.querySelector('#addCardGroup').addEventListener('click', () => openCardGroupEditor(state, () => reload()));
        groupsEl.querySelector('#addCardEntry').addEventListener('click', () => {
          const defaultGroup = state.groupId !== 'all' && state.groupId !== 'none' ? state.groupId : null;
          openCardEntryComposer({
            scope: state.scope, ownerId: state.ownerId, kind: state.kind,
            groups: currentGroups(), groupId: defaultGroup
          }, () => reload());
        });
      }

      function filteredCards(groupId) {
        const query = state.query.trim().toLowerCase();
        return currentKindCards().filter(card => {
          if (groupId !== undefined && (card.groupId || null) !== groupId) return false;
          if (query && !cardSearchText(card).includes(query)) return false;
          return true;
        });
      }

      function cardRowHTML(card) {
        const meta = cardKindMeta(card.kind);
        const detail = card.kind === 'sticker' || card.kind === 'avatar' ? (card.back || meta.desc) : (card.back || meta.desc);
        const disabled = TP.cardlib.isCardDisabled(card);
        return `<article class="flashcard-row card-row kind-${card.kind} ${disabled ? 'is-disabled' : ''}" data-card-id="${escAttr(card.id)}" data-search="${escAttr(cardSearchText(card))}">
          ${state.bulk ? `<label class="batch-check"><input type="checkbox" data-select-card="${escAttr(card.id)}"><span></span></label>` : ''}
          <button class="flashcard-main" data-open-card="${escAttr(card.id)}">
            ${cardPreviewHTML(card)}
            ${!['sticker', 'avatar', 'emoji', 'pat'].includes(card.kind) ? `<span class="flashcard-back">${esc(detail)}</span>` : `<span class="flashcard-back card-kind-caption">${esc(detail)}</span>`}
            <span class="flashcard-meta"><span class="mini-tag">${esc(meta.label)}</span>${card.tag ? `<span class="mini-tag">${esc(card.tag)}</span>` : ''}${card.system ? '<span class="mini-tag">系统</span>' : ''}${disabled ? '<span class="mini-tag card-disabled-badge">已禁用</span>' : ''}</span>
          </button>
          <button class="flashcard-more" data-card-more="${escAttr(card.id)}">${TP.icon('ellipsis', 18)}</button>
        </article>`;
      }

      function groupSectionHTML(group, list, ungrouped = false) {
        const id = ungrouped ? 'none' : group.id;
        const name = ungrouped ? '未分组' : group.name;
        const disabled = !ungrouped && group.disabled === true;
        return `<section class="card-group-folder ${disabled ? 'is-disabled' : ''}" data-group-section="${escAttr(id)}">
          <header class="card-group-head">
            <span class="card-group-folder-icon">${TP.icon('folder', 18)}</span>
            <strong>${esc(name)}</strong><small>${list.length} 张</small>
            ${disabled ? `<span class="card-disabled-badge">已禁用</span>` : ''}
            ${ungrouped ? '' : `<button class="card-group-more" data-group-more="${escAttr(group.id)}" aria-label="分组设置">${TP.icon('ellipsis', 17)}</button>`}
          </header>
          <div class="card-group-cards">${list.map(cardRowHTML).join('')}</div>
        </section>`;
      }

      function renderContent() {
        const meta = cardKindMeta(state.kind);
        const gs = currentGroups();
        const all = currentKindCards().filter(card => !state.query || cardSearchText(card).includes(state.query.trim().toLowerCase()));
        let budget = state.limit;
        const take = list => {
          const part = list.slice(0, Math.max(0, budget));
          budget -= part.length;
          return part;
        };
        importBtn.hidden = !['text', 'pat', 'emoji'].includes(state.kind);
        importBtn.innerHTML = `${TP.icon('upload', 16)} ${state.kind === 'pat' ? '导入拍一拍' : state.kind === 'emoji' ? '导入 emoji' : '导入文字'}`;
        jsonImportBtn.hidden = !['text', 'pat', 'note'].includes(state.kind);
        jsonImportBtn.innerHTML = `${TP.icon('upload', 16)} 导入 JSON`;
        let totalMatches = all.length;
        let renderedCount = 0;
        let html = '';
        if (!all.length) {
          const emptyDesc = state.kind === 'sticker'
            ? '从相册或本地 .jpg / .png 图片添加表情包，支持批量导入。'
            : state.kind === 'avatar'
              ? '从相册或本地 .jpg / .png 图片添加头像，之后可在「申请换头像」里直接选用。'
              : `在「${cardScopeLabel(state.scope, state.ownerId, contacts)}」里添加第一张${meta.label}。`;
          html = TP.ui.emptyState('cards', `还没有${meta.label}字卡`, emptyDesc, `<button class="btn btn-primary btn-sm" id="emptyAddCardEntry">添加${meta.label}</button>`);
        } else if (state.groupId === 'none') {
          const full = filteredCards(null);
          totalMatches = full.length;
          const list = take(full);
          renderedCount = list.length;
          html = list.length ? groupSectionHTML(null, list, true) : TP.ui.emptyState('folder', '未分组里没有字卡', '把字卡放进分组，或在字卡编辑里选择分组。');
        } else if (state.groupId !== 'all') {
          const group = gs.find(g => g.id === state.groupId);
          if (group) {
            const full = filteredCards(group.id);
            totalMatches = full.length;
            const list = take(full);
            renderedCount = list.length;
            html = list.length ? groupSectionHTML(group, list) : TP.ui.emptyState('folder', '这个分组还是空的', '添加一张字卡时选择这个分组。');
          } else {
            state.groupId = 'all';
            html = renderContent();
            return;
          }
        } else {
          const sections = [];
          totalMatches = 0;
          gs.forEach(group => {
            const full = filteredCards(group.id);
            totalMatches += full.length;
            const list = take(full);
            renderedCount += list.length;
            if (list.length) sections.push(groupSectionHTML(group, list));
          });
          const fullUngrouped = filteredCards(null);
          totalMatches += fullUngrouped.length;
          const ungrouped = take(fullUngrouped);
          renderedCount += ungrouped.length;
          if (ungrouped.length) sections.push(groupSectionHTML(null, ungrouped, true));
          html = sections.join('');
        }
        if (renderedCount < totalMatches) {
          html += `<button class="btn btn-secondary btn-block" id="showMoreCards">显示更多字卡（剩余 ${totalMatches - renderedCount} 张）</button>`;
        }
        listEl.innerHTML = html;
        hydrateCardImages(listEl);
        noResult.hidden = !state.query || all.length > 0;
        bindContent();
        updateStats();
      }

      function bindContent() {
        listEl.querySelector('#showMoreCards')?.addEventListener('click', () => {
          state.limit += document.documentElement.classList.contains('low-power') ? 36 : (document.documentElement.classList.contains('ios-safe') ? 60 : 120);
          renderContent();
        });
        listEl.querySelector('#emptyAddCardEntry')?.addEventListener('click', () => {
          openCardEntryComposer({ scope: state.scope, ownerId: state.ownerId, kind: state.kind, groups: currentGroups(), groupId: null }, () => reload());
        });
        listEl.querySelectorAll('[data-open-card]').forEach(btn => {
          btn.addEventListener('click', async () => {
            if (state.bulk) {
              const checkbox = btn.closest('.flashcard-row').querySelector('[data-select-card]');
              checkbox.checked = !checkbox.checked;
              updateSelection();
              return;
            }
            const card = cards.find(c => c.id === btn.dataset.openCard);
            if (card) openCardDetail(card, () => reload());
          });
        });
        listEl.querySelectorAll('[data-card-more]').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const card = cards.find(c => c.id === btn.dataset.cardMore);
            if (!card) return;
            const actions = [];
            if (card.kind === 'sticker' || card.kind === 'avatar') actions.push({ label: '查看大图', icon: 'image', value: 'preview' });
            const cardGroup = groups.find(g => g.id === card.groupId);
            if (cardGroup && cardGroup.disabled) actions.push({ label: '所在分组已禁用', icon: 'lock', value: 'group-disabled', disabled: true });
            else actions.push({ label: card.disabled ? '启用字卡' : '禁用字卡', icon: card.disabled ? 'check' : 'x', value: 'toggleDisabled' });
            actions.push({ label: '编辑字卡', icon: 'edit', value: 'edit' });
            actions.push({ label: '删除字卡', icon: 'trash', value: 'delete', danger: true });
            const value = await TP.ui.actionSheet({ title: card.front || cardKindMeta(card.kind).label, options: actions });
            if (value === 'preview') {
              TP.ui.modal(`<div class="image-viewer"><img src="${escAttr(card.dataUrl)}" alt="${card.kind === 'avatar' ? '头像' : '表情包'}"><button class="image-viewer-close" data-close-modal>${TP.icon('x', 22)}</button></div>`, { className: 'image-viewer-card', type: 'center' });
            }
            if (value === 'toggleDisabled') {
              card.disabled = !card.disabled;
              await TP.db.put('cards', card);
              TP.ui.toast(card.disabled ? '已禁用这张字卡' : '已启用这张字卡', { type: 'success' });
              reload();
            }
            if (value === 'edit') openCardEntryComposer({ card, scope: card.scope, ownerId: card.ownerId, kind: card.kind, groups: currentGroups(), groupId: card.groupId }, () => reload());
            if (value === 'delete') {
              const ok = await TP.ui.dialog({ title: '删除这张字卡？', message: `「${TP.cardlib.contentOf(card)}」将从字卡库移除。`, confirmText: '删除', danger: true });
              if (!ok) return;
              await TP.db.remove('cards', card.id);
              reload();
            }
          });
        });
        listEl.querySelectorAll('[data-group-more]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const group = groups.find(g => g.id === btn.dataset.groupMore);
            if (!group) return;
            const value = await TP.ui.actionSheet({
              title: group.name,
              options: [
                { label: group.disabled ? '启用整个分组' : '禁用整个分组', icon: group.disabled ? 'check' : 'lock', value: 'toggleDisabled' },
                { label: '复制整组字卡', icon: 'copy', value: 'copyGroup' },
                { label: '重命名分组', icon: 'edit', value: 'rename' }
              ]
            });
            if (value === 'toggleDisabled') {
              group.disabled = !group.disabled;
              await TP.db.put('cardGroups', group);
              TP.ui.toast(group.disabled ? `已禁用分组「${group.name}」` : `已启用分组「${group.name}」`, { type: 'success' });
              reload();
            }
            if (value === 'copyGroup') openCopyGroupDialog(group, contacts, () => reload());
            if (value === 'rename') openCardGroupEditor(state, () => reload(), group);
          });
        });
        if (state.bulk) {
          listEl.querySelectorAll('[data-select-card]').forEach(input => input.addEventListener('change', updateSelection));
          updateSelection();
        }
      }

      function renderAll() {
        renderLibraryTabs();
        renderKindTabs();
        renderGroupBar();
        renderContent();
        root.querySelector('#bulkManageCards').textContent = state.bulk ? '取消' : '管理';
        bottomBar.hidden = !state.bulk;
        const copyBtn = root.querySelector('#copyCurrentGroup');
        const deleteGroupBtn = root.querySelector('#deleteCurrentGroup');
        const activeGroup = state.groupId !== 'all' && state.groupId !== 'none' ? groups.find(group => group.id === state.groupId) : null;
        if (copyBtn) copyBtn.hidden = !activeGroup;
        if (deleteGroupBtn) deleteGroupBtn.hidden = !activeGroup;
        root.querySelector('.cards-view').classList.toggle('bulk-mode', state.bulk);
      }

      function updateSelection() {
        const selected = listEl.querySelectorAll('[data-select-card]:checked');
        root.querySelector('#selectedCount').textContent = selected.length;
        root.querySelector('#deleteSelectedCards').disabled = selected.length === 0;
      }

      root.querySelector('#bulkManageCards').addEventListener('click', () => {
        state.bulk = !state.bulk;
        renderAll();
      });
      root.querySelector('#exitBulkManage').addEventListener('click', () => { state.bulk = false; renderAll(); });
      root.querySelector('#selectAllCards').addEventListener('change', (e) => {
        listEl.querySelectorAll('[data-select-card]').forEach(input => { input.checked = e.target.checked; });
        updateSelection();
      });
      root.querySelector('#copyCurrentGroup').addEventListener('click', async () => {
        const activeGroup = state.groupId !== 'all' && state.groupId !== 'none' ? groups.find(group => group.id === state.groupId) : null;
        if (!activeGroup) { TP.ui.toast('请先选择一个分组', { type: 'error' }); return; }
        openCopyGroupDialog(activeGroup, contacts, () => reload());
      });
      root.querySelector('#deleteCurrentGroup').addEventListener('click', async () => {
        const activeGroup = state.groupId !== 'all' && state.groupId !== 'none' ? groups.find(group => group.id === state.groupId) : null;
        if (!activeGroup) { TP.ui.toast('请先选择一个分组', { type: 'error' }); return; }
        const value = await TP.ui.actionSheet({
          title: `删除分组「${activeGroup.name}」`,
          options: [
            { label: '仅删除分组（字卡移到未分组）', icon: 'folder', value: 'group-only' },
            { label: '删除分组和其中的字卡', icon: 'trash', value: 'group-cards', danger: true }
          ]
        });
        if (!value) return;
        const ok = await TP.ui.dialog({
          title: value === 'group-only' ? '仅删除分组？' : '删除分组及字卡？',
          message: value === 'group-only' ? '分组会被删除，里面的字卡会移到「未分组」，字卡内容不会丢失。' : '分组以及里面的所有字卡都会永久删除，此操作不可撤销。',
          confirmText: value === 'group-only' ? '仅删除分组' : '删除分组和字卡',
          danger: value !== 'group-only'
        });
        if (!ok) return;
        if (value === 'group-cards') {
          for (const card of cards.filter(c => c.groupId === activeGroup.id)) await TP.db.remove('cards', card.id);
        } else {
          for (const card of cards.filter(c => c.groupId === activeGroup.id)) {
            card.groupId = null;
            await TP.db.put('cards', card);
          }
        }
        await TP.db.remove('cardGroups', activeGroup.id);
        state.groupId = 'all';
        TP.ui.toast(value === 'group-only' ? '分组已删除，字卡已移到未分组' : '分组及字卡已删除', { type: 'success' });
        reload();
      });
      root.querySelector('#deleteSelectedCards').addEventListener('click', async () => {
        const ids = Array.from(listEl.querySelectorAll('[data-select-card]:checked')).map(input => input.dataset.selectCard);
        if (!ids.length) return;
        const ok = await TP.ui.dialog({ title: `删除 ${ids.length} 张字卡？`, message: '批量删除后不可恢复。', confirmText: '删除', danger: true });
        if (!ok) return;
        for (const id of ids) await TP.db.remove('cards', id);
        state.bulk = false;
        TP.ui.toast(`已删除 ${ids.length} 张字卡`, { type: 'success' });
        reload();
      });
      function duplicateKey(card) {
        const norm = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
        if (card.kind === 'sticker' || card.kind === 'avatar') return `${card.kind}|image|${card.dataUrl || card.front || ''}`;
        return `${card.kind}|${norm(card.front)}|${norm(card.back)}`;
      }

      async function openDedupePanel() {
        const groupsFound = new Map();
        scopeCards().forEach(card => {
          if (card.system) return;
          if (!card.front && !card.back && !card.dataUrl) return;
          const key = duplicateKey(card);
          if (!groupsFound.has(key)) groupsFound.set(key, []);
          groupsFound.get(key).push(card);
        });
        const duplicateGroups = Array.from(groupsFound.values())
          .filter(list => list.length > 1)
          .map(list => list.slice().sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0)));
        if (!duplicateGroups.length) {
          TP.ui.dialog({ title: '没有发现重复字卡', message: '当前字卡库里没有内容完全相同的字卡。', hideCancel: true, confirmText: '知道了' });
          return;
        }
        const removable = duplicateGroups.reduce((sum, list) => sum + list.length - 1, 0);
        const scopeName = cardScopeLabel(state.scope, state.ownerId, contacts);
        const body = `<div class="dedupe-panel">
          <p class="dedupe-summary">${TP.icon('search', 15)} 在「${esc(scopeName)}」中找到 <b>${duplicateGroups.length}</b> 组重复字卡，可清理 <b>${removable}</b> 张。</p>
          <div class="dedupe-list">
            ${duplicateGroups.map((list, index) => `<section class="dedupe-group">
              <header><span>重复组 ${index + 1}</span><strong>保留最早一张</strong></header>
              <div class="dedupe-cards">
                ${list.map((card, cardIndex) => `<div class="dedupe-card ${cardIndex === 0 ? 'keep' : 'remove'}">
                  ${(card.kind === 'sticker' || card.kind === 'avatar') && card.dataUrl
                    ? `<img class="dedupe-thumb" src="${escAttr(card.dataUrl)}" alt="${escAttr(card.front || '字卡')}" loading="lazy">`
                    : `<span class="dedupe-kind-icon">${TP.icon(cardKindMeta(card.kind).icon, 18)}</span>`}
                  <span class="dedupe-card-copy"><strong>${esc(TP.cardlib.replyTextOf(card) || card.front || '字卡')}</strong><small>${esc(cardKindMeta(card.kind).label)}${cardIndex === 0 ? ' · 保留' : ' · 将删除'}</small></span>
                </div>`).join('')}
              </div>
            </section>`).join('')}
          </div>
        </div>`;
        const handle = TP.ui.sheet({
          title: '查重结果',
          subtitle: '确认后会保留每组最早的一张，删除其余重复字卡。',
          body,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-danger" id="dedupeConfirm">删除 ${removable} 张重复字卡</button>`
        });
        handle.card.querySelector('#dedupeConfirm').addEventListener('click', async () => {
          const ok = await TP.ui.dialog({
            title: '确认删除重复字卡？',
            message: `将保留每组最早的一张，删除 ${removable} 张重复字卡。此操作不可撤销。`,
            confirmText: '同意并删除',
            danger: true
          });
          if (!ok) return;
          const removeCards = duplicateGroups.flatMap(list => list.slice(1));
          for (const card of removeCards) await TP.db.remove('cards', card.id);
          handle.close();
          TP.ui.toast(`已删除 ${removeCards.length} 张重复字卡`, { type: 'success' });
          reload();
        });
      }

      search.addEventListener('input', () => {
        state.query = search.value.trim();
        state.limit = document.documentElement.classList.contains('low-power') ? 36 : (document.documentElement.classList.contains('ios-safe') ? 60 : 120);
        renderContent();
      });
      exportCardsBtn.addEventListener('click', () => {
        const kinds = ['text', 'pat', 'note'];
        const labels = { text: '文字', pat: '拍一拍', note: '备注' };
        const groupsAll = groups.filter(group => kinds.includes(group.kind || 'text'))
          .sort((a, b) => (a.scope || '').localeCompare(b.scope || '') || (a.name || '').localeCompare(b.name || ''));
        const exportable = cards.filter(card => kinds.includes(card.kind || 'text'));
        if (!groupsAll.length && !exportable.length) {
          TP.ui.toast('还没有可以导出的文字、拍一拍或备注字卡', { type: 'error' });
          return;
        }
        const panelHTML = kinds.map(kind => {
          const kindGroups = groupsAll.filter(group => (group.kind || 'text') === kind);
          const ungrouped = exportable.filter(card => (card.kind || 'text') === kind && !card.groupId);
          const rows = kindGroups.map(group => {
            const count = cards.filter(card => card.groupId === group.id).length;
            return `<label class="check-row"><input type="checkbox" data-export-card-group value="${escAttr(group.id)}"><span><strong>${esc(group.name || '未命名分组')}</strong><small>${count} 张字卡 · ${esc(group.scope === 'character' ? '角色专属' : group.scope === 'user' ? '我的' : '公共')}</small></span></label>`;
          }).join('');
          return `<div class="card-export-panel" data-export-panel="${kind}" ${kind === 'text' ? '' : 'hidden'}>
            ${rows}
            ${ungrouped.length ? `<label class="check-row"><input type="checkbox" data-export-card-group value="__ungrouped_${kind}"><span><strong>未分组${labels[kind]}</strong><small>${ungrouped.length} 张字卡</small></span></label>` : ''}
            ${!rows && !ungrouped.length ? '<p class="form-hint">这个分栏里还没有可导出的内容。</p>' : ''}
          </div>`;
        }).join('');
        const handle = TP.ui.sheet({
          title: '导出字卡',
          subtitle: '按文字 / 拍一拍 / 备注分栏，勾选要导出的卡组后生成 JSON。',
          body: `<div class="form-stack">
            <div class="card-export-tabs">${kinds.map(kind => `<button type="button" class="${kind === 'text' ? 'active' : ''}" data-export-kind-tab="${kind}">${labels[kind]}</button>`).join('')}</div>
            <div class="backup-category-list card-export-panels">${panelHTML}</div>
            <button class="btn btn-ghost btn-sm" id="toggleAllExportCards">全选 / 取消全选当前分栏</button>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveCardsExport">导出 JSON</button>`
        });
        const checks = () => Array.from(handle.card.querySelectorAll('[data-export-card-group]'));
        let activeKind = 'text';
        handle.card.querySelectorAll('[data-export-kind-tab]').forEach(tab => {
          tab.addEventListener('click', () => {
            activeKind = tab.dataset.exportKindTab;
            handle.card.querySelectorAll('[data-export-kind-tab]').forEach(btn => btn.classList.toggle('active', btn === tab));
            handle.card.querySelectorAll('[data-export-panel]').forEach(panel => { panel.hidden = panel.dataset.exportPanel !== activeKind; });
          });
        });
        handle.card.querySelector('#toggleAllExportCards').addEventListener('click', () => {
          const panel = handle.card.querySelector(`[data-export-panel="${activeKind}"]`);
          const boxes = panel ? Array.from(panel.querySelectorAll('[data-export-card-group]')) : [];
          const all = boxes.length && boxes.every(box => box.checked);
          boxes.forEach(box => { box.checked = !all; });
        });
        handle.card.querySelector('#saveCardsExport').addEventListener('click', () => {
          const selected = new Set(checks().filter(box => box.checked).map(box => box.value));
          if (!selected.size) { TP.ui.toast('请至少勾选一个字卡或卡组', { type: 'error' }); return; }
          const ungroupedKinds = new Set(kinds.filter(kind => selected.has(`__ungrouped_${kind}`)));
          const groupRows = groupsAll.filter(group => selected.has(group.id));
          const cardRows = cards.filter(card => {
            const kind = card.kind || 'text';
            if (!kinds.includes(kind)) return false;
            if (card.groupId && selected.has(card.groupId)) return true;
            return !card.groupId && ungroupedKinds.has(kind);
          });
          const payload = {
            app: 'TartPhone',
            category: 'cards',
            categoryLabel: '字卡与卡组',
            categories: { cards: true },
            exportedAt: new Date().toISOString(),
            data: { cards: cardRows, cardGroups: groupRows }
          };
          const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          TP.files.downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `Tart字卡导出-${stamp}.json`);
          handle.close();
          TP.ui.toast(`已导出 ${cardRows.length} 张字卡`, { type: 'success' });
        });
      });
      dedupeBtn.addEventListener('click', openDedupePanel);
      root.querySelector('#bulkImportCards').addEventListener('click', () => {
        const defaultGroup = state.groupId !== 'all' && state.groupId !== 'none' ? state.groupId : null;
        openBulkImport(state.scope, state.ownerId, defaultGroup, currentGroups(), state.kind, () => reload());
      });
      root.querySelector('#importJsonCards').addEventListener('click', () => {
        const activeGroup = state.groupId !== 'all' && state.groupId !== 'none'
          ? groups.find(group => group.id === state.groupId)
          : null;
        openJsonCardsImport(state.scope, state.ownerId, state.kind, activeGroup ? activeGroup.id : null, activeGroup ? activeGroup.name : '', (result) => {
          if (result) state.groupId = result.groupId || 'none';
          reload();
        });
      });
      await reload({ keepQuery: false });
    }
  };

  function openCardEntryComposer({ card = null, scope = 'public', ownerId = '', kind = 'text', groups = [], groupId = null }, onSaved) {
    const meta = cardKindMeta(kind);
    const imageKind = kind === 'sticker' || kind === 'avatar';
    const imageLabel = kind === 'avatar' ? '头像' : '表情包';
    if (card && imageKind) {
      const handle = TP.ui.sheet({
        title: `编辑${imageLabel}`,
        body: `<div class="form-stack">
          <div class="sticker-edit-preview"><img src="${escAttr(card.dataUrl)}" alt="${imageLabel}"></div>
          <label class="field"><span>名称 / 备注</span><input id="cardFront" maxlength="80" value="${escAttr(card.front || '')}" placeholder="给这张${imageLabel}一个名字"></label>
          <label class="field"><span>分组</span>${groupSelectHTML(groups, card.groupId)}</label>
        </div>`,
        footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveCard">保存</button>`
      });
      handle.card.querySelector('#saveCard').addEventListener('click', async () => {
        card.front = handle.card.querySelector('#cardFront').value.trim() || imageLabel;
        card.groupId = handle.card.querySelector('#cardGroupSelect').value || null;
        await TP.db.put('cards', card);
        handle.close();
        TP.ui.toast(`${imageLabel}已更新`, { type: 'success' });
        onSaved();
      });
      return;
    }
    if (imageKind) {
      openStickerComposer({ scope, ownerId, groups, groupId, kind }, onSaved);
      return;
    }
    const isNew = !card;
    const title = isNew ? `添加${meta.label}` : '编辑字卡';
    const frontPlaceholder = kind === 'emoji' ? '输入一个 emoji，例如 🫧' : kind === 'pat' ? '例如：轻轻拍了拍你的头' : kind === 'note' ? '备注标题' : '想记住的词句……';
    const body = `<div class="form-stack">
      <label class="field"><span>${kind === 'emoji' ? 'emoji' : kind === 'note' ? '标题' : kind === 'pat' ? '动作' : '正面'}</span>
        <textarea id="cardFront" rows="${kind === 'emoji' ? 2 : 3}" maxlength="400" placeholder="${frontPlaceholder}">${esc(card ? card.front : '')}</textarea>
      </label>
      ${kind !== 'emoji' && kind !== 'pat' ? `<label class="field"><span>${kind === 'note' ? '备注内容' : '背面 / 解释（可选）'}</span><textarea id="cardBack" rows="${kind === 'note' ? 5 : 3}" maxlength="1600" placeholder="补充内容……">${esc(card ? card.back : '')}</textarea></label>` : ''}
      <label class="field"><span>分组</span>${groupSelectHTML(groups, groupId)}</label>
      ${kind === 'emoji' ? `<div class="emoji-quickpick">${TP.cardlib.SYSTEM_EMOJI.slice(0, 14).map(e => `<button type="button" data-emoji-pick="${e}">${e}</button>`).join('')}</div>` : ''}
      <p class="form-hint">${TP.icon('cards', 14)} ${cardScopeLabel(scope, ownerId, [])} · ${meta.label}</p>
    </div>`;
    const handle = TP.ui.sheet({
      title,
      body,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveCard">${isNew ? '添加' : '保存'}</button>`
    });
    handle.card.querySelectorAll('[data-emoji-pick]').forEach(btn => btn.addEventListener('click', () => {
      handle.card.querySelector('#cardFront').value = btn.dataset.emojiPick;
    }));
    handle.card.querySelector('#saveCard').addEventListener('click', async () => {
      const front = handle.card.querySelector('#cardFront').value.trim();
      if (!front) { TP.ui.toast('内容不能为空', { type: 'error' }); return; }
      const backInput = handle.card.querySelector('#cardBack');
      const row = {
        id: card ? card.id : uid('card'),
        scope: card ? card.scope : scope,
        ownerId: card ? card.ownerId : ownerId,
        kind: card ? card.kind : kind,
        groupId: handle.card.querySelector('#cardGroupSelect').value || null,
        front,
        back: backInput ? backInput.value.trim() : '',
        createdAt: card ? card.createdAt : Date.now()
      };
      const existing = await TP.db.all('cards');
      if (TP.cardlib.isDuplicate(existing, row, { scope: row.scope, ownerId: row.ownerId, kind: row.kind, ignoreId: card?.id })) {
        TP.ui.toast('字卡库里已经有相同的字卡了', { type: 'error' });
        return;
      }
      await TP.db.put('cards', row);
      handle.close();
      TP.ui.toast(isNew ? '字卡已添加' : '字卡已保存', { type: 'success' });
      onSaved();
    });
  }

  function openStickerComposer({ scope = 'public', ownerId = '', groups = [], groupId = null, kind = 'sticker' }, onSaved) {
    const imageLabel = kind === 'avatar' ? '头像' : '表情包';
    let images = [];
    const handle = TP.ui.sheet({
      title: `添加${imageLabel}`,
      subtitle: '支持常见图片格式，可一次批量选择。',
      body: `<div class="form-stack">
        <div class="sticker-compose-preview" id="stickerComposePreview"></div>
        <div class="compose-image-actions">
          <button class="btn btn-secondary btn-sm" id="stickerPickFile">${TP.icon('upload', 16)} 本地图片（可批量）</button>
          <button class="btn btn-secondary btn-sm" id="stickerPickAlbum">${TP.icon('photos', 16)} 从相册选择</button>
          <span id="stickerCount">0 张</span>
        </div>
        <label class="field"><span>放入分组</span>${groupSelectHTML(groups, groupId)}</label>
        <p class="form-hint">${TP.icon(kind === 'avatar' ? 'user' : 'sticker', 14)} 每张图片会成为一张独立的${imageLabel}字卡${kind === 'avatar' ? '，可在申请换头像时直接选用' : '，之后可在聊天里发送'}。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveStickers">添加${imageLabel}</button>`
    });
    const preview = handle.card.querySelector('#stickerComposePreview');
    const count = handle.card.querySelector('#stickerCount');
    const renderPreview = () => {
      preview.innerHTML = images.map((img, i) => `<div class="sticker-compose-item"><img src="${escAttr(img.dataUrl)}" alt="${escAttr(img.name)}"><button type="button" data-remove-sticker="${i}">${TP.icon('x', 13)}</button><span>${esc(img.name)}</span></div>`).join('');
      count.textContent = `${images.length} 张`;
      preview.querySelectorAll('[data-remove-sticker]').forEach(btn => btn.addEventListener('click', () => { images.splice(Number(btn.dataset.removeSticker), 1); renderPreview(); }));
    };
    handle.card.querySelector('#stickerPickFile').addEventListener('click', async () => {
      const files = await TP.files.pickFiles({ accept: 'image/*', multiple: true });
      let failed = 0;
      if (files.length) count.textContent = `正在处理 0/${files.length} 张…`;
      for (const file of files) {
        const name = String(file.name || '');
        const type = String(file.type || '').toLowerCase();
        const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
        const supported = type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext);
        if (!supported) { failed++; }
        else {
          try {
            images.push({
              name: name.replace(/\.[^.]+$/, '').slice(0, 40) || imageLabel,
              dataUrl: await TP.files.compressImage(file, { max: 900, quality: 0.86 })
            });
          } catch (_) {
            failed++;
          }
        }
        renderPreview();
        if (files.length) count.textContent = `正在处理 ${images.length + failed}/${files.length} 张…`;
      }
      if (files.length) renderPreview();
      if (!images.length && files.length) {
        TP.ui.toast(`所选 ${files.length} 张图片无法读取，请换 JPG / PNG 格式再试`, { type: 'error', duration: 3000 });
      } else if (failed) {
        TP.ui.toast(`已添加 ${images.length} 张，另有 ${failed} 张无法读取`, { type: 'error', duration: 3000 });
      }
    });
    handle.card.querySelector('#stickerPickAlbum').addEventListener('click', async () => {
      const url = await TP.ui.pickAlbumPhoto();
      if (!url) return;
      images.push({ name: `相册${imageLabel}`, dataUrl: url });
      renderPreview();
    });
    handle.card.querySelector('#saveStickers').addEventListener('click', async () => {
      if (!images.length) { TP.ui.toast('请先选择表情包图片', { type: 'error' }); return; }
      const group = handle.card.querySelector('#cardGroupSelect').value || null;
      const existing = await TP.db.all('cards');
      const rows = [];
      for (const img of images) {
        const row = {
          id: uid(kind === 'avatar' ? 'avatar_card' : 'sticker_card'),
          scope, ownerId: scope === 'character' ? ownerId : '',
          kind, groupId: group,
          front: img.name || imageLabel, back: '',
          dataUrl: img.dataUrl,
          createdAt: Date.now() + rows.length
        };
        if (!TP.cardlib.isDuplicate([...existing, ...rows], row, { scope, ownerId, kind })) rows.push(row);
      }
      if (!rows.length) {
        const force = await TP.ui.dialog({
          title: `这些${imageLabel}已经添加过了`,
          message: '检测到所有图片都与现有内容重复。如果确认不是误判，可以仍然添加一份。',
          confirmText: '仍然添加'
        });
        if (!force) return;
        images.forEach(img => {
          rows.push({
            id: uid(kind === 'avatar' ? 'avatar_card' : 'sticker_card'),
            scope, ownerId: scope === 'character' ? ownerId : '',
            kind, groupId: group, front: img.name || imageLabel,
            back: '', dataUrl: img.dataUrl, createdAt: Date.now() + rows.length
          });
        });
      }
      try {
        await TP.db.bulkPut('cards', rows);
      } catch (err) {
        console.error('Batch avatar save failed:', err);
        TP.ui.toast('批量保存失败，可能是图片太多或存储空间不足，请分批添加', { type: 'error', duration: 3200 });
        return;
      }
      handle.close();
      TP.ui.toast(`已添加 ${rows.length} 张${imageLabel}${rows.length < images.length ? `，跳过 ${images.length - rows.length} 张重复图片` : ''}`, { type: 'success', duration: 2600 });
      onSaved();
    });
  }

  async function openCopyGroupDialog(group, contacts, onDone) {
    const currentPublic = group.scope === 'public';
    const destinations = [
      ...(!currentPublic && group.kind !== 'sticker' && group.kind !== 'emoji' ? [{ label: '公用字卡库', value: 'public', scope: 'public', ownerId: '' }] : []),
      ...(group.scope === 'user' ? [] : [{ label: '用户专属字卡库', value: 'user', scope: 'user', ownerId: '' }]),
      ...contacts
        .filter(contact => !(group.scope === 'character' && group.ownerId === contact.id))
        .map(contact => ({ label: `${contact.name} 的专属字卡库`, value: contact.id, scope: 'character', ownerId: contact.id }))
    ];
    if (!destinations.length) { TP.ui.toast('没有可以复制到的其他字卡库', { type: 'error' }); return; }
    const value = await TP.ui.actionSheet({
      title: `复制「${group.name}」`,
      subtitle: '选择要复制到的字卡库（不能复制到当前字卡库）',
      options: destinations.map(d => ({ label: d.label, icon: 'copy', value: d.value }))
    });
    if (!value) return;
    const target = destinations.find(d => d.value === value);
    if (!target) return;
    const ok = await TP.ui.dialog({
      title: '确认复制整个分组？',
      message: `分组「${group.name}」及其中的字卡会复制到「${target.label}」，原分组不会删除。`,
      confirmText: '复制',
      danger: false
    });
    if (!ok) return;
    const [cards, groups] = await Promise.all([TP.db.all('cards'), TP.db.all('cardGroups')]);
    const groupCards = cards.filter(card => card.groupId === group.id);
    if (!groupCards.length) { TP.ui.toast('这个分组里没有字卡', { type: 'error' }); return; }
    let targetGroup = groups.find(g => g.name === group.name && g.kind === group.kind && (target.scope === 'public' ? g.scope === 'public' : target.scope === 'user' ? g.scope === 'user' : g.scope === 'character' && g.ownerId === target.ownerId));
    if (!targetGroup) {
      targetGroup = {
        id: uid('cardgroup'),
        scope: target.scope,
        ownerId: target.scope === 'character' ? target.ownerId : '',
        kind: group.kind,
        name: group.name,
        createdAt: Date.now()
      };
      await TP.db.put('cardGroups', targetGroup);
    }
    const rows = groupCards.map((card, index) => ({
      ...card,
      id: uid('card'),
      scope: target.scope,
      ownerId: target.scope === 'character' ? target.ownerId : '',
      groupId: targetGroup.id,
      createdAt: Date.now() + index
    }));
    await TP.db.bulkPut('cards', rows);
    TP.ui.toast(`已复制 ${rows.length} 张字卡到「${target.label}」`, { type: 'success', duration: 2800 });
    if (onDone) onDone();
  }

  async function openCardGroupEditor(state, onSaved, group = null) {
    const meta = cardKindMeta(state.kind);
    const handle = TP.ui.sheet({
      title: group ? '重命名分组' : '添加分组',
      subtitle: `${cardScopeLabel(state.scope, state.ownerId, [])} · ${meta.label}`,
      body: `<div class="form-stack"><label class="field"><span>分组名称</span><input id="cardGroupName" maxlength="24" placeholder="例如：英文 / 喜欢的句子" value="${escAttr(group ? group.name : '')}"></label></div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveCardGroup">${group ? '保存' : '添加'}</button>`
    });
    handle.card.querySelector('#saveCardGroup').addEventListener('click', async () => {
      const name = handle.card.querySelector('#cardGroupName').value.trim();
      if (!name) { TP.ui.toast('请填写分组名称', { type: 'error' }); return; }
      await TP.db.put('cardGroups', {
        id: group ? group.id : uid('cardgroup'),
        scope: state.scope,
        ownerId: state.scope === 'character' ? state.ownerId : '',
        kind: state.kind,
        name,
        createdAt: group ? group.createdAt : Date.now()
      });
      handle.close();
      TP.ui.toast(group ? '分组已重命名' : '分组已添加', { type: 'success' });
      onSaved();
    });
  }

  function openCardDetail(card, onSaved) {
    const meta = cardKindMeta(card.kind);
    const isImage = card.kind === 'sticker' || card.kind === 'avatar';
    const body = `<div class="card-detail card-detail-${card.kind}">
      ${isImage ? `<img class="card-detail-image ${card.kind === 'avatar' ? 'avatar-detail-image' : ''}" src="${escAttr(card.dataUrl)}" alt="${escAttr(card.front)}">` : card.kind === 'emoji' ? `<span class="card-detail-emoji">${esc(card.front)}</span>` : `<span class="card-detail-front">${esc(card.front)}</span>`}
      ${card.back ? `<p>${esc(card.back)}</p>` : ''}
      <div class="card-detail-tags"><span class="mini-tag">${esc(meta.label)}</span>${card.tag ? `<span class="mini-tag">${esc(card.tag)}</span>` : ''}<span class="mini-tag">${cardScopeLabel(card.scope, card.ownerId, [])}</span>${card.disabled ? '<span class="mini-tag card-disabled-badge">已禁用</span>' : ''}</div>
    </div>`;
    TP.ui.sheet({
      title: isImage ? (card.front || (card.kind === 'avatar' ? '头像' : '表情包')) : meta.label,
      body,
      footer: `<button class="btn btn-ghost" data-close-modal>关闭</button>${isImage ? `<button class="btn btn-primary" id="detailImage">查看大图</button>` : ''}`,
      onMount: (cardEl, handle) => {
        cardEl.querySelector('#detailImage')?.addEventListener('click', () => {
          TP.ui.modal(`<div class="image-viewer"><img src="${escAttr(card.dataUrl)}" alt="${card.kind === 'avatar' ? '头像' : '表情包'}"><button class="image-viewer-close" data-close-modal>${TP.icon('x', 22)}</button></div>`, { className: 'image-viewer-card', type: 'center' });
        });
      }
    });
  }

  function jsonValue(item, keys) {
    if (!item || typeof item !== 'object') return '';
    for (const key of keys) {
      if (item[key] !== undefined && item[key] !== null && item[key] !== '') return item[key];
    }
    return '';
  }

  // JSON 导入只读取字卡文字内容，完全忽略文件里的分组名，绝不创建分组。
  function parseJsonCards(data) {
    const items = [];
    const seen = new Set();
    const pushItems = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach(item => {
        if (item == null || seen.has(item)) return;
        seen.add(item);
        items.push(item);
      });
    };
    const cardKeys = ['front', '正面', 'text', '内容', '标题', 'title', 'word', 'name', 'back', '背面'];
    if (Array.isArray(data)) {
      const groupEntries = data.filter(x => x && typeof x === 'object' && Array.isArray(x.cards || x.items || x.字卡));
      if (groupEntries.length) groupEntries.forEach(g => pushItems(g.cards || g.items || g.字卡));
      else pushItems(data);
    } else if (data && typeof data === 'object') {
      if (Array.isArray(data.groups)) {
        data.groups.forEach(g => {
          if (!g || typeof g === 'string') return;
          pushItems(g.cards || g.items || g.字卡);
        });
      }
      pushItems(data.cards || data.items || data.字卡);
      Object.entries(data).forEach(([key, value]) => {
        if (['groups', 'cards', 'items', '字卡', 'name', 'group', 'groupName', '分组'].includes(key)) return;
        if (Array.isArray(value)) pushItems(value);
        else if (value && typeof value === 'object') {
          const nested = value.cards || value.items || value.字卡;
          if (Array.isArray(nested)) pushItems(nested);
          else if (jsonValue(value, cardKeys)) pushItems([value]);
        }
      });
      if (!items.length && jsonValue(data, cardKeys)) items.push(data);
    }
    return items;
  }

  async function openJsonCardsImport(scope, ownerId, kind, groupId = null, groupName = '', onSaved) {
    const files = await TP.files.pickFiles({ accept: '.json,application/json' });
    if (!files[0]) return;
    if (!/\.json$/i.test(files[0].name || '')) {
      TP.ui.toast('只能导入 .json 文件', { type: 'error' });
      return;
    }
    let data;
    try {
      data = JSON.parse(await files[0].text());
    } catch (_) {
      TP.ui.toast('这个 JSON 文件无法解析', { type: 'error' });
      return;
    }
    const items = parseJsonCards(data);
    if (!items.length) {
      TP.ui.toast('没有在 JSON 里找到可导入的字卡', { type: 'error' });
      return;
    }
    const existingCards = await TP.db.all('cards');
    const rows = [];
    for (const item of items) {
      if (rows.length >= 2000) break;
      const source = typeof item === 'string' ? { front: item } : item;
      if (!source || typeof source !== 'object') continue;
      const frontKeys = kind === 'note'
        ? ['front', 'title', '标题', 'name', '名称', '正面', 'text', '内容']
        : kind === 'pat'
          ? ['front', 'action', '动作', 'text', '内容', 'title', '标题']
          : ['front', '正面', 'text', '内容', 'title', '标题', 'word', 'name'];
      const backKeys = kind === 'note'
        ? ['back', 'content', 'body', '备注', '内容', 'answer', '答案', '背面']
        : ['back', '背面', 'answer', '答案', 'note', '备注', 'content', '内容'];
      const front = String(jsonValue(source, frontKeys) || '').trim();
      if (!front) continue;
      const back = String(jsonValue(source, backKeys) || '').trim();
      const row = {
        id: uid('card'),
        scope,
        ownerId: scope === 'character' ? ownerId : '',
        kind,
        groupId: groupId || null,
        front,
        back,
        tag: String(jsonValue(source, ['tag', '标签', 'tags']) || '').trim(),
        createdAt: Date.now() + rows.length
      };
      if (TP.cardlib.isDuplicate([...existingCards, ...rows], row, { scope, ownerId, kind })) continue;
      rows.push(row);
    }
    if (!rows.length) {
      const force = await TP.ui.dialog({
        title: '这些字卡已经存在',
        message: '检测到所有字卡都与现有内容重复。如果确认不是误判，可以仍然导入一份副本。',
        confirmText: '仍然导入'
      });
      if (!force) return;
      for (const item of items) {
        if (rows.length >= 2000) break;
        const source = typeof item === 'string' ? { front: item } : item;
        if (!source || typeof source !== 'object') continue;
        const frontKeys = kind === 'note'
          ? ['front', 'title', '标题', 'name', '名称', '正面', 'text', '内容']
          : kind === 'pat'
            ? ['front', 'action', '动作', 'text', '内容', 'title', '标题']
            : ['front', '正面', 'text', '内容', 'title', '标题', 'word', 'name'];
        const backKeys = kind === 'note'
          ? ['back', 'content', 'body', '备注', '内容', 'answer', '答案', '背面']
          : ['back', '背面', 'answer', '答案', 'note', '备注', 'content', '内容'];
        const front = String(jsonValue(source, frontKeys) || '').trim();
        if (!front) continue;
        rows.push({
          id: uid('card'), scope, ownerId: scope === 'character' ? ownerId : '',
          kind, groupId: groupId || null, front,
          back: String(jsonValue(source, backKeys) || '').trim(),
          tag: String(jsonValue(source, ['tag', '标签', 'tags']) || '').trim(),
          createdAt: Date.now() + rows.length
        });
      }
    }
    if (!rows.length) { TP.ui.toast('没有可导入的字卡', { type: 'error' }); return; }
    await TP.db.bulkPut('cards', rows);
    const targetLabel = groupId ? `「${groupName || '当前分组'}」` : '「未分组」';
    TP.ui.toast(`已导入 ${rows.length} 张字卡到${targetLabel}`, { type: 'success', duration: 3200 });
    if (onSaved) onSaved({ imported: rows.length, groupId: groupId || null });
  }

  function openBulkImport(scope, ownerId, groupId, groups, kind = 'text', onSaved) {
    const meta = cardKindMeta(kind);
    const isEmoji = kind === 'emoji';
    const isPat = kind === 'pat';
    const title = `批量导入${meta.label}字卡`;
    const placeholder = isEmoji ? '😀\n🌙\n☕' : isPat ? '轻轻拍了拍你的头\n揉了揉你的头发' : 'serendipity|与美好不期而遇\npetrichor|雨后泥土的气息';
    const handle = TP.ui.sheet({
      title,
      subtitle: isEmoji ? '每行一个 emoji。' : isPat ? '每行一个拍一拍动作。' : '每行一张，用「|」分隔正面和背面。',
      body: `<div class="form-stack">
        <label class="field"><span>字卡内容</span><textarea id="bulkText" rows="9" placeholder="${placeholder}"></textarea></label>
        <label class="field"><span>放入分组</span>${groupSelectHTML(groups, groupId)}</label>
        <p class="form-hint">${TP.icon('upload', 14)} ${isEmoji || isPat ? '每行会成为一张独立字卡，支持自动查重。' : '支持每行「正面|背面」，也支持 JSON 数组格式。'}</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="doBulkImport">导入</button>`
    });
    handle.card.querySelector('#doBulkImport').addEventListener('click', async () => {
      const raw = handle.card.querySelector('#bulkText').value.trim();
      if (!raw) { TP.ui.toast('请先粘贴字卡内容', { type: 'error' }); return; }
      const group = handle.card.querySelector('#cardGroupSelect').value || null;
      let items = [];
      if (raw.startsWith('[')) {
        try {
          const arr = JSON.parse(raw);
          items = arr.map(x => ({ front: String(x.front || x.正面 || x.text || x.question || '').trim(), back: String(x.back || x.背面 || x.answer || '').trim() })).filter(x => x.front);
        } catch (_) { TP.ui.toast('JSON 格式无法解析', { type: 'error' }); return; }
      } else {
        raw.split(/\r?\n/).forEach(line => {
          const value = line.trim();
          if (!value) return;
          if (isEmoji) {
            Array.from(value).forEach(ch => { if (ch.trim()) items.push({ front: ch, back: '' }); });
            return;
          }
          if (isPat) { items.push({ front: value, back: '' }); return; }
          const parts = value.split(/\s*[|｜]\s*|\t/);
          if (parts[0].trim()) items.push({ front: parts[0].trim(), back: parts.slice(1).join(' | ').trim() });
        });
      }
      if (!items.length) { TP.ui.toast('没有识别到有效字卡', { type: 'error' }); return; }
      const existing = await TP.db.all('cards');
      const rows = [];
      for (const item of items) {
        const row = {
          id: uid('card'),
          scope, ownerId: scope === 'character' ? ownerId : '',
          kind, groupId: group,
          front: item.front, back: item.back,
          createdAt: Date.now() + rows.length
        };
        if (!TP.cardlib.isDuplicate([...existing, ...rows], row, { scope, ownerId, kind })) rows.push(row);
      }
      if (!rows.length) {
        const force = await TP.ui.dialog({
          title: '这些字卡已经存在',
          message: '检测到所有字卡都与现有内容重复。如果确认不是误判，可以仍然导入一份副本。',
          confirmText: '仍然导入'
        });
        if (!force) return;
        items.forEach(item => {
          rows.push({
            id: uid('card'), scope, ownerId: scope === 'character' ? ownerId : '',
            kind, groupId: group, front: item.front, back: item.back,
            createdAt: Date.now() + rows.length
          });
        });
      }
      await TP.db.bulkPut('cards', rows);
      handle.close();
      TP.ui.toast(`成功导入 ${rows.length} 张${meta.label}字卡${rows.length < items.length ? `，跳过 ${items.length - rows.length} 张重复字卡` : ''}`, { type: 'success', duration: 2600 });
      onSaved();
    });
  }


})();
