(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  const details = {
    mail: { rating: '4.9', size: '2.1 MB', features: ['给任意角色写一封长信', '角色会在寄出后写来回信', '收藏、搜索与本地保存'] },
    music: { rating: '4.8', size: '3.4 MB', features: ['导入本地 MP3 / WAV / M4A', '自动读取歌曲信息', '邀请角色一起听', '随机播放与单曲循环'] },
    whitenoise: { rating: '4.9', size: '0.2 MB', features: ['从手机导入本地 MP3', '文件只保存在本机', '15 / 30 / 60 / 90 分钟定时关闭', '音乐悬浮栏快捷开关'] },
    delivery: { rating: '4.8', size: '0.1 MB', features: ['每个角色每天一次跑外卖', '第二天自动提醒领取收益', '随机 10～200 元', '收益存入钱包'] },
    wallet: { rating: '5.0', size: '0.1 MB', features: ['查看钱包总余额', '私房钱与外卖收益', '收支记录本地保存'] },
    shop: { rating: '4.8', size: '0.2 MB', features: ['15 个初始商品', '用钱包余额购买', '支持自定义商品', '商品数据只保存在本机'] },
    divination: { rating: '4.9', size: '1.8 MB', features: ['22 张大牌塔罗', '36 张雷诺曼', '单张与三张牌阵', '保存每一次占卜记录'] },
    calendar: { rating: '4.9', size: '620 KB', features: ['选择在一起的第一天', '倒数日每天自动计算', '与主屏幕组件同步'] },
    cards: { rating: '4.7', size: '1.2 MB', features: ['公用与角色专属字卡库', '文字 / 表情包 / 头像 / 拍一拍 / emoji / 备注', '头像支持相册与本地 jpg / png', '分组与批量导入表情包'] },
    weibo: { rating: '4.6', size: '1.5 MB', features: ['仿微博论坛', '角色字卡发言与网友动态', '角色主页与用户主页'] },
    contacts: { rating: '5.0', size: '2.6 MB', features: ['聊天 / 加好友 / 朋友圈', '语音通话与视频通话', '字卡行为与朋友圈概率'] },
    characters: { rating: '4.9', size: '920 KB', features: ['六项角色档案', '头像与关系设置', '数据用于聊天与论坛'] },
    photos: { rating: '4.7', size: '1.0 MB', features: ['本地相册', '收藏与设为壁纸', '照片只在设备保存'] },
    settings: { rating: '5.0', size: '1.2 MB', features: ['底部软件栏与图标材质', '锁屏与自定义背景', '功能概览与 AI 设置', '数据备份'] },
    guide: { rating: '5.0', size: '520 KB', features: ['快速了解全部功能', '隐私与数据说明'] }
  };

  const featuredKey = 'mail';

  function actionHTML(key, installed, { large = false } = {}) {
    if (installed) {
      return `<button class="store-open-btn ${large ? 'large' : ''}" data-open-store-app="${escAttr(key)}">打开</button>`;
    }
    return `<button class="store-open-btn install ${large ? 'large' : ''}" data-install-store-app="${escAttr(key)}">安装</button>`;
  }

  async function installApp(key) {
    const app = TP.apps[key];
    if (!app) return;
    await TP.installed.setInstalled(key, true);
    TP.ui.toast(`${app.name} 已安装到主屏幕`, { type: 'success' });
    TP.router.refresh();
  }

  async function uninstallApp(key) {
    const app = TP.apps[key];
    if (!app) return;
    if (TP.installed.protectedApps.has(key)) {
      TP.ui.toast('系统应用不能卸载', { type: 'error' });
      return;
    }
    const ok = await TP.ui.dialog({
      title: `卸载「${app.name}」？`,
      message: '应用会从主屏幕移除，数据会保留。之后可以在这里重新安装。',
      confirmText: '卸载',
      danger: true
    });
    if (!ok) return;
    await TP.installed.setInstalled(key, false);
    TP.ui.toast(`${app.name} 已卸载`, { type: 'success' });
    TP.router.refresh();
  }

  TP.screens.store = {
    async render() {
      const apps = Object.entries(TP.apps).filter(([key]) => key !== 'store');
      const featured = TP.apps[featuredKey];
      const installedCount = apps.filter(([key]) => TP.installed.isInstalled(key)).length;
      const featuredInstalled = TP.installed.isInstalled(featuredKey);
      const categories = ['全部', '社交', '灵感', '生活', '系统'];
      const html = `<div class="app-view store-view">
        ${TP.ui.navbar('App Store', {
          back: true,
          right: `<button class="nav-text-btn" id="storeSearchBtn">${TP.icon('search', 18)}</button>`
        })}
        <div class="screen-scroll store-scroll">
          <section class="store-hero">
            <div class="store-hero-stars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
            <span class="store-hero-eyebrow">${TP.icon('sparkles', 14)} EDITOR'S PICK · 本周推荐</span>
            <div class="store-feature">
              ${TP.ui.appIconHTML(featured, 76)}
              <div class="store-feature-copy">
                <span class="eyebrow">TART MAIL</span>
                <h1>把想说的话<br>交给一封慢信</h1>
                <p>${esc(featured.desc)}</p>
              </div>
            </div>
            <div class="store-hero-bottom">
              <span>${featuredInstalled ? '写给某个人的长信，等一封温柔的回音。' : '这封慢信还在你的 App Store 里。'}</span>
              ${actionHTML(featuredKey, featuredInstalled, { large: true })}
            </div>
          </section>

          <div class="store-search-wrap" id="storeSearchWrap" hidden>
            <div class="contacts-search">${TP.icon('search', 17)}<input id="storeSearch" placeholder="搜索应用" autocomplete="off"></div>
          </div>

          <div class="store-category-row" id="storeCategories">
            ${categories.map((c, i) => `<button class="${i === 0 ? 'active' : ''}" data-store-category="${c}">${c}</button>`).join('')}
          </div>

          <section class="store-section">
            <div class="store-section-head"><div><span class="eyebrow">MADE FOR YOUR WORLD</span><h2>全部应用</h2></div><span>${installedCount} / ${apps.length} 已安装</span></div>
            <div class="store-app-grid" id="storeAppGrid">
              ${apps.map(([key, app]) => {
                const detail = details[key] || { rating: '4.8' };
                const installed = TP.installed.isInstalled(key);
                const protectedApp = TP.installed.protectedApps.has(key);
                return `<article class="store-app-card ${installed ? '' : 'not-installed'}" data-store-app="${key}" data-category="${escAttr(app.category)}" data-search="${escAttr((app.name + ' ' + app.desc).toLowerCase())}">
                  <div class="store-app-top">
                    ${TP.ui.appIconHTML(app, 58)}
                    <div class="store-app-title"><strong>${esc(app.name)}</strong><span>${esc(app.category)} · ★ ${detail.rating}</span></div>
                    ${actionHTML(key, installed)}
                  </div>
                  <p>${esc(app.desc)}</p>
                  <div class="store-app-meta">
                    <span>${TP.icon(installed ? 'check' : 'download', 12)} ${installed ? (protectedApp ? '系统应用' : '已安装') : '未安装'}</span>
                    <div class="store-app-meta-actions">
                      <button data-app-detail="${escAttr(key)}">详情</button>
                      ${installed && !protectedApp ? `<button class="store-uninstall" data-uninstall-store-app="${escAttr(key)}">卸载</button>` : ''}
                    </div>
                  </div>
                </article>`;
              }).join('')}
            </div>
            <div class="store-empty-search" id="storeEmptySearch" hidden>${TP.icon('search', 24)}<p>没有找到匹配的应用</p></div>
          </section>
          <p class="store-foot">TART APP STORE · 软件可以随时安装或卸载，数据会保留</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      root.querySelectorAll('[data-open-store-app]').forEach(btn => {
        btn.addEventListener('click', () => TP.launch(btn.dataset.openStoreApp));
      });
      root.querySelectorAll('[data-install-store-app]').forEach(btn => {
        btn.addEventListener('click', () => installApp(btn.dataset.installStoreApp));
      });
      root.querySelectorAll('[data-uninstall-store-app]').forEach(btn => {
        btn.addEventListener('click', () => uninstallApp(btn.dataset.uninstallStoreApp));
      });
      root.querySelectorAll('[data-app-detail]').forEach(btn => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.appDetail;
          const app = TP.apps[key];
          const detail = details[key] || { rating: '4.8', size: '—', features: [] };
          const installed = TP.installed.isInstalled(key);
          const protectedApp = TP.installed.protectedApps.has(key);
          const handle = TP.ui.sheet({
            title: app.name,
            subtitle: app.category,
            body: `<div class="store-detail">
              <div class="store-detail-head">${TP.ui.appIconHTML(app, 72)}<div><strong>${esc(app.name)}</strong><span>★ ${detail.rating} · ${detail.size}</span><span class="store-detail-state">${installed ? (protectedApp ? '系统应用' : '已安装') : '未安装'}</span></div></div>
              <p class="store-detail-desc">${esc(app.desc)}</p>
              <div class="store-detail-features">${(detail.features || []).map(f => `<div>${TP.icon('check', 15)}<span>${esc(f)}</span></div>`).join('')}</div>
              <div class="store-detail-privacy">${TP.icon('shield', 16)} 数据仅保存在本机，不上传云端</div>
            </div>`,
            footer: installed
              ? `<button class="btn btn-ghost btn-block" data-close-modal>关闭</button><button class="btn btn-primary" id="detailOpen">打开</button>${protectedApp ? '' : '<button class="btn btn-ghost danger-text" id="detailUninstall">卸载</button>'}`
              : `<button class="btn btn-ghost btn-block" data-close-modal>关闭</button><button class="btn btn-primary" id="detailInstall">安装</button>`
          });
          handle.card.querySelector('#detailOpen')?.addEventListener('click', () => { handle.close(); TP.launch(key); });
          handle.card.querySelector('#detailInstall')?.addEventListener('click', () => { handle.close(); installApp(key); });
          handle.card.querySelector('#detailUninstall')?.addEventListener('click', () => { handle.close(); uninstallApp(key); });
        });
      });
      root.querySelector('#storeSearchBtn').addEventListener('click', () => {
        const wrap = root.querySelector('#storeSearchWrap');
        wrap.hidden = !wrap.hidden;
        if (!wrap.hidden) root.querySelector('#storeSearch').focus();
        else {
          root.querySelector('#storeSearch').value = '';
          filterApps();
        }
      });
      let activeCategory = '全部';
      let query = '';
      const filterApps = () => {
        let count = 0;
        root.querySelectorAll('[data-store-app]').forEach(card => {
          const cat = card.dataset.category;
          const catOk = activeCategory === '全部' || cat === activeCategory;
          const queryOk = !query || card.dataset.search.includes(query);
          card.hidden = !(catOk && queryOk);
          if (!card.hidden) count++;
        });
        root.querySelector('#storeEmptySearch').hidden = count > 0;
      };
      root.querySelectorAll('[data-store-category]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeCategory = btn.dataset.storeCategory;
          root.querySelectorAll('[data-store-category]').forEach(b => b.classList.toggle('active', b === btn));
          filterApps();
        });
      });
      root.querySelector('#storeSearch').addEventListener('input', (e) => {
        query = e.target.value.trim().toLowerCase();
        filterApps();
      });
    }
  };
})();
