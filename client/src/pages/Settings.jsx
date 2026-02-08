import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { styles } from "../ui.js";

export default function Settings() {
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.settings().then(setS).catch((e)=>setErr(e.message));
  }, []);

  async function save() {
    setErr(""); setMsg("");
    try {
      await api.updateSettings({
        business_name: s.business_name,
        phone: s.phone,
        email: s.email,
        address: s.address,
        tax_rate: Number(s.tax_rate || 0),
        invoice_prefix: s.invoice_prefix
      });
      setMsg("Saved.");
    } catch (e) { setErr(e.message); }
  }

  if (err) return <p style={{ color:"tomato" }}>{err}</p>;
  if (!s) return <p style={{ color:"#bbb" }}>Loading…</p>;

  return (
    <div>
      <h1 style={{ marginTop:0 }}>Settings</h1>
      <div style={{ ...styles.card, maxWidth: 560 }}>
        <label style={styles.label}>Business name</label>
        <input style={styles.inp} value={s.business_name} onChange={(e)=>setS({ ...s, business_name: e.target.value })} />

        <label style={styles.label}>Phone</label>
        <input style={styles.inp} value={s.phone || ""} onChange={(e)=>setS({ ...s, phone: e.target.value })} />

        <label style={styles.label}>Email</label>
        <input style={styles.inp} value={s.email || ""} onChange={(e)=>setS({ ...s, email: e.target.value })} />

        <label style={styles.label}>Address</label>
        <input style={styles.inp} value={s.address || ""} onChange={(e)=>setS({ ...s, address: e.target.value })} />

        <label style={styles.label}>Tax rate (0.00–1.00)</label>
        <input style={styles.inp} type="number" step="0.01" value={s.tax_rate} onChange={(e)=>setS({ ...s, tax_rate: e.target.value })} />

        <label style={styles.label}>Invoice prefix</label>
        <input style={styles.inp} value={s.invoice_prefix} onChange={(e)=>setS({ ...s, invoice_prefix: e.target.value })} />

        {err && <p style={{ color:"tomato" }}>{err}</p>}
        {msg && <p style={{ color:"#bbb" }}>{msg}</p>}
        <button onClick={save} style={{...styles.btn, marginTop: 12}}>Save</button>
      </div>
    </div>
  );
}
