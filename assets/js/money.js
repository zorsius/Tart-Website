(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  const WALLET_KEY = 'wallet';
  const DELIVERY_KEY = 'delivery';
  const SHOP_KEY = 'shopProducts';
  const SHOP_SEED_KEY = 'shopSeeded';
  const GIFTS_KEY = 'gifts';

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

  async function pendingDelivery() {
    const state = await getDelivery();
    const today = todayKey();
    return state.pending.filter(item => item.date < today);
  }

  async function pendingDeliveryTotal() {
    return (await pendingDelivery()).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  }

  async function startDelivery(contact) {
    const today = todayKey();
    const state = await getDelivery();
    if (state.runs[contact.id]?.date === today) return { ok: false, reason: '今天已经跑过了' };
    const amount = TP.util.randomInt(10, 200);
    state.runs[contact.id] = { date: today, amount, at: Date.now() };
    state.pending.push({
      id: TP.util.uid('delivery'),
      contactId: contact.id,
      contactName: contact.userRemark || contact.name || '角色',
      date: today,
      amount
    });
    await saveDelivery(state);
    return { ok: true, amount };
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

  const DEFAULT_PRODUCTS = [
    ['奶茶', 18, '一杯甜甜的奶茶'], ['咖啡', 25, '今天也要清醒一点'], ['小蛋糕', 38, '分给喜欢的人'],
    ['花束', 66, '把春天带回家'], ['电影票', 45, '一起看一场电影'], ['抱枕', 59, '软软的靠着'],
    ['耳机', 199, '把世界调成静音'], ['拍立得', 899, '记录值得记住的日子'], ['旅行票', 520, '去很远的地方'],
    ['项链', 399, '留一个靠近心口的位置'], ['游戏卡', 100, '今晚一起打游戏'], ['一本书', 49, '慢慢读完'],
    ['香薰', 79, '房间里淡淡的香气'], ['手写信', 10, '一笔一画写给你'], ['星空投影', 129, '把夜空放进房间']
  ];

  async function getProducts() {
    let products = await TP.db.getMeta(SHOP_KEY, null).catch(() => null);
    if (!Array.isArray(products)) products = [];
    const seeded = await TP.db.getMeta(SHOP_SEED_KEY, false).catch(() => false);
    if (!seeded && !products.length) {
      products = DEFAULT_PRODUCTS.map(([name, price, desc], i) => ({
        id: `default_shop_${i}`, name, price, desc, icon: '✦', custom: false, createdAt: Date.now() + i
      }));
      await TP.db.setMeta(SHOP_KEY, products);
      await TP.db.setMeta(SHOP_SEED_KEY, true);
    }
    return products;
  }

  async function addProduct(name, price, desc) {
    const products = await getProducts();
    const item = {
      id: TP.util.uid('shop'), name: String(name || '').trim().slice(0, 30),
      price: Math.max(1, Math.round(Number(price) || 1)),
      desc: String(desc || '').trim().slice(0, 80),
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
    await addMoney(amount, `${contact.userRemark || contact.name} 的转账`, { source: 'transfer', contactId: contact.id });
    if (TP.chatEngine?.addSystem) {
      await TP.chatEngine.addSystem(contact.id, `💸 ${contact.userRemark || contact.name} 向你转账 ${money(amount)}，已存入钱包。`).catch(() => {});
    }
    return true;
  }

  TP.money = {
    WALLET_KEY, money, getWallet, addMoney, spendMoney, refundMoney,
    getDelivery, pendingDelivery, pendingDeliveryTotal, startDelivery, claimDelivery,
    getProducts, addProduct, buyProduct, purchaseGift, processGifts, maybeCharacterGift,
    maybeCharacterTransfer, todayKey
  };

  TP.screens.delivery = {
    async render() {
      const [contacts, state, pending] = await Promise.all([TP.db.all('contacts'), getDelivery(), pendingDeliveryTotal()]);
      const today = todayKey();
      const html = `<div class="app-view money-app-view">
        ${TP.ui.navbar('袋鼠外卖', { back: true })}
        <div class="screen-scroll">
          <section class="money-hero delivery-hero">
            <span class="eyebrow">KANGAROO DELIVERY</span>
            <h2>让 TA 去跑一单</h2>
            <p>每个角色每天可以跑一次外卖，第二天进入这里领取收益。收益会进入钱包。</p>
            ${pending ? `<button class="btn btn-primary btn-block" id="claimDelivery">${TP.icon('gift', 16)} 领取昨日收益 ${money(pending)}</button>` : '<p class="form-hint">昨天没有待领取的收益。</p>'}
          </section>
          <section class="setting-group">
            <h2 class="group-title">今天谁去跑外卖</h2>
            ${contacts.length ? `<div class="money-list">${contacts.map(contact => {
              const run = state.runs[contact.id];
              const done = run?.date === today;
              return `<div class="money-row">
                ${TP.ui.avatar(contact, 40)}
                <div class="money-row-main"><strong>${esc(contact.userRemark || contact.name || '角色')}</strong><small>${done ? `今天已跑 · ${money(run.amount)}` : '今天还可以跑一次'}</small></div>
                <button class="btn btn-secondary btn-sm" data-delivery-start="${escAttr(contact.id)}" ${done ? 'disabled' : ''}>${done ? '已跑' : '去跑外卖'}</button>
              </div>`;
            }).join('')}</div>` : TP.ui.emptyState('users', '还没有角色', '先去添加一个角色吧。')}
          </section>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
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
          TP.ui.toast(`${contact.userRemark || contact.name} 跑完了一单，收益明天领取`, { type: 'success' });
          TP.router.refresh();
        });
      });
      setTimeout(async () => {
        const amount = await pendingDeliveryTotal();
        if (!amount) return;
        const ok = await TP.ui.dialog({
          title: '袋鼠外卖 · 昨日收益',
          message: `昨天有角色跑完了外卖，共赚到 ${money(amount)}。现在领取到钱包吗？`,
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
      return {
        html: `<div class="app-view money-app-view">
          ${TP.ui.navbar('钱包', { back: true })}
          <div class="screen-scroll">
            <section class="wallet-hero">
              <span class="eyebrow">MY WALLET</span>
              <strong class="wallet-balance">${money(wallet.balance)}</strong>
              <p>收缴的私房钱、跑外卖收益和收到的转账都会存进这里。</p>
              <div class="wallet-actions"><button class="btn btn-secondary btn-sm" id="walletToShop">${TP.icon('store', 15)} 去商店</button></div>
            </section>
            <section class="setting-group">
              <h2 class="group-title">收支记录</h2>
              ${wallet.tx.length ? `<div class="money-list">${wallet.tx.slice().reverse().map(tx => `<div class="money-row wallet-tx">
                <span class="tx-icon ${tx.type === 'in' ? 'in' : 'out'}">${tx.type === 'in' ? '+' : '−'}</span>
                <div class="money-row-main"><strong>${esc(tx.note || '钱包变动')}</strong><small>${new Date(tx.createdAt).toLocaleString('zh-CN', { hour12: false })}</small></div>
                <b class="${tx.type === 'in' ? 'money-in' : 'money-out'}">${tx.type === 'in' ? '+' : '−'}${money(tx.amount)}</b>
              </div>`).join('')}</div>` : TP.ui.emptyState('wallet', '钱包还是空的', '去跑外卖、收缴私房钱，或等角色给你转账。')}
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
      return {
        html: `<div class="app-view money-app-view">
          ${TP.ui.navbar('商店', { back: true, right: `<button class="nav-text-btn" id="addShopProduct">${TP.icon('plus', 16)} 自定义</button>` })}
          <div class="screen-scroll">
            <section class="shop-hero">
              <span class="eyebrow">TART STORE</span>
              <h2>用钱包买一点喜欢</h2>
              <p>当前余额 <strong>${money(wallet.balance)}</strong>。商品会保存在本机，可自己添加。</p>
            </section>
            <section class="setting-group">
              <h2 class="group-title">商品</h2>
              <div class="shop-grid">${products.map(product => `<article class="shop-item">
                <div class="shop-item-icon">${TP.icon('gift', 22)}</div>
                <strong>${esc(product.name)}</strong><small>${esc(product.desc || '')}</small>
                <div class="shop-item-foot"><b>${money(product.price)}</b><button class="btn btn-primary btn-sm" data-buy-product="${escAttr(product.id)}">购买</button></div>
              </article>`).join('')}</div>
            </section>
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
            <label class="field"><span>价格</span><input id="shopPrice" type="number" min="1" max="999999" value="20"></label>
            <label class="field"><span>描述</span><input id="shopDesc" maxlength="80" placeholder="可选"></label>
          </div>`,
          footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveShopProduct">添加</button>`
        });
        handle.card.querySelector('#saveShopProduct').addEventListener('click', async () => {
          const name = handle.card.querySelector('#shopName').value.trim();
          const price = Number(handle.card.querySelector('#shopPrice').value);
          if (!name) { TP.ui.toast('请填写商品名称', { type: 'error' }); return; }
          const item = await addProduct(name, price, handle.card.querySelector('#shopDesc').value);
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
