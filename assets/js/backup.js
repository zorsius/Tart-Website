(function () {
  const TP = window.TP;
  const { uid } = TP.util;

  const CATEGORIES = [
    { key: 'profile', label: '角色与基础设置', desc: '角色档案、群聊、网友、世界书、锁屏与设置', stores: ['contacts', 'groups', 'netizens', 'worldbook', 'locks'] },
    { key: 'cards', label: '字卡与卡组', desc: '字卡、表情包图片、拍一拍、emoji、备注与分组', stores: ['cards', 'cardGroups'] },
    { key: 'chat', label: '聊天与互动记录', desc: '聊天文字、朋友圈、信件、论坛和占卜文字', stores: ['messages', 'moments', 'letters', 'weibo', 'divinations'] }
  ];

  function isDataString(value) {
    return typeof value === 'string' && (value.length > 4000 || value.startsWith('data:') || value.startsWith('blob:'));
  }

  function stripText(value, depth = 0) {
    if (depth > 10 || value == null) return value;
    if (typeof value === 'string') return isDataString(value) ? '' : value;
    if (Array.isArray(value)) return value.filter(v => !isDataString(v)).map(v => stripText(v, depth + 1));
    if (typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (isDataString(v)) continue;
        out[k] = stripText(v, depth + 1);
      }
      return out;
    }
    return value;
  }

  function todayStamp() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function categoryChecks() {
    return CATEGORIES.map(c => `<label class="check-row"><input type="checkbox" id="cat_${c.key}" checked><span><strong>${c.label}</strong><small>${c.desc}</small></span></label>`).join('');
  }

  function cleanTextRow(row) {
    const cleaned = stripText(row);
    if (cleaned && cleaned.type === 'image' && !cleaned.imageUrl) {
      cleaned.type = 'text';
      cleaned.text = cleaned.text || '[图片已省略]';
    }
    if (cleaned && cleaned.type === 'sticker' && !cleaned.stickerUrl) {
      cleaned.type = 'text';
      cleaned.text = cleaned.stickerEmoji || cleaned.text || '[表情已省略]';
    }
    if (cleaned && (cleaned.kind === 'sticker' || cleaned.kind === 'avatar') && !cleaned.dataUrl) {
      cleaned.kind = 'text';
      cleaned.front = cleaned.front || cleaned.name || '';
      cleaned.back = cleaned.back || '';
    }
    return cleaned;
  }

  async function buildCategoryPayload(category) {
    const data = {};
    for (const store of category.stores) {
      const rows = await TP.db.all(store);
      if (category.key === 'cards') {
        // Card backup intentionally supports text and pat only. Other kinds
        // (stickers/avatars/emoji/notes) are not exported.
        const allowed = new Set(['text', 'pat']);
        data[store] = rows
          .filter(row => allowed.has(row.kind || 'text'))
          .map(row => cleanTextRow(row));
      } else {
        data[store] = rows.map(row => cleanTextRow(row));
      }
    }
    if (category.key === 'profile') {
      const settings = stripText(JSON.parse(JSON.stringify(TP.settings)));
      if (settings.api) settings.api = { ...settings.api, apiKey: '' };
      data.settings = settings;
    }
    return {
      app: 'TartPhone', version: 2, format: 'text-json',
      category: category.key, categoryLabel: category.label,
      exportedAt: new Date().toISOString(), data
    };
  }

  function downloadTextFile(text, filename) {
    TP.files.downloadBlob(new Blob([text], { type: 'application/json' }), filename);
  }

  function openExportSheet() {
    const handle = TP.ui.sheet({
      title: '导出文字备份',
      subtitle: '字卡与卡组会包含表情包图片；音乐、相册照片和壁纸不会导出。',
      body: `<div class="form-stack">
        <div class="backup-category-list">${categoryChecks()}</div>
        <label class="check-row"><input type="checkbox" id="exportFolder"><span><strong>保存为文件夹（支持时）</strong><small>电脑 Chrome / Edge 会生成文件夹，每个分类一个 JSON；手机则生成单个 JSON 文本文件。</small></span></label>
        <p class="form-hint">${TP.icon('shield', 13)} 相册照片、壁纸、MP3 不会写入备份；字卡表情包图片会保留。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="doTextExport">导出</button>`
    });
    handle.card.querySelector('#doTextExport').addEventListener('click', async (e) => {
      const cats = CATEGORIES.filter(c => handle.card.querySelector(`#cat_${c.key}`).checked);
      if (!cats.length) { TP.ui.toast('请至少选择一个分类', { type: 'error' }); return; }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '正在整理…';
      try {
        const payloads = [];
        for (const cat of cats) payloads.push(await buildCategoryPayload(cat));
        const stamp = todayStamp();
        if (handle.card.querySelector('#exportFolder').checked && typeof window.showDirectoryPicker === 'function') {
          try {
            const parent = await window.showDirectoryPicker({ mode: 'readwrite' });
            const dir = await parent.getDirectoryHandle(`Tart备份-${stamp}`, { create: true });
            for (const payload of payloads) {
              const fh = await dir.getFileHandle(`${payload.categoryLabel}.json`, { create: true });
              const writable = await fh.createWritable();
              await writable.write(JSON.stringify(payload, null, 2));
              await writable.close();
            }
            handle.close();
            TP.ui.toast('已导出到文件夹', { type: 'success' });
            return;
          } catch (_) { /* 回退单文件 */ }
        }
        const merged = {
          app: 'TartPhone', version: 2, format: 'text-json',
          exportedAt: new Date().toISOString(),
          categories: Object.fromEntries(cats.map(c => [c.key, true])),
          data: Object.assign({}, ...payloads.map(p => p.data))
        };
        downloadTextFile(JSON.stringify(merged, null, 2), `Tart文字备份-${stamp}.txt`);
        handle.close();
        TP.ui.toast('已导出 JSON 文字备份（.txt 文本文件）', { type: 'success' });
      } catch (err) {
        console.error(err);
        TP.ui.toast(err.message || '导出失败', { type: 'error' });
        btn.disabled = false;
        btn.textContent = '导出';
      }
    });
  }

  function openImportSheet() {
    const handle = TP.ui.sheet({
      title: '导入文字备份',
      subtitle: '选择要恢复的分类，然后从手机文件夹选择 JSON 备份。',
      body: `<div class="form-stack">
        <div class="backup-category-list">${categoryChecks()}</div>
        <p class="form-hint">${TP.icon('folder', 13)} 只恢复文字 JSON / TXT；音乐、照片和图片不会被导入，也不会清除本机音乐与相册。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-secondary" id="pickFolderBackup">选择文件夹</button><button class="btn btn-primary" id="pickFileBackup">选择文件</button>`
    });
    const selected = () => CATEGORIES.filter(c => handle.card.querySelector(`#cat_${c.key}`).checked);
    handle.card.querySelector('#pickFileBackup').addEventListener('click', async () => {
      const cats = selected();
      if (!cats.length) { TP.ui.toast('请至少选择一个分类', { type: 'error' }); return; }
      const files = await TP.files.pickFiles({ accept: '', multiple: true });
      handle.close();
      if (!files.length) return;
      await importFiles(files, cats);
    });
    handle.card.querySelector('#pickFolderBackup').addEventListener('click', async () => {
      const cats = selected();
      if (!cats.length) { TP.ui.toast('请至少选择一个分类', { type: 'error' }); return; }
      handle.close();
      if (typeof window.showDirectoryPicker === 'function') {
        let dir;
        try { dir = await window.showDirectoryPicker({ mode: 'read' }); } catch (_) { return; }
        const files = [];
        for await (const entry of dir.values()) {
          if (entry.kind === 'file' && /\.(json|txt)$/i.test(entry.name)) files.push(await entry.getFile());
        }
        await importFiles(files, cats);
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = '';
        input.setAttribute('webkitdirectory', '');
        input.style.cssText = 'position:fixed;left:-9999px;opacity:0';
        document.body.appendChild(input);
        const files = await new Promise(resolve => {
          input.addEventListener('change', () => resolve(Array.from(input.files || [])), { once: true });
          input.click();
          setTimeout(() => resolve([]), 120000);
        });
        input.remove();
        await importFiles(files, cats);
      }
    });
  }

  function mergeBackupFiles(payloads) {
    const data = {};
    const categories = {};
    let exportedAt = '';
    for (const payload of payloads) {
      if (!payload || payload.app !== 'TartPhone' || !payload.data) continue;
      exportedAt = exportedAt || payload.exportedAt || '';
      Object.assign(data, payload.data);
      if (payload.categories) Object.assign(categories, payload.categories);
      if (payload.category) categories[payload.category] = true;
      if (!payload.category && !payload.categories) {
        for (const cat of CATEGORIES) if (cat.stores.some(s => Array.isArray(payload.data[s]) && payload.data[s].length)) categories[cat.key] = true;
      }
    }
    if (!Object.keys(data).length) return null;
    return { app: 'TartPhone', data, categories, exportedAt };
  }

  async function importFiles(files, selectedCats) {
    const jsonFiles = files.filter(f => /\.(json|txt)$/i.test(f.name) || f.type === 'application/json' || f.type === 'text/plain');
    if (!jsonFiles.length) { TP.ui.toast('没有找到 JSON / TXT 备份文件', { type: 'error' }); return; }
    const payloads = [];
    for (const file of jsonFiles) {
      try { payloads.push(JSON.parse((await file.text()).replace(/^\uFEFF/, '').trim())); }
      catch (_) { console.warn('Skip invalid backup file', file.name); }
    }
    const merged = mergeBackupFiles(payloads);
    if (!merged) { TP.ui.toast('选中的文件不是 Tart 文字备份', { type: 'error', duration: 5000 }); return; }
    await restoreBackup(merged, selectedCats);
  }

  function preparePublicCardImport(cards, groups) {
    const allowed = new Set(['text', 'pat']);
    const groupIdMap = new Map();
    const publicGroups = [];
    const byKey = new Map();
    for (const group of (groups || [])) {
      const kind = allowed.has(group.kind) ? group.kind : 'text';
      const name = String(group.name || '未命名分组').slice(0, 80);
      if (!allowed.has(group.kind || 'text')) continue;
      const key = `${kind}\u0000${name}`;
      let mapped = byKey.get(key);
      if (!mapped) {
        mapped = uid('cardgroup');
        byKey.set(key, mapped);
        publicGroups.push({
          ...group,
          id: mapped,
          scope: 'public',
          ownerId: '',
          kind,
          name,
          createdAt: group.createdAt || Date.now()
        });
      }
      if (group.id) groupIdMap.set(group.id, mapped);
    }
    const publicCards = [];
    for (const card of (cards || [])) {
      const kind = allowed.has(card.kind) ? card.kind : 'text';
      if (!allowed.has(card.kind || 'text')) continue;
      let groupId = card.groupId ? groupIdMap.get(card.groupId) : null;
      if (!groupId && card.groupName) {
        const key = `${kind}\u0000${String(card.groupName).slice(0, 80)}`;
        groupId = byKey.get(key) || null;
        if (!groupId) {
          groupId = uid('cardgroup');
          byKey.set(key, groupId);
          publicGroups.push({
            id: groupId, scope: 'public', ownerId: '', kind,
            name: String(card.groupName).slice(0, 80), createdAt: Date.now()
          });
        }
      }
      publicCards.push({
        ...card,
        id: uid('card'),
        scope: 'public',
        ownerId: '',
        kind,
        groupId,
        groupName: undefined,
        createdAt: card.createdAt || Date.now()
      });
    }
    return { groups: publicGroups, cards: publicCards };
  }

  async function restoreBackup(payload, selectedCats) {
    const available = payload.categories || {};
    const cats = selectedCats.filter(c => available[c.key] || c.stores.some(s => Array.isArray(payload.data[s])));
    if (!cats.length) { TP.ui.toast('备份里没有所选分类的内容', { type: 'error', duration: 4000 }); return; }
    const counts = cats.map(c => `${c.label}：${c.stores.reduce((n, s) => n + ((payload.data[s] || []).length), 0)} 项`).join('<br>');
    const hasCards = cats.some(c => c.key === 'cards');
    const ok = await TP.ui.dialog({
      title: '恢复文字备份？',
      message: `将恢复：<br>${counts}<br><br>只覆盖所选分类，本机音乐和相册不会被清除；图片、头像与壁纸不会恢复。${hasCards ? '<br><br>字卡和卡组只会恢复文字类与拍一拍，并统一进入公用字卡库，按原分组保留。' : ''}`,
      confirmText: '覆盖并恢复',
      danger: true
    });
    if (!ok) return;
    const loading = TP.ui.modal(`<div class="loading-block"><span class="spinner"></span><h3>正在恢复文字</h3><p>请不要关闭页面……</p></div>`, { type: 'center', dismissible: false });
    try {
      const stores = cats.flatMap(c => c.stores);
      for (const store of stores) await TP.db.clear(store);
      for (const store of stores) {
        // Card/cardGroups get the public-library conversion below.
        if (hasCards && (store === 'cards' || store === 'cardGroups')) continue;
        const rows = (payload.data[store] || []).map(row => cleanTextRow(row));
        if (rows.length) await TP.db.bulkPut(store, rows);
      }
      if (hasCards) {
        const prepared = preparePublicCardImport(payload.data.cards || [], payload.data.cardGroups || []);
        if (prepared.groups.length) await TP.db.bulkPut('cardGroups', prepared.groups);
        if (prepared.cards.length) await TP.db.bulkPut('cards', prepared.cards);
      }
      if (cats.some(c => c.key === 'profile') && payload.data.settings) {
        const settings = stripText(payload.data.settings);
        if (settings.api) settings.api.apiKey = settings.api.apiKey || '';
        await TP.db.setMeta('settings', settings);
      }
      if (cats.some(c => c.key === 'cards')) {
        const groups = await TP.db.all('cardGroups');
        const cards = await TP.db.all('cards');
        for (const card of cards) {
          if (!card.groupName) continue;
          let group = groups.find(g => g.id === card.groupId)
            || groups.find(g => g.name === card.groupName && g.kind === (card.kind || 'text') && g.scope === (card.scope || 'public'));
          if (!group) {
            group = { id: uid('cardgroup'), scope: card.scope || 'public', ownerId: card.ownerId || '', kind: card.kind || 'text', name: card.groupName, createdAt: Date.now() };
            await TP.db.put('cardGroups', group);
            groups.push(group);
          }
          card.groupId = group.id;
          delete card.groupName;
          await TP.db.put('cards', card);
        }
      }
      await TP.db.setMeta('seeded_v2', true);
      loading.close();
      TP.ui.toast('文字备份恢复完成，正在重新打开…', { type: 'success' });
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      loading.close();
      console.error(err);
      TP.ui.toast(err.message || '恢复失败', { type: 'error' });
    }
  }

  TP.screens.backup = {
    async render() {
      const [contacts, messages] = await Promise.all([
        TP.db.count('contacts'),
        TP.db.count('messages')
      ]);
      return {
        html: `<div class="app-view">
          ${TP.ui.navbar('备份与恢复', { back: true })}
          <div class="screen-scroll">
            <section class="backup-hero">
              <div class="backup-art">${TP.icon('database', 34)}<i></i><i></i></div>
              <span class="eyebrow">TEXT & CARD BACKUP</span>
              <h2>带走文字，也带走字卡分组</h2>
              <p>按分类选择要导出的内容。字卡与卡组备份只包含文字类和拍一拍字卡，表情包、头像、emoji 与备注不会导出。</p>
              <p class="form-hint">备份模块 v7 · 字卡导入公用库</p>
            </section>
            <div class="backup-actions">
              <button class="backup-action-card" id="cardExportBtn">
                <span class="backup-action-icon export">${TP.icon('cards', 22)}</span>
                <span><strong>仅导出字卡与卡组</strong><small>文字类 / 拍一拍，保留原分组</small></span>
                ${TP.icon('chevron-right', 18)}
              </button>
              <button class="backup-action-card" id="cardImportBtn">
                <span class="backup-action-icon import">${TP.icon('upload', 22)}</span>
                <span><strong>导入字卡与卡组</strong><small>统一进入公用字卡库，等待你手动复制分组</small></span>
                ${TP.icon('chevron-right', 18)}
              </button>
              <button class="backup-action-card" id="textExportBtn">
                <span class="backup-action-icon export">${TP.icon('download', 22)}</span>
                <span><strong>导出文字备份</strong><small>选择角色 / 字卡 / 聊天分类</small></span>
                ${TP.icon('chevron-right', 18)}
              </button>
              <button class="backup-action-card" id="textImportBtn">
                <span class="backup-action-icon import">${TP.icon('upload', 22)}</span>
                <span><strong>导入文字备份</strong><small>从手机文件夹选择 JSON / TXT</small></span>
                ${TP.icon('chevron-right', 18)}
              </button>
            </div>
            <section class="info-card">
              <h3>${TP.icon('shield', 18)} 说明</h3>
              <ul class="info-list">
                <li>字卡与卡组备份只包含文字类和拍一拍，保留原分组名称与分类。</li>
                <li>导入字卡后会先进入公用字卡库，不会自动分配到角色库，可手动复制整组到目标字卡库。</li>
                <li>不包含 MP3、照片、头像、表情包图片与壁纸；这些内容不会因导入被删除。</li>
                <li>导入时只覆盖你勾选的分类，未勾选的分类保持本机原样。</li>
                <li>当前共 ${contacts} 位角色、${messages} 条消息。</li>
              </ul>
            </section>
            <div class="settings-bottom-space"></div>
          </div>
        </div>`
      };
    },
    mount(root) {
      try { TP.announcement?.dismiss?.(); } catch (_) {}
      root.querySelector('#textExportBtn').addEventListener('click', openExportSheet);
      root.querySelector('#textImportBtn').addEventListener('click', openImportSheet);
      root.querySelector('#cardExportBtn').addEventListener('click', async () => {
        const cat = CATEGORIES.find(c => c.key === 'cards');
        const payload = await buildCategoryPayload(cat);
        downloadTextFile(JSON.stringify(payload, null, 2), `Tart字卡与卡组-${todayStamp()}.json`);
        TP.ui.toast('字卡与卡组备份已导出', { type: 'success' });
      });
      root.querySelector('#cardImportBtn').addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.txt,application/json,text/plain';
        input.style.cssText = 'position:fixed;left:-9999px;opacity:0';
        document.body.appendChild(input);
        input.addEventListener('change', async () => {
          const files = Array.from(input.files || []);
          input.remove();
          const cat = CATEGORIES.find(c => c.key === 'cards');
          await importFiles(files, [cat]);
        }, { once: true });
        input.click();
      });
    }
  };
})();
