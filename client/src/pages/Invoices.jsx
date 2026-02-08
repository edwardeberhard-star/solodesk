import React, { useEffect, useState } from "react";
import { api, runSync } from "../api.js";
import { idb } from "../idb.js";
import { styles, money } from "../ui.js";

export default function Invoices() {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  async function loadLocal() {
    const local = await idb.list("invoices");
    local.sort((a,b)=> (b.created_at||"").localeCompare(a.created_at||""));
    setRows(local);
  }

  async function refresh() {
    setErr(""); setMsg("");
    await loadLocal();
    try {
      const server = await api.invoices();
      await idb.upsertMany("invoices", server.map(i => ({
        id: i.id,
        customer_id: i.customer_id,
        job_id: i.job_id,
        invoice_number: i.invoice_number,
        status: i.status,
        subtotal_cents: i.subtotal_cents,
        tax_cents: i.tax_cents,
        total_cents: i.total_cents,
        stripe_checkout_url: i.stripe_checkout_url,
        stripe_session_id: i.stripe_session_id,
        created_at: i.created_at,
        updated_at: i.updated_at,
        customer_name: i.customer_name,
        customer_email: i.customer_email
      })));
      await loadLocal();
    } catch (e) {
      // offline ok
    }
  }

  useEffect(() => { refresh(); }, []);

  async function sendInvoice(id) {
    setMsg(""); setErr("");
    try {
      if (!navigator.onLine) { setErr("You must be online to email invoices."); return; }
      const r = await api.invoiceSend(id, {});
      setMsg(`Sent. Pay link created.`);
      await refresh();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function copyPayLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      setMsg("Pay link copied.");
    } catch {
      setMsg(url);
    }
  }

  return (
    <div>
      <h1 style={{ marginTop:0 }}>Invoices</h1>
      <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
        <button onClick={refresh} style={styles.btn}>Refresh</button>
        <button onClick={async()=>{ await runSync(); await refresh(); }} style={styles.btn}>Sync now</button>
      </div>

      {err && <p style={{ color:"tomato" }}>{err}</p>}
      {msg && <p style={{ color:"#bbb" }}>{msg}</p>}

      <div style={styles.card}>
        {!rows.length ? <p style={{ color:"#bbb" }}>No invoices yet.</p> : (
          <div style={{ display:"grid", gap:8 }}>
            {rows.map(i => (
              <div key={i.id} style={styles.row}>
                <div>
                  <div style={{ fontWeight:900 }}>{i.invoice_number} — {i.customer_name || ""}</div>
                  <div style={{ color:"#bbb" }}>{i.status} • {money(i.total_cents)}</div>
                  {i.customer_email ? <div style={{ color:"#777", fontSize:12 }}>{i.customer_email}</div> : <div style={{ color:"#777", fontSize:12 }}>No customer email</div>}
                </div>
                <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap", justifyContent:"flex-end" }}>
                  <button style={styles.btn} onClick={()=>sendInvoice(i.id)} disabled={!navigator.onLine}>Email PDF</button>
                  {i.stripe_checkout_url && <button style={styles.btn} onClick={()=>copyPayLink(i.stripe_checkout_url)}>Copy pay link</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ color:"#777", fontSize:12 }}>
        Note: To mark invoices paid automatically, set up the Stripe webhook on Render (instructions in README).
      </div>
    </div>
  );
}
