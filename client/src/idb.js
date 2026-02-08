const DB_NAME = "solodesk";
const DB_VER = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "id" });
      if (!db.objectStoreNames.contains("customers")) db.createObjectStore("customers", { keyPath: "id" });
      if (!db.objectStoreNames.contains("jobs")) db.createObjectStore("jobs", { keyPath: "id" });
      if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
      if (!db.objectStoreNames.contains("invoices")) db.createObjectStore("invoices", { keyPath: "id" });
      if (!db.objectStoreNames.contains("invoice_items")) db.createObjectStore("invoice_items", { keyPath: "id" });
      if (!db.objectStoreNames.contains("photo_blobs")) db.createObjectStore("photo_blobs", { keyPath: "localId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(store, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  });
}

export const idb = {
  get: (key) => tx("kv", "readonly", (s) => new Promise((res, rej) => {
    const r = s.get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  })),
  set: (key, val) => tx("kv", "readwrite", (s) => s.put(val, key)),
  del: (key) => tx("kv", "readwrite", (s) => s.delete(key)),

  list: (store) => tx(store, "readonly", (s) => new Promise((res, rej) => {
    const r = s.getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error);
  })),
  upsertMany: (store, rows) => tx(store, "readwrite", (s) => {
    for (const r of rows) s.put(r);
  }),
  put: (store, row) => tx(store, "readwrite", (s) => s.put(row)),
  delete: (store, id) => tx(store, "readwrite", (s) => s.delete(id)),

  outboxAdd: (m) => tx("outbox", "readwrite", (s) => s.put(m)),
  outboxList: () => tx("outbox", "readonly", (s) => new Promise((res, rej) => {
    const r = s.getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error);
  })),
  outboxDelete: (id) => tx("outbox", "readwrite", (s) => s.delete(id)),

  photoBlobPut: (row) => tx("photo_blobs", "readwrite", (s) => s.put(row)),
  photoBlobGet: (localId) => tx("photo_blobs", "readonly", (s) => new Promise((res, rej) => {
    const r = s.get(localId); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  })),
  photoBlobDelete: (localId) => tx("photo_blobs", "readwrite", (s) => s.delete(localId)),
};
