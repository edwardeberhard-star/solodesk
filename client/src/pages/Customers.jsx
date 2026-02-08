import React, { useEffect, useState } from "react";
import { api, queueMutation, runSync } from "../api.js";
import { idb } from "../idb.js";
import { styles } from "../ui.js";

export default function Customers() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ name:"", phone:"", email:"", address:"", city:"", state:"", zip:"", notes:"" });
  const [err, setErr] = useState("");

  async function loadLocal() {
    const local = await idb.list("customers");
    setRows(local.sort((a,b)=> (b.updated_at||"").localeCompare(a.updated_at||"")));
  }

  async function refresh() {
    setErr("");
    await loadLocal();
    try {
      const server = await api.customers();
      await idb.upsertMany("customers", server);
      await loadLocal();
    } catch (e) {
      // offline is OK
    }
  }

  useEffect(() => { refresh(); }, []);

  async function create() {
    setErr("");
    if (!form.name.trim()) { setErr("Name required"); return; }

    // Create locally first (offline)
    const localRow = {
      id: crypto.randomUUID(),
      name: form.name,
      phone: form.phone || null,
      email: form.email || null,
      address: form.address || null,
      city: form.city || null,
      state: form.state || null,
      zip: form.zip || null,
      notes: form.notes || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    await idb.put("customers", localRow);
    await queueMutation("customer.create", localRow);
    setForm({ name:"", phone:"", email:"", address:"", city:"", state:"", zip:"", notes:"" });
    await loadLocal();
    try { await runSync(); await refresh(); } catch {}
  }

  return (
    <div>
      <h1 style={{ marginTop:0 }}>Customers</h1>

      <div style={styles.card}>
        <h3 style={{ marginTop:0 }}>Add customer</h3>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:8 }}>
          <input style={styles.inp} placeholder="Name *" value={form.name} onChange={(e)=>setForm({ ...form, name:e.target.value })} />
          <input style={styles.inp} placeholder="Phone" value={form.phone} onChange={(e)=>setForm({ ...form, phone:e.target.value })} />
          <input style={styles.inp} placeholder="Email" value={form.email} onChange={(e)=>setForm({ ...form, email:e.target.value })} />
          <input style={styles.inp} placeholder="Address" value={form.address} onChange={(e)=>setForm({ ...form, address:e.target.value })} />
          <input style={styles.inp} placeholder="City" value={form.city} onChange={(e)=>setForm({ ...form, city:e.target.value })} />
          <input style={styles.inp} placeholder="State" value={form.state} onChange={(e)=>setForm({ ...form, state:e.target.value })} />
          <input style={styles.inp} placeholder="ZIP" value={form.zip} onChange={(e)=>setForm({ ...form, zip:e.target.value })} />
        </div>
        <label style={styles.label}>Notes</label>
        <textarea style={{...styles.inp, minHeight: 80}} value={form.notes} onChange={(e)=>setForm({ ...form, notes:e.target.value })} />
        {err && <p style={{ color:"tomato" }}>{err}</p>}
        <button onClick={create} style={{...styles.btn, marginTop:10}}>Create (works offline)</button>
      </div>

      <div style={styles.card}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, flexWrap:"wrap" }}>
          <h3 style={{ margin:0 }}>All customers</h3>
          <button onClick={refresh} style={styles.btn}>Refresh</button>
        </div>
        {!rows.length ? <p style={{ color:"#bbb" }}>No customers yet.</p> : (
          <div style={{ display:"grid", gap:8, marginTop:10 }}>
            {rows.map(c => (
              <div key={c.id} style={styles.row}>
                <div>
                  <div style={{ fontWeight:900 }}>{c.name}</div>
                  <div style={{ color:"#bbb" }}>{[c.address, c.city, c.state, c.zip].filter(Boolean).join(", ")}</div>
                </div>
                <div style={{ color:"#bbb", fontSize: 12, textAlign:"right" }}>
                  {c.email || ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
