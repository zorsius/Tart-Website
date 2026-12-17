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
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('数据库被其他页面占用，请关闭其他标签页'));
    });
    return dbPromise;
  }

  async function get(storeName, key) {
    const db = await open();
    const tx = db.transaction(storeName, 'readonly');
    return requestToPromise(tx.objectStore(storeName).get(key));
  }

  async function all(storeName) {
    const db = await open();
    const tx = db.transaction(storeName, 'readonly');
    return requestToPromise(tx.objectStore(storeName).getAll());
  }

  async function count(storeName) {
    const db = await open();
    const tx = db.transaction(storeName, 'readonly');
    return requestToPromise(tx.objectStore(storeName).count());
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
    recentMessages, messagesBefore, latestMessage, photosBefore, momentsBefore, latestPhoto,
    stores: STORES
  };
})();
