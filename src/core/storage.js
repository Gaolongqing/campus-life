/* ============================================================
   荔园圈 · 存储适配层（src/core/storage.js）
   负责人：高龙青（A）｜ 公共层，仅 A 维护
   说明：
   - 业务主数据（用户/动态/关注/评论等）默认存 IndexedDB（数据库 campus-life，仓库 kv）；
   - 若运行环境不支持 IndexedDB 或打开失败，自动回退到 localStorage 的同名键；
   - 会话、主题、草稿等小体积同步偏好仍走 Web Storage，统一由本文件封装。
   ============================================================ */

const DB_NAME = 'campus-life';
const DB_VERSION = 1;
const DB_STORE = 'kv';
const DB_KEY = 'sy_db_v1';

const root = typeof window !== 'undefined' ? window : globalThis;

/* ---------------- Web Storage 安全封装 ---------------- */
export function localGet(key) {
  try { return root.localStorage.getItem(key); } catch (e) { return null; }
}
export function localSet(key, value) {
  try { root.localStorage.setItem(key, String(value)); return true; } catch (e) { return false; }
}
export function localRemove(key) {
  try { root.localStorage.removeItem(key); } catch (e) { /* ignore */ }
}
export function localKeys() {
  try {
    const storage = root.localStorage;
    if (storage && typeof storage.length === 'number' && typeof storage.key === 'function') {
      const keys = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key !== null) keys.push(String(key));
      }
      return keys;
    }
    return Object.keys(storage);
  } catch (e) { return []; }
}
export function sessionGet(key) {
  try { return root.sessionStorage.getItem(key); } catch (e) { return null; }
}
export function sessionSet(key, value) {
  try { root.sessionStorage.setItem(key, String(value)); return true; } catch (e) { return false; }
}
export function sessionRemove(key) {
  try { root.sessionStorage.removeItem(key); } catch (e) { /* ignore */ }
}

/* ---------------- IndexedDB 适配器 ---------------- */
function openIdb(indexedDBImpl, dbName) {
  return new Promise(function (resolve, reject) {
    if (!indexedDBImpl) { reject(new Error('IndexedDB is not supported in this environment')); return; }
    let req;
    try {
      req = indexedDBImpl.open(dbName, DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = function () {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error || new Error('Failed to open IndexedDB')); };
    req.onblocked = function () { reject(new Error('IndexedDB is in use by another page')); };
  });
}

export function createIndexedDbAdapter(opts) {
  opts = opts || {};
  const indexedDBImpl = opts.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
  const dbName = opts.dbName || DB_NAME;
  const key = opts.key || DB_KEY;
  let dbPromise = null;

  function getDb() {
    if (!dbPromise) {
      dbPromise = openIdb(indexedDBImpl, dbName).then(function (db) {
        db.onversionchange = function () {
          try { db.close(); } catch (e) { /* ignore */ }
          dbPromise = null;
        };
        return db;
      }, function (err) {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  }

  return {
    name: 'indexeddb',
    load: function () {
      return getDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(DB_STORE, 'readonly');
          const req = tx.objectStore(DB_STORE).get(key);
          req.onsuccess = function () { resolve(req.result == null ? null : req.result); };
          req.onerror = function () { reject(req.error || new Error('Failed to read from IndexedDB')); };
        });
      });
    },
    save: function (data, saveOpts) {
      const expectedRevision = saveOpts && saveOpts.expectedRevision;
      return getDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          let tx;
          let settled = false;
          function rejectOnce(error) {
            if (settled) return;
            settled = true;
            reject(error);
          }
          try {
            tx = db.transaction(DB_STORE, 'readwrite');
            const objectStore = tx.objectStore(DB_STORE);
            if (typeof expectedRevision === 'number') {
              const req = objectStore.get(key);
              req.onsuccess = function () {
                const existing = req.result;
                const revision = (existing && existing.meta && existing.meta.revision) || 0;
                if (revision !== expectedRevision) {
                  const error = new Error('Database version conflict, please retry with the latest data');
                  error.code = 'REV_CONFLICT';
                  try { tx.abort(); } catch (e) { /* ignore */ }
                  rejectOnce(error);
                  return;
                }
                objectStore.put(data, key);
              };
              req.onerror = function () { rejectOnce(req.error || new Error('IndexedDB version check failed')); };
            } else {
              objectStore.put(data, key);
            }
          } catch (e) {
            rejectOnce(e);
            return;
          }
          tx.oncomplete = function () { settled = true; resolve(true); };
          tx.onerror = function () { rejectOnce(tx.error || new Error('Failed to write to IndexedDB')); };
          tx.onabort = function () { rejectOnce(tx.error || new Error('IndexedDB write was aborted')); };
        });
      });
    },
    clear: function () {
      return getDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).delete(key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { reject(tx.error || new Error('Failed to clear IndexedDB')); };
        });
      });
    },
    close: function () {
      if (!dbPromise) return;
      dbPromise.then(function (db) { try { db.close(); } catch (e) { /* ignore */ } }).catch(function () { /* ignore */ });
      dbPromise = null;
    }
  };
}

/* ---------------- localStorage 回退适配器 ---------------- */
export function createLocalDbAdapter(opts) {
  opts = opts || {};
  const key = opts.key || DB_KEY;
  return {
    name: 'localStorage',
    load: function () {
      const raw = localGet(key);
      if (raw === null || raw === '') return Promise.resolve(null);
      try { return Promise.resolve(JSON.parse(raw)); } catch (e) {
        const error = new Error('Local data is corrupted. Please reset the demo data or contact an administrator.');
        error.code = 'DB_CORRUPT';
        error.cause = e;
        return Promise.reject(error);
      }
    },
    save: function (data, saveOpts) {
      const expectedRevision = saveOpts && saveOpts.expectedRevision;
      if (typeof expectedRevision === 'number') {
        const raw = localGet(key);
        if (raw !== null && raw !== '') {
          let existing;
          try { existing = JSON.parse(raw); } catch (e) {
            const error = new Error('Local data is corrupted. Please reset the demo data or contact an administrator.');
            error.code = 'DB_CORRUPT';
            error.cause = e;
            return Promise.reject(error);
          }
          const revision = (existing && existing.meta && existing.meta.revision) || 0;
          if (revision !== expectedRevision) {
            const error = new Error('Database version conflict, please retry with the latest data');
            error.code = 'REV_CONFLICT';
            return Promise.reject(error);
          }
        } else if (expectedRevision !== 0) {
          const error = new Error('Database version conflict, please retry with the latest data');
          error.code = 'REV_CONFLICT';
          return Promise.reject(error);
        }
      }
      if (localSet(key, JSON.stringify(data))) return Promise.resolve(true);
      return Promise.reject(new Error('Failed to write to localStorage (storage may be full)'));
    },
    clear: function () { localRemove(key); return Promise.resolve(true); }
  };
}

export function createStorageAdapter(opts) {
  opts = opts || {};
  const mode = opts.mode || 'auto';
  if (mode === 'localStorage') return createLocalDbAdapter(opts);
  if (mode === 'indexeddb') return createIndexedDbAdapter(opts);
  /* auto：优先 IndexedDB，不可用时由 core 捕获并回退 */
  return createIndexedDbAdapter(opts);
}

export const STORAGE_KEYS = { DB_NAME: DB_NAME, DB_STORE: DB_STORE, DB_KEY: DB_KEY };