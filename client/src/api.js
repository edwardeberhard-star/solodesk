import { idb } from "./idb.js";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8787";

export const auth = {
  token: () => localStorage.getItem("token"),
  setToken: (t) => localStorage.setItem("token", t),
  clear: () => localStorage.removeItem("token")
};

async function request(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  const token = auth.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Request failed");
  return data;
}

export const api = {
  bootstrap: () => request("/api/bootstrap", { headers: {} }),
  register: (body) => request("/api/register", { method: "POST", body: JSON.stringify(body), headers: {} }),
  login: (body) => request("/api/login", { method: "POST", body: JSON.stringify(body), headers: {} }),

  dashboard: () => request("/api/dashboard"),
  settings: () => request("/api/settings"),
  updateSettings: (patch) => request("/api/settings", { method: "PATCH", body: JSON.stringify(patch) }),

  customers: () => request("/api/customers"),
  createCustomer: (c) => request("/api/customers", { method: "POST", body: JSON.stringify(c) }),

  jobs: (from, to) => request(`/api/jobs?from=${from}&to=${to}`),
  createJob: (j) => request("/api/jobs", { method: "POST", body: JSON.stringify(j) }),
  updateJob: (id, patch) => request(`/api/jobs/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),

  photosForJob: (id) => request(`/api/jobs/${id}/photos`),
  photoUploadUrl: (payload) => request("/api/photos/upload-url", { method: "POST", body: JSON.stringify(payload) }),
  photoCommit: (payload) => request("/api/photos/commit", { method: "POST", body: JSON.stringify(payload) }),

  invoices: () => request("/api/invoices"),
  invoiceFromJob: (payload) => request("/api/invoices/from-job", { method: "POST", body: JSON.stringify(payload) }),
  invoiceSend: (id, body = {}) => request(`/api/invoices/${id}/send`, { method: "POST", body: JSON.stringify(body) }),
  invoicePayLink: (id) => request(`/api/invoices/${id}/create-pay-link`, { method: "POST" }),

  sync: (payload) => request("/api/sync", { method: "POST", body: JSON.stringify(payload) })
};

// Offline sync engine
export async function queueMutation(type, payload) {
  const m = {
    id: crypto.randomUUID(),
    type,
    payload,
    createdAt: new Date().toISOString()
  };
  await idb.outboxAdd(m);
  return m.id;
}

export async function runSync() {
  const token = auth.token();
  if (!token) return { ok: false, reason: "no_token" };
  if (!navigator.onLine) return { ok: false, reason: "offline" };

  const outbox = await idb.outboxList();
  outbox.sort((a,b) => a.createdAt.localeCompare(b.createdAt));
  const lastSync = await idb.get("lastSync");

  const res = await api.sync({ lastSync: lastSync || null, mutations: outbox });

  // Apply server changes to local stores
  const ch = res.changes || {};
  await idb.upsertMany("customers", ch.customers || []);
  await idb.upsertMany("jobs", ch.jobs || []);
  await idb.upsertMany("photos", ch.photos || []);
  await idb.upsertMany("invoices", ch.invoices || []);
  await idb.upsertMany("invoice_items", ch.invoice_items || []);

  // Clear outbox (we assume applied; for production we'd check per-mutation results)
  for (const m of outbox) await idb.outboxDelete(m.id);

  await idb.set("lastSync", res.serverTime);
  return { ok: true, cleared: outbox.length, serverTime: res.serverTime };
}
