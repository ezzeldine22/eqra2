// IndexedDB storage: documents (meta), raw PDF blobs, and annotations.
const DB_NAME = 'lumen';
const DB_VER = 1;
let dbPromise;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
        if (!d.objectStoreNames.contains('annots')) d.createObjectStore('annots');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(storeName, mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, mode);
    const req = fn(tx.objectStore(storeName));
    let result;
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const store = {
  getDoc: id => run('docs', 'readonly', s => s.get(id)),
  putDoc: doc => run('docs', 'readwrite', s => s.put(doc)),
  listDocs: () => run('docs', 'readonly', s => s.getAll()),
  getBlob: id => run('blobs', 'readonly', s => s.get(id)),
  putBlob: (id, blob) => run('blobs', 'readwrite', s => s.put(blob, id)),
  getAnnots: id => run('annots', 'readonly', s => s.get(id)),
  putAnnots: (id, a) => run('annots', 'readwrite', s => s.put(a, id)),
  async deleteDoc(id) {
    await run('docs', 'readwrite', s => s.delete(id));
    await run('blobs', 'readwrite', s => s.delete(id));
    await run('annots', 'readwrite', s => s.delete(id));
  },
};

export async function hashBuffer(buf) {
  try {
    const h = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // crypto.subtle needs a secure context; fall back to a sampled FNV hash
    const u = new Uint8Array(buf);
    let h = 2166136261;
    const step = Math.max(1, Math.floor(u.length / 400000));
    for (let i = 0; i < u.length; i += step) { h ^= u[i]; h = Math.imul(h, 16777619) >>> 0; }
    return 'f' + h.toString(16) + u.length.toString(16);
  }
}

// small, failure-tolerant localStorage wrapper for preferences
export const prefs = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('lumen.' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('lumen.' + key, JSON.stringify(value)); } catch { /* ignore */ }
  },
};
