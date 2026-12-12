(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  const WALLET_KEY = 'wallet';
  const DELIVERY_KEY = 'delivery';
  const SHOP_KEY = 'shopProducts';
  const SHOP_SEED_KEY = 'shopSeeded';
  const GIFTS_KEY = 'gifts';
  const DELIVERY_EVENTS_KEY = 'deliveryEvents';

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function money(value) {
    return `¥${Number(value || 0).toLocaleString('zh-CN')}`;
  }

  function emit() {
    window.dispatchEvent(new CustomEvent('tp:wallet-change'));
  }

  async function getWallet() {
    const saved = await TP.db.getMeta(WALLET_KEY, null).catch(() => null);
    return {
      balance: Math.max(0, Number(saved?.balance) || 0),
      tx: Array.isArray(saved?.tx) ? saved.tx.slice(-80) : []
    };
  }

  async function saveWallet(wallet) {
    wallet.balance = Math.max(0, Math.round(Number(wallet.balance) || 0));
    wallet.tx = (wallet.tx || []).slice(-80);
    await TP.db.setMeta(WALLET_KEY, wallet);
    emit();
    return wallet;
  }

  async function addMoney(amount, note, meta = {}) {
    const value = Math.max(0, Math.round(Number(amount) || 0));
    if (!value) return getWallet();
    const wallet = await getWallet();
    wallet.balance += value;
    wallet.tx.push({ id: TP.util.uid('tx'), type: 'in', amount: value, note, meta, createdAt: Date.now() });
    return saveWallet(wallet);
  }

  async function spendMoney(amount, note, meta = {}) {
    const value = Math.max(0, Math.round(Number(amount) || 0));
    if (!value) return { ok: false, wallet: await getWallet(), reason: '金额无效' };
    const wallet = await getWallet();
    if (wallet.balance < value) return { ok: false, wallet, reason: '钱包余额不足' };
    wallet.balance -= value;
    wallet.tx.push({ id: TP.util.uid('tx'), type: 'out', amount: value, note, meta, createdAt: Date.now() });
    return { ok: true, wallet: await saveWallet(wallet) };
  }

  async function refundMoney(amount, note, meta = {}) {
    return addMoney(amount, note, { ...meta, refund: true });
  }

  async function getDelivery() {
    const saved = await TP.db.getMeta(DELIVERY_KEY, null).catch(() => null);
    return {
      runs: saved?.runs && typeof saved.runs === 'object' ? saved.runs : {},
      pending: Array.isArray(saved?.pending) ? saved.pending : []
    };
  }

  async function saveDelivery(state) {
    state.pending = (state.pending || []).slice(-120);
    await TP.db.setMeta(DELIVERY_KEY, state);
    return state;
  }

  async function getDeliveryEvents() {
    const rows = await TP.db.getMeta(DELIVERY_EVENTS_KEY, []).catch(() => []);
    return Array.isArray(rows) ? rows : [];
  }

  async function saveDeliveryEvents(rows) {
    await TP.db.setMeta(DELIVERY_EVENTS_KEY, (rows || []).slice(-30));
  }

  async function addDeliveryEvent(text) {
    const value = String(text || '').trim().slice(0, 80);
    if (!value) return null;
    const rows = await getDeliveryEvents();
    const item = { id: TP.util.uid('dev'), text: value, createdAt: Date.now() };
    rows.push(item);
    await saveDeliveryEvents(rows);
    return item;
  }

  async function removeDeliveryEvent(id) {
    const rows = (await getDeliveryEvents()).filter(item => item.id !== id);
    await saveDeliveryEvents(rows);
  }

  const FALLBACK_EVENTS = [
    '在路口等红灯，车筐里的餐盒还是热的。',
    '遇到一位很客气的顾客，给了五星好评。',
    '绕了两条街才找到单元门，敲门时刚好听到一句谢谢。',
    '下雨了，把外卖袋往怀里挪了挪。',
    '在电梯里遇到一只很安静的小狗。',
    '今天的单子比想象中多，骑车绕了半个城。',
    '在便利店买水时顺便歇了五分钟。',
    '最后一单送到时，天已经慢慢暗下来了。'
  ];

  // Advance active delivery runs by at most 8 hourly log entries. This is
  // driven by the existing minute ticker, never a per-character timer.
  async function resetDeliveryOnceForUpdate() {
    // One-time reset for the currently saved delivery runs/pending rewards.
    // The flag keeps this from wiping future days' legitimate state.
    const flag = 'deliveryReset20261212';
    if (await TP.db.getMeta(flag, false).catch(() => false)) return;
    const state = await getDelivery();
    state.runs = {};
    state.pending = [];
    await saveDelivery(state);
    await TP.db.setMeta(flag, true);
  }

  async function processDelivery() {
    const state = await getDelivery();
    const events = await getDeliveryEvents();
    const pool = events.length ? events.map(item => item.text) : FALLBACK_EVENTS;
    const now = Date.now();
    let changed = false;
    for (const [contactId, run] of Object.entries(state.runs)) {
      if (!run || run.status !== 'working') continue;
      if (!Array.isArray(run.logs)) run.logs = [];
      let guard = 0;
      while (now >= run.nextLogAt && run.logs.length < 8 && guard++ < 8) {
        const text = pool[TP.util.randomInt(0, pool.length - 1)] || FALLBACK_EVENTS[0];
        run.logs.push({ at: run.nextLogAt, text });
        run.nextLogAt += 60 * 60 * 1000;
        changed = true;
      }
      if (now >= run.endAt && run.status === 'working') {
        run.status = 'done';
        run.completedAt = now;
        state.pending.push({
          id: TP.util.uid('delivery'),
          contactId,
          contactName: run.contactName || '角色',
          date: run.date,
          amount: run.amount
        });
        changed = true;
      }
    }
    if (changed) await saveDelivery(state);
    return state;
  }

  async function pendingDelivery() {
    await processDelivery();
    const state = await getDelivery();
    const today = todayKey();
    return state.pending.filter(item => item.date < today);
  }

  async function pendingDeliveryTotal() {
    return (await pendingDelivery()).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  }

  async function startDelivery(contact) {
    const today = todayKey();
    const state = await processDelivery();
    const existing = state.runs[contact.id];
    if (existing?.status === 'working') return { ok: false, reason: 'TA 还在送外卖，8 小时后才能结束' };
    if (existing?.date === today) return { ok: false, reason: '今天已经跑过了' };
    const now = Date.now();
    const amount = TP.util.randomInt(10, 200);
    state.runs[contact.id] = {
      date: today,
      contactName: contact.userRemark || contact.name || '角色',
      startAt: now,
      endAt: now + 8 * 60 * 60 * 1000,
      nextLogAt: now + 60 * 60 * 1000,
      amount,
      status: 'working',
      logs: []
    };
    await saveDelivery(state);
    return { ok: true, endAt: state.runs[contact.id].endAt };
  }

  async function claimDelivery() {
    const pending = await pendingDelivery();
    const amount = pending.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    if (!amount) return 0;
    const state = await getDelivery();
    const oldIds = new Set(pending.map(item => item.id));
    state.pending = state.pending.filter(item => !oldIds.has(item.id));
    await saveDelivery(state);
    await addMoney(amount, '袋鼠外卖 · 昨日收益', { source: 'delivery' });
    return amount;
  }

  const SHOP_CATEGORIES = ['饮品', '甜点', '礼物', '娱乐', '数码', '居家'];
  const DEFAULT_PRODUCTS = [
    ['奶茶', 18, '一杯甜甜的奶茶', '饮品'], ['咖啡', 25, '今天也要清醒一点', '饮品'],
    ['小蛋糕', 38, '分给喜欢的人', '甜点'],
    ['花束', 66, '把春天带回家', '礼物'], ['项链', 399, '留一个靠近心口的位置', '礼物'],
    ['手写信', 10, '一笔一画写给你', '礼物'], ['星空投影', 129, '把夜空放进房间', '礼物'],
    ['电影票', 45, '一起看一场电影', '娱乐'], ['游戏卡', 100, '今晚一起打游戏', '娱乐'],
    ['一本书', 49, '慢慢读完', '娱乐'], ['旅行票', 520, '去很远的地方', '娱乐'],
    ['耳机', 199, '把世界调成静音', '数码'], ['拍立得', 899, '记录值得记住的日子', '数码'],
    ['抱枕', 59, '软软的靠着', '居家'], ['香薰', 79, '房间里淡淡的香气', '居家']
  ];

  async function getProducts() {
    let products = await TP.db.getMeta(SHOP_KEY, null).catch(() => null);
    if (!Array.isArray(products)) products = [];
    const seeded = await TP.db.getMeta(SHOP_SEED_KEY, false).catch(() => false);
    if (!seeded && !products.length) {
      products = DEFAULT_PRODUCTS.map(([name, price, desc, category], i) => ({
        id: `default_shop_${i}`, name, price, desc, category, icon: '✦', custom: false, createdAt: Date.now() + i
      }));
      await TP.db.setMeta(SHOP_KEY, products);
      await TP.db.setMeta(SHOP_SEED_KEY, true);
    }
    const byName = new Map(DEFAULT_PRODUCTS.map(([name, , , category]) => [name, category]));
    products = products.map(product => ({ ...product, category: product.category || byName.get(product.name) || '其他' }));
    return products;
  }

  async function addProduct(name, price, desc, category = '其他') {
    const products = await getProducts();
    const item = {
      id: TP.util.uid('shop'), name: String(name || '').trim().slice(0, 30),
      price: Math.max(1, Math.round(Number(price) || 1)),
      desc: String(desc || '').trim().slice(0, 80),
      category: SHOP_CATEGORIES.includes(category) ? category : '其他',
      icon: '✦', custom: true, createdAt: Date.now()
    };
    if (!item.name) return null;
    products.push(item);
    await TP.db.setMeta(SHOP_KEY, products);
    return item;
  }

  async function buyProduct(product) {
    if (!product) return false;
    const result = await spendMoney(product.price, `商店 · ${product.name}`, { source: 'shop', productId: product.id });
    if (!result.ok) {
      TP.ui.toast(result.reason || '余额不足', { type: 'error' });
      return false;
    }
    TP.ui.toast(`已购买「${product.name}」`, { type: 'success' });
    return true;
  }

  async function getGifts() {
    const rows = await TP.db.getMeta(GIFTS_KEY, []).catch(() => []);
    return Array.isArray(rows) ? rows : [];
  }

  async function saveGifts(rows) {
    await TP.db.setMeta(GIFTS_KEY, (rows || []).slice(-80));
  }

  async function queueGift(contact, product, from) {
    const rows = await getGifts();
    rows.push({
      id: TP.util.uid('gift'), contactId: contact.id,
      product: { name: product.name, price: product.price, desc: product.desc || '' },
      from, deliverAt: Date.now() + 5 * 60 * 60 * 1000, createdAt: Date.now()
    });
    await saveGifts(rows);
  }

  async function purchaseGift(product, contact) {
    const result = await spendMoney(product.price, `商店 · ${product.name} → ${contact.userRemark || contact.name}`, { source: 'shop', productId: product.id });
    if (!result.ok) {
      TP.ui.toast(result.reason || '余额不足', { type: 'error' });
      return false;
    }
    await queueGift(contact, product, 'user');
    if (TP.chatEngine?.addSystem) {
      await TP.chatEngine.addSystem(contact.id, `🎁 你购买了「${product.name}」送给 ${contact.userRemark || contact.name}，预计 5 小时后送达。`).catch(() => {});
    }
    TP.ui.toast(`已购买「${product.name}」，5 小时后送达`, { type: 'success' });
    return true;
  }

  async function processGifts() {
    const rows = await getGifts();
    const now = Date.now();
    let changed = false;
    for (const gift of rows) {
      if (gift.delivered || gift.deliverAt > now) continue;
      gift.delivered = true;
      gift.deliveredAt = now;
      changed = true;
      const contact = await TP.db.get('contacts', gift.contactId).catch(() => null);
      if (contact && TP.chatEngine?.addSystem) {
        const text = gift.from === 'user'
          ? `🎁 你送给 ${contact.userRemark || contact.name} 的「${gift.product.name}」已送达。`
          : `🎁 ${contact.userRemark || contact.name} 送给你的「${gift.product.name}」已送达。`;
        await TP.chatEngine.addSystem(contact.id, text).catch(() => {});
      }
    }
    if (changed) await saveGifts(rows);
    return changed;
  }

  async function maybeCharacterGift(contacts) {
    if (!TP.installed?.isInstalled?.('shop')) return false;
    const products = await getProducts();
    if (!products.length) return false;
    let changed = false;
    for (const contact of contacts || []) {
      const chance = Math.min(50, Math.max(10, Number(contact.behavior?.giftChance) || 10));
      if (Date.now() - (contact.lastGiftAt || 0) < 6 * 60 * 60 * 1000) continue;
      if (Math.random() * 100 >= chance) continue;
      const product = products[Math.floor(Math.random() * products.length)];
      await queueGift(contact, product, contact.id);
      contact.lastGiftAt = Date.now();
      await TP.db.put('contacts', contact);
      if (TP.chatEngine?.addSystem) {
        await TP.chatEngine.addSystem(contact.id, `🎁 ${contact.userRemark || contact.name} 给你买了一份「${product.name}」，预计 5 小时后送达。`).catch(() => {});
      }
      changed = true;
    }
    return changed;
  }

  async function maybeCharacterTransfer(contact) {
    if (!contact) return false;
    const chance = Math.min(50, Math.max(10, Number(contact.behavior?.transferChance) || 20));
    if (Date.now() - (contact.lastTransferAt || 0) < 6 * 60 * 60 * 1000) return false;
    if (Math.random() * 100 >= chance) return false;
    const amount = TP.util.randomInt(10, 10000);
    contact.lastTransferAt = Date.now();
    await TP.db.put('contacts', contact);
    const message = await TP.chatEngine?.sendRoleTransfer?.(contact.id, amount, '');
    return !!message;
  }

  TP.money = {
    WALLET_KEY, money, getWallet, addMoney, spendMoney, refundMoney,
    getDelivery, resetDeliveryOnceForUpdate, processDelivery, pendingDelivery, pendingDeliveryTotal, startDelivery, claimDelivery,
    getDeliveryEvents, addDeliveryEvent, removeDeliveryEvent,
    getProducts, addProduct, buyProduct, purchaseGift, processGifts, maybeCharacterGift,
    maybeCharacterTransfer, todayKey
  };

  TP.screens.delivery = {
    async render() {
      await resetDeliveryOnceForUpdate();
      await processDelivery();
      const [contacts, state, events, pending] = await Promise.all([
        TP.db.all('contacts'), getDelivery(), getDeliveryEvents(), pendingDeliveryTotal()
      ]);
      const today = todayKey();
      const now = Date.now();
      const html = `<div class="app-view money-app-view">
        ${TP.ui.navbar('袋鼠外卖', { back: true })}
        <div class="screen-scroll">
          <section class="money-hero delivery-hero">
            <span class="eyebrow">KANGAROO DELIVERY</span>
            <h2>让 TA 去跑 8 小时</h2>
            <p>每个角色每天可以跑一次外卖，工作 8 小时。期间每小时会从你写的事件概览里抽一条写进外卖日志，完成后的次日领取收益。</p>
            ${pending ? `<button class="btn btn-primary btn-block" id="claimDelivery">${TP.icon('gift', 16)} 领取昨日收益 ${money(pending)}</button>` : '<p class="form-hint">暂时没有待领取的收益。</p>'}
          </section>
          <section class="setting-group">
            <h2 class="group-title">今天谁去跑外卖 <small class="delivery-count">今日已选 ${contacts.filter(contact => state.runs[contact.id]?.date === today).length} / ${contacts.length}</small></h2>
            ${contacts.length ? `<div class="money-list">${contacts.map(contact => {
              const run = state.runs[contact.id];
              const working = run?.status === 'working';
              const finishedToday = run?.status === 'done' && run.date === today;
              const done = run?.date === today;
              const elapsed = working ? Math.min(8, Math.max(0, Math.ceil((now - run.startAt) / 3600000))) : (finishedToday ? 8 : 0);
              const remainMin = working ? Math.max(0, Math.ceil((run.endAt - now) / 60000)) : 0;
              const remainText = working
                ? (remainMin >= 60 ? `剩余 ${Math.floor(remainMin / 60)} 小时${remainMin % 60 ? ` ${remainMin % 60} 分` : ''}` : `剩余 ${remainMin} 分钟`)
                : done ? '今日已完成' : '去跑外卖';
              return `<div class="money-row">
                ${TP.ui.avatar(contact, 40)}
                <div class="money-row-main"><strong>${esc(contact.userRemark || contact.name || '角色')}</strong><small>${working ? `外卖中 · 已工作 ${elapsed}/8 小时` : finishedToday ? '今天已完成 8 小时，次日可领取' : done ? '今天已经跑过' : '今天还可以跑一次'}</small></div>
                ${working || finishedToday || (run && run.logs?.length) ? `<button class="text-action" data-delivery-log="${escAttr(contact.id)}">日志</button>` : ''}
                <button class="btn btn-secondary btn-sm delivery-run-btn" data-delivery-start="${escAttr(contact.id)}" ${done ? 'disabled' : ''} data-delivery-end="${working ? run.endAt : ''}">${remainText}</button>
              </div>`;
            }).join('')}</div>` : TP.ui.emptyState('users', '还没有角色', '先去添加一个角色吧。')}
          </section>
          <section class="setting-group">
            <h2 class="group-title">事件概览 <button class="text-action" id="addDeliveryEvent">${TP.icon('plus', 13)} 添加</button></h2>
            ${events.length ? `<div class="money-list">${events.map(item => `<div class="money-row delivery-event-row">
              <span class="delivery-event-dot"></span>
              <div class="money-row-main"><strong>${esc(item.text)}</strong></div>
              <button class="text-action danger-text" data-delete-delivery-event="${escAttr(item.id)}">删除</button>
            </div>`).join('')}</div>` : '<p class="form-hint">添加一些路上的小事，角色跑外卖时会随机抽到。</p>'}
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root, params, ctx) {
      const updateRemaining = () => {
        root.querySelectorAll('[data-delivery-end]').forEach(btn => {
          const end = Number(btn.dataset.deliveryEnd);
          if (!end) return;
          const remain = Math.max(0, Math.ceil((end - Date.now()) / 60000));
          btn.textContent = remain >= 60
            ? `剩余 ${Math.floor(remain / 60)} 小时${remain % 60 ? ` ${remain % 60} 分` : ''}`
            : remain > 0 ? `剩余 ${remain} 分钟` : '等待结算';
        });
      };
      const remainingTimer = setInterval(updateRemaining, 60000);
      if (ctx) ctx.onDestroy(() => clearInterval(remainingTimer));
      root.querySelector('#claimDelivery')?.addEventListener('click', async () => {
        const amount = await claimDelivery();
        if (amount) TP.ui.toast(`已领取 ${money(amount)}`, { type: 'success' });
        TP.router.refresh();
      });
      root.querySelectorAll('[data-delivery-start]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const contact = await TP.db.get('contacts', btn.dataset.deliveryStart);
          if (!contact) return;
          const result = await startDelivery(contact);
          if (!result.ok) { TP.ui.toast(result.reason || '暂时不能跑外卖', { type: 'error' }); return; }
          TP.ui.toast(`${contact.userRemark || contact.name} 开始跑外卖，8 小时后结束`, { type: 'success' });
          TP.router.refresh();
        });
      });
      root.querySelectorAll('[data-delivery-log]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const state = await getDelivery();
          const run = state.runs[btn.dataset.deliveryLog];
          const contact = await TP.db.get('contacts', btn.dataset.deliveryLog);
          if (!run || !contact) return;
          const logs = run.logs || [];
          TP.ui.sheet({
            title: `${contact.userRemark || contact.name || '角色'} 的外卖日志`,
            body: `<div class="delivery-log-list">${logs.length ? logs.map((log, index) => `<div class="delivery-log-row"><span>第 ${index + 1} 小时</span><p>${esc(log.text)}</p><small>${new Date(log.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}</small></div>`).join('') : '<p class="form-hint">还没有产生外卖日志，工作满一小时后会更新。</p>'}</div>`,
            footer: `<button class="btn btn-primary btn-block" data-close-modal>知道了</button>`
          });
        });
      });
      root.querySelector('#addDeliveryEvent')?.addEventListener('click', () => {
        const handle = TP.ui.sheet({
          title: '添加事件概览',
          body: `<div class="form-stack"><label class="field"><span>事件</span><textarea id="deliveryEventText" rows="3" maxlength="80" placeholder="例如：在路口等红灯，车筐里的餐还是热的。"></textarea></label></div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveDeliveryEvent">添加</button>`
        });
        handle.card.querySelector('#saveDeliveryEvent').addEventListener('click', async () => {
          const text = handle.card.querySelector('#deliveryEventText').value;
          if (!text.trim()) { TP.ui.toast('请填写事件', { type: 'error' }); return; }
          await addDeliveryEvent(text);
          handle.close();
          TP.router.refresh();
        });
      });
      root.querySelectorAll('[data-delete-delivery-event]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await removeDeliveryEvent(btn.dataset.deleteDeliveryEvent);
          TP.router.refresh();
        });
      });
      setTimeout(async () => {
        const amount = await pendingDeliveryTotal();
        if (!amount) return;
        const ok = await TP.ui.dialog({
          title: '袋鼠外卖 · 昨日收益',
          message: `昨天有角色完成了外卖，共赚到 ${money(amount)}。现在领取到钱包吗？`,
          confirmText: '领取收益', cancelText: '稍后'
        });
        if (ok) {
          await claimDelivery();
          TP.ui.toast(`已领取 ${money(amount)}`, { type: 'success' });
          TP.router.refresh();
        }
      }, 500);
    }
  };

  TP.screens.wallet = {
    async render() {
      const wallet = await getWallet();
      const transactions = wallet.tx.slice().reverse();
      const income = wallet.tx.filter(tx => tx.type === 'in').reduce((sum, tx) => sum + tx.amount, 0);
      const outgo = wallet.tx.filter(tx => tx.type === 'out').reduce((sum, tx) => sum + tx.amount, 0);
      const groups = new Map();
      transactions.forEach(tx => {
        const date = new Date(tx.createdAt);
        const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
        if (!groups.has(key)) groups.set(key, { label: `${date.getMonth() + 1} 月 ${date.getDate()} 日`, rows: [] });
        groups.get(key).rows.push(tx);
      });
      return {
        html: `<div class="app-view money-app-view alipay-wallet-view">
          ${TP.ui.navbar('钱包', { back: true })}
          <div class="screen-scroll">
            <section class="alipay-wallet-card">
              <div class="alipay-card-head"><span>我的钱包</span><small>ALIPAY STYLE</small></div>
              <span class="alipay-asset-label">总资产（元）</span>
              <strong class="alipay-balance">${money(wallet.balance)}</strong>
              <div class="alipay-card-foot"><span>银行卡 · 本机钱包</span><button class="alipay-shop-btn" id="walletToShop">${TP.icon('store', 14)} 去商店</button></div>
            </section>
            <section class="alipay-ledger">
              <header class="alipay-ledger-head"><h2>收支明细</h2><div><span class="money-in">收入 ${money(income)}</span><span class="money-out">支出 ${money(outgo)}</span></div></header>
              ${groups.size ? [...groups.entries()].map(([key, group]) => `<div class="alipay-day"><h3>${esc(group.label)}</h3>${group.rows.map(tx => `<div class="alipay-tx">
                <span class="tx-icon ${tx.type === 'in' ? 'in' : 'out'}">${tx.type === 'in' ? '+' : '−'}</span>
                <div class="alipay-tx-copy"><strong>${esc(tx.note || '钱包变动')}</strong><small>${new Date(tx.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}</small></div>
                <b class="${tx.type === 'in' ? 'money-in' : 'money-out'}">${tx.type === 'in' ? '+' : '−'}${money(tx.amount)}</b>
              </div>`).join('')}</div>`).join('') : TP.ui.emptyState('wallet', '钱包还是空的', '去跑外卖、收缴私房钱，或等角色给你转账。')}
            </section>
            <div class="settings-bottom-space"></div>
          </div>
        </div>`
      };
    },
    mount(root) {
      root.querySelector('#walletToShop')?.addEventListener('click', () => TP.router.go({ name: 'shop', params: {} }));
    }
  };

  TP.screens.shop = {
    async render() {
      const [products, wallet] = await Promise.all([getProducts(), getWallet()]);
      const categoryOrder = [...SHOP_CATEGORIES, '其他'];
      const grouped = new Map(categoryOrder.map(category => [category, []]));
      products.forEach(product => {
        const category = categoryOrder.includes(product.category) ? product.category : '其他';
        grouped.get(category).push(product);
      });
      return {
        html: `<div class="app-view money-app-view">
          ${TP.ui.navbar('商店', { back: true, right: `<button class="nav-text-btn" id="addShopProduct">${TP.icon('plus', 16)} 自定义</button>` })}
          <div class="screen-scroll">
            <section class="shop-hero">
              <span class="eyebrow">TART STORE</span>
              <h2>用钱包买一点喜欢</h2>
              <p>当前余额 <strong>${money(wallet.balance)}</strong>。商品会保存在本机，可自己添加。</p>
            </section>
            ${categoryOrder.map(category => {
              const list = grouped.get(category);
              if (!list.length) return '';
              return `<section class="shop-category"><h3 class="shop-category-title">${esc(category)} <small>${list.length}</small></h3><div class="shop-grid">${list.map(product => `<article class="shop-item">
                <div class="shop-item-icon">${TP.icon('gift', 22)}</div>
                <strong>${esc(product.name)}</strong><small>${esc(product.desc || '')}</small>
                <div class="shop-item-foot"><b>${money(product.price)}</b><button class="btn btn-primary btn-sm" data-buy-product="${escAttr(product.id)}">购买</button></div>
              </article>`).join('')}</div></section>`;
            }).join('')}
            <div class="settings-bottom-space"></div>
          </div>
        </div>`
      };
    },
    mount(root) {
      root.querySelector('#addShopProduct')?.addEventListener('click', () => {
        const handle = TP.ui.sheet({
          title: '自定义商品',
          body: `<div class="form-stack">
            <label class="field"><span>商品名称</span><input id="shopName" maxlength="30" placeholder="想买点什么"></label>
            <label class="field"><span>分类</span><select id="shopCategory">${[...SHOP_CATEGORIES, '其他'].map(category => `<option value="${category}">${category}</option>`).join('')}</select></label>
            <label class="field"><span>价格</span><input id="shopPrice" type="number" min="1" max="999999" value="20"></label>
            <label class="field"><span>描述</span><input id="shopDesc" maxlength="80" placeholder="可选"></label>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveShopProduct">添加</button>`
        });
        handle.card.querySelector('#saveShopProduct').addEventListener('click', async () => {
          const name = handle.card.querySelector('#shopName').value.trim();
          const price = Number(handle.card.querySelector('#shopPrice').value);
          if (!name) { TP.ui.toast('请填写商品名称', { type: 'error' }); return; }
          const item = await addProduct(name, price, handle.card.querySelector('#shopDesc').value, handle.card.querySelector('#shopCategory').value);
          if (!item) { TP.ui.toast('添加失败', { type: 'error' }); return; }
          handle.close();
          TP.ui.toast('商品已添加', { type: 'success' });
          TP.router.refresh();
        });
      });
      root.querySelectorAll('[data-buy-product]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const products = await getProducts();
          const product = products.find(item => item.id === btn.dataset.buyProduct);
          if (!product) return;
          const contacts = await TP.db.all('contacts').catch(() => []);
          if (!contacts.length) { TP.ui.toast('还没有可以送礼的角色', { type: 'error' }); return; }
          const handle = TP.ui.sheet({
            title: `购买「${product.name}」`,
            subtitle: `价格 ${money(product.price)}，购买后 5 小时送达。`,
            body: `<div class="form-stack"><label class="field"><span>送给谁</span><select id="giftContact">${contacts.map(c => `<option value="${escAttr(c.id)}">${esc(c.userRemark || c.name)}</option>`).join('')}</select></label></div>`,
            footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="confirmGift">购买并送出</button>`
          });
          handle.card.querySelector('#confirmGift').addEventListener('click', async () => {
            const contact = await TP.db.get('contacts', handle.card.querySelector('#giftContact').value);
            if (!contact) return;
            if (await purchaseGift(product, contact)) {
              handle.close();
              TP.router.refresh();
            }
          });
        });
      });
    }
  };
})();
