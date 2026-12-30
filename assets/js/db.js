(function () {
  const DB_NAME = 'tart_phone';
  const DB_VERSION = 8;
  const STORES = {
    meta: { keyPath: 'key' },
    contacts: { keyPath: 'id' },
    messages: { keyPath: 'id', indexes: [['contactId', 'contactId'], ['createdAt', 'createdAt'], ['contactIdCreatedAt', ['contactId', 'createdAt']]] },
    photos: { keyPath: 'id', indexes: [['createdAt', 'createdAt']] },
    music: { keyPath: 'id' },
    whitenoise: { keyPath: 'id' },
    moments: { keyPath: 'id', indexes: [['createdAt', 'createdAt']] },
    letters: { keyPath: 'id' },
    cards: { keyPath: 'id' },
    cardGroups: { keyPath: 'id' },
    groups: { keyPath: 'id' },
    stickers: { keyPath: 'id' },
    divinations: { keyPath: 'id' },
    weibo: { keyPath: 'id' },
    worldbook: { keyPath: 'id' },
    locks: { keyPath: 'id' },
    netizens: { keyPath: 'id' }
  };

  let dbPromise = null;

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('当前浏览器不支持 IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        Object.entries(STORES).forEach(([name, def]) => {
          let store;
          if (!db.objectStoreNames.contains(name)) {
            store = db.createObjectStore(name, { keyPath: def.keyPath });
          } else {
            store = req.transaction.objectStore(name);
          }
          (def.indexes || []).forEach(([indexName, keyPath]) => {
            if (!store.indexNames.contains(indexName)) {
              store.createIndex(indexName, keyPath, { unique: false });
            }
          });
        });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => { dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { dbPromise = null; reject(req.error); };
      req.onblocked = () => { dbPromise = null; reject(new Error('数据库被其他页面占用，请关闭其他标签页')); };
    });
    return dbPromise;
  }

  async function get(storeName, key) {
    const db = await open();
    const tx = db.transaction(storeName, 'readonly');
    return requestToPromise(tx.objectStore(storeName).get(key));
  }

  async function all(storeName) {
    try {
      const db = await open();
      const tx = db.transaction(storeName, 'readonly');
      return await requestToPromise(tx.objectStore(storeName).getAll());
    } catch (err) {
      // WebKit can invalidate the cached connection after a long background
      // period. Reopen once before surfacing the error.
      dbPromise = null;
      const db = await open();
      const tx = db.transaction(storeName, 'readonly');
      return await requestToPromise(tx.objectStore(storeName).getAll());
    }
  }

  async function count(storeName) {
    try {
      const db = await open();
      const tx = db.transaction(storeName, 'readonly');
      return await requestToPromise(tx.objectStore(storeName).count());
    } catch (err) {
      dbPromise = null;
      const db = await open();
      const tx = db.transaction(storeName, 'readonly');
      return await requestToPromise(tx.objectStore(storeName).count());
    }
  }

  async function put(storeName, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('写入失败'));
    });
  }

  async function bulkPut(storeName, values) {
    if (!values.length) return [];
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      values.forEach(v => store.put(v));
      tx.oncomplete = () => resolve(values);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('批量写入失败'));
    });
  }

  async function remove(storeName, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clear(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getAllBy(storeName, indexName, value) {
    const db = await open();
    const tx = db.transaction(storeName, 'readonly');
    return requestToPromise(tx.objectStore(storeName).index(indexName).getAll(value));
  }

  function readMessageCursor(contactId, upper, limit) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readonly');
      const index = tx.objectStore('messages').index('contactIdCreatedAt');
      const range = IDBKeyRange.bound([contactId, 0], [contactId, upper], false, true);
      const out = [];
      const req = index.openCursor(range, 'prev');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || out.length >= limit) {
          resolve(out.reverse());
          return;
        }
        out.push(cursor.value);
        cursor.continue();
      };
    }));
  }

  async function recentMessages(contactId, limit = 121) {
    return readMessageCursor(contactId, Number.MAX_SAFE_INTEGER, limit);
  }

  async function latestMessage(contactId) {
    const rows = await readMessageCursor(contactId, Number.MAX_SAFE_INTEGER, 1);
    return rows[0] || null;
  }

  async function photosBefore(before, limit = 30) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', 'readonly');
      const index = tx.objectStore('photos').index('createdAt');
      const range = Number.isFinite(before) ? IDBKeyRange.upperBound(before, true) : null;
      const req = index.openCursor(range, 'prev');
      const rows = [];
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || rows.length >= limit) { resolve(rows); return; }
        rows.push(cursor.value);
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function momentsBefore(before, limit = 24) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('moments', 'readonly');
      const index = tx.objectStore('moments').index('createdAt');
      const range = Number.isFinite(before) ? IDBKeyRange.upperBound(before, true) : null;
      const req = index.openCursor(range, 'prev');
      const rows = [];
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || rows.length >= limit) { resolve(rows); return; }
        rows.push(cursor.value);
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function latestPhoto() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', 'readonly');
      const req = tx.objectStore('photos').index('createdAt').openCursor(null, 'prev');
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error);
    });
  }

  async function recentMessageSummaries(contactId, limit = 30) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readonly');
      const index = tx.objectStore('messages').index('contactIdCreatedAt');
      const range = IDBKeyRange.bound([contactId, 0], [contactId, Number.MAX_SAFE_INTEGER], false, false);
      const out = [];
      const req = index.openCursor(range, 'prev');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || out.length >= limit) { resolve(out.reverse()); return; }
        out.push({ id: cursor.value.id, createdAt: cursor.value.createdAt });
        cursor.continue();
      };
    }));
  }

  async function messagesBefore(contactId, beforeCreatedAt, limit = 60) {
    return readMessageCursor(contactId, beforeCreatedAt, limit);
  }

  async function getMeta(key, fallback = null) {
    const row = await get('meta', key);
    return row ? row.value : fallback;
  }

  async function setMeta(key, value) {
    return put('meta', { key, value });
  }

  async function clearTranslationsOnce() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      const store = tx.objectStore('messages');
      let count = 0;
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const message = cursor.value;
        if (message && message.meta && (message.meta.translation || message.meta.translatedAt)) {
          const meta = { ...message.meta };
          delete meta.translation;
          delete meta.translatedAt;
          cursor.update({ ...message, meta });
          count++;
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve(count);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('翻译缓存清理失败'));
    });
  }

  async function messageImageRefsOnce() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readonly');
      const refs = [];
      const req = tx.objectStore('messages').openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) { resolve(refs); return; }
        const message = cursor.value;
        if (message?.imageUrl) refs.push(message.imageUrl);
        if (message?.stickerUrl) refs.push(message.stickerUrl);
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearTranslations() {
    try { return await clearTranslationsOnce(); }
    catch (err) {
      dbPromise = null;
      return await clearTranslationsOnce();
    }
  }

  async function messageImageRefs() {
    try { return await messageImageRefsOnce(); }
    catch (err) {
      dbPromise = null;
      return await messageImageRefsOnce();
    }
  }

  function cardBelongsTo(card, ownerId) {
    if (ownerId === null || ownerId === undefined) return true;
    const scope = card.scope || 'public';
    return scope === 'public' || scope === 'user' || (scope === 'character' && card.ownerId === ownerId);
  }

  // Read a compact reply library: all text/note/emoji/pat cards plus a random
  // sample of sticker images. Sticker images are the main memory spike when a
  // user has accumulated hundreds of them.
  async function replyCards(ownerId = null, stickerLimit = 40) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('cards', 'readonly');
      const out = [];
      const stickers = [];
      let stickerSeen = 0;
      const req = tx.objectStore('cards').openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) { resolve(out.concat(stickers)); return; }
        const card = cursor.value;
        if (!cardBelongsTo(card, ownerId)) { cursor.continue(); return; }
        const kind = card.kind || 'text';
        if (kind === 'sticker') {
          stickerSeen++;
          if (stickers.length < stickerLimit) stickers.push(card);
          else {
            const slot = Math.floor(Math.random() * stickerSeen);
            if (slot < stickerLimit) stickers[slot] = card;
          }
        } else if (['text', 'note', 'emoji', 'pat'].includes(kind)) {
          out.push(card);
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function sampleCards({ scope = 'user', kind = 'sticker', ownerId = '', limit = 40 } = {}) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('cards', 'readonly');
      const out = [];
      let seen = 0;
      const req = tx.objectStore('cards').openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) { resolve(out); return; }
        const card = cursor.value;
        const cardScope = card.scope || 'public';
        const owned = cardScope === scope && (scope !== 'character' || card.ownerId === ownerId);
        if (owned && (card.kind || 'text') === kind) {
          seen++;
          if (out.length < limit) out.push(card);
          else {
            const slot = Math.floor(Math.random() * seen);
            if (slot < limit) out[slot] = card;
          }
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function transaction(storeNames, mode, executor) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务已中止'));
      Promise.resolve(executor(tx)).then(value => { result = value; }).catch(err => {
        try { tx.abort(); } catch (_) { /* noop */ }
        reject(err);
      });
    });
  }

  window.TP = window.TP || {};
  window.TP.db = {
    open, get, all, count, put, bulkPut, remove, clear, getAllBy, getMeta, setMeta, transaction,
    recentMessages, recentMessageSummaries, messagesBefore, latestMessage, photosBefore, momentsBefore, latestPhoto,
    replyCards, sampleCards,
    clearTranslations, messageImageRefs,
    stores: STORES
  };
})();
