import React, { useEffect, useMemo, useState } from "react";
import { api, queueMutation, runSync } from "../api.js";
import { idb } from "../idb.js";
import { styles } from "../ui.js";

function addDaysISO(dateISO, days) {
  const d = new Date(dateISO + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0,10);
}

export default function Jobs() {
  const [from, setFrom] = useState(new Date().toISOString().slice(0,10));
  const [to, setTo] = useState(addDaysISO(from, 14));
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [err, setErr] = useState("");

  const [createForm, setCreateForm] = useState({
    customer_id: "",
    scheduled_date: new Date().toISOString().slice(0,10),
    window_start: "",
    window_end: "",
    treatment_notes: ""
  });

  async function loadLocal() {
    const localJobs = await idb.list("jobs");
    const inRange = localJobs.filter(j => (!from || j.scheduled_date >= from) && (!to || j.scheduled_date <= to));
    inRange.sort((a,b)=> (a.scheduled_date||"").localeCompare(b.scheduled_date||""));
    setRows(inRange);
    setCustomers(await idb.list("customers"));
  }

  async function refresh() {
    setErr("");
    await loadLocal();
    try {
      const serverJobs = await api.jobs(from, to);
      // ServerJobs include embedded customer object; store base job row plus convenience fields
      const normalized = serverJobs.map(j => ({
        id: j.id,
        customer_id: j.customer_id,
        scheduled_date: j.scheduled_date,
        window_start: j.window_start,
        window_end: j.window_end,
        status: j.status,
        treatment_notes: j.treatment_notes,
        materials_json: j.materials_json,
        checklist_json: j.checklist_json,
        created_at: j.created_at,
        updated_at: j.updated_at,
        customer_name: j.customer_name,
        customer_address: j.customer_address,
        customer_email: j.customer_email
      }));
      await idb.upsertMany("jobs", normalized);
      await loadLocal();
    } catch (e) {
      // offline ok
    }
  }

  useEffect(() => { setTo(addDaysISO(from, 14)); }, [from]);
  useEffect(() => { refresh(); }, [from, to]);

  async function createJob() {
    setErr("");
    if (!createForm.customer_id) { setErr("Pick a customer"); return; }

    const local = {
      id: crypto.randomUUID(),
      customer_id: createForm.customer_id,
      scheduled_date: createForm.scheduled_date,
      window_start: createForm.window_start || null,
      window_end: createForm.window_end || null,
      status: "scheduled",
      treatment_notes: createForm.treatment_notes || null,
      materials_json: null,
      checklist_json: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    await idb.put("jobs", local);
    await queueMutation("job.create", local);
    setCreateForm({ ...createForm, window_start:"", window_end:"", treatment_notes:"" });
    await loadLocal();
    try { await runSync(); await refresh(); } catch {}
  }

  async function updateJob(id, patch) {
    const row = rows.find(r => r.id === id);
    const merged = { ...row, ...patch, updated_at: new Date().toISOString() };
    await idb.put("jobs", merged);
    await queueMutation("job.update", { id, patch });
    await loadLocal();
    try { await runSync(); await refresh(); } catch {}
  }

  return (
    <div>
      <h1 style={{ marginTop:0 }}>Work Orders</h1>

      <div style={styles.card}>
        <h3 style={{ marginTop:0 }}>Create work order</h3>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:8 }}>
          <select style={styles.inp} value={createForm.customer_id} onChange={(e)=>setCreateForm({ ...createForm, customer_id: e.target.value })}>
            <option value="">Select customer…</option>
            {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input style={styles.inp} type="date" value={createForm.scheduled_date} onChange={(e)=>setCreateForm({ ...createForm, scheduled_date: e.target.value })} />
          <input style={styles.inp} placeholder="Window start (HH:MM)" value={createForm.window_start} onChange={(e)=>setCreateForm({ ...createForm, window_start: e.target.value })} />
          <input style={styles.inp} placeholder="Window end (HH:MM)" value={createForm.window_end} onChange={(e)=>setCreateForm({ ...createForm, window_end: e.target.value })} />
        </div>
        <label style={styles.label}>Notes</label>
        <textarea style={{...styles.inp, minHeight: 70}} value={createForm.treatment_notes} onChange={(e)=>setCreateForm({ ...createForm, treatment_notes: e.target.value })} />
        {err && <p style={{ color:"tomato" }}>{err}</p>}
        <button onClick={createJob} style={{...styles.btn, marginTop:10}}>Create (works offline)</button>
      </div>

      <div style={styles.card}>
        <div style={{ display:"flex", gap:10, flexWrap:"wrap", alignItems:"center" }}>
          <label style={{ color:"#bbb" }}>From <input style={{...styles.inp, width: 170}} type="date" value={from} onChange={(e)=>setFrom(e.target.value)} /></label>
          <label style={{ color:"#bbb" }}>To <input style={{...styles.inp, width: 170}} type="date" value={to} onChange={(e)=>setTo(e.target.value)} /></label>
          <button onClick={refresh} style={styles.btn}>Refresh</button>
        </div>

        {!rows.length ? <p style={{ color:"#bbb", marginTop:10 }}>No work orders in range.</p> : (
          <div style={{ display:"grid", gap:8, marginTop:10 }}>
            {rows.map(j => (
              <JobCard key={j.id} job={j} onUpdate={updateJob} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function JobCard({ job, onUpdate }) {
  const [notes, setNotes] = useState(job.treatment_notes || "");
  useEffect(() => { setNotes(job.treatment_notes || ""); }, [job.id, job.treatment_notes]);

  return (
    <div style={styles.row}>
      <div style={{ flex:1 }}>
        <div style={{ fontWeight:900 }}>{job.scheduled_date} — {job.customer_name || job.customer_id}</div>
        <div style={{ color:"#bbb", fontSize: 13 }}>{job.customer_address || ""}</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop: 8 }}>
          <button style={styles.btn} onClick={()=>onUpdate(job.id, { status:"scheduled" })}>Scheduled</button>
          <button style={styles.btn} onClick={()=>onUpdate(job.id, { status:"in_progress" })}>In progress</button>
          <button style={styles.btn} onClick={()=>onUpdate(job.id, { status:"completed" })}>Completed</button>
          <button style={styles.btn} onClick={()=>onUpdate(job.id, { status:"cancelled" })}>Cancelled</button>
        </div>

        <label style={styles.label}>Work notes</label>
        <textarea style={{...styles.inp, minHeight: 70}} value={notes} onChange={(e)=>setNotes(e.target.value)} />
        <button style={{...styles.btn, marginTop: 8}} onClick={()=>onUpdate(job.id, { treatment_notes: notes })}>Save notes</button>

        <PhotoSection jobId={job.id} />
        <InvoiceQuick jobId={job.id} customerEmail={job.customer_email} />
      </div>

      <div style={{ textAlign:"right", minWidth: 120 }}>
        <div style={{ fontWeight:900 }}>{job.status}</div>
        <div style={{ color:"#bbb", fontSize: 12 }}>{job.window_start ? `${job.window_start}-${job.window_end||""}` : ""}</div>
      </div>
    </div>
  );
}

import { api, queueMutation, runSync } from "../api.js";
import { idb } from "../idb.js";

function PhotoSection({ jobId }) {
  const [photos, setPhotos] = useState([]);
  const [msg, setMsg] = useState("");

  async function refreshPhotos() {
    // local
    const local = (await idb.list("photos")).filter(p => p.job_id === jobId);
    setPhotos(local.sort((a,b)=> (b.created_at||"").localeCompare(a.created_at||"")));
    if (!navigator.onLine) return;
    try {
      const server = await api.photosForJob(jobId);
      await idb.upsertMany("photos", server.map(p => ({
        id: p.id,
        job_id: p.job_id,
        storage_path: p.storage_path,
        caption: p.caption,
        created_at: p.created_at,
        updated_at: p.updated_at,
        url: p.url
      })));
      const merged = (await idb.list("photos")).filter(p => p.job_id === jobId);
      setPhotos(merged.sort((a,b)=> (b.created_at||"").localeCompare(a.created_at||"")));
    } catch {}
  }

  useEffect(() => { refreshPhotos(); }, [jobId]);

  async function addOffline(file) {
    const localId = crypto.randomUUID();
    await idb.photoBlobPut({ localId, jobId, fileName: file.name, contentType: file.type, blob: file, createdAt: new Date().toISOString() });
    await idb.put("photos", {
      id: `local:${localId}`,
      job_id: jobId,
      storage_path: null,
      caption: "Pending upload (offline)",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      url: null
    });
    await refreshPhotos();
    setMsg("Saved offline — will upload when online.");
  }

  async function uploadNow(localId) {
    const row = await idb.photoBlobGet(localId);
    if (!row) return;
    setMsg("Uploading…");

    const { uploadUrl, path, token } = await api.photoUploadUrl({
      job_id: jobId,
      filename: row.fileName,
      content_type: row.contentType
    });

    // PUT to signed URL
    await fetch(uploadUrl, {
      method: "PUT",
      headers: { "content-type": row.contentType },
      body: row.blob
    });

    // Commit to DB
    await api.photoCommit({ job_id: jobId, path });

    // Cleanup local blob + temp photo
    await idb.photoBlobDelete(localId);
    await idb.delete("photos", `local:${localId}`);

    setMsg("Uploaded.");
    await refreshPhotos();
  }

  async function syncPendingUploads() {
    const blobs = await idb.list("photo_blobs");
    const mine = blobs.filter(b => b.jobId === jobId);
    for (const b of mine) {
      await uploadNow(b.localId);
    }
  }

  async function onPick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!navigator.onLine) {
      await addOffline(file);
      return;
    }
    // online path
    const localId = crypto.randomUUID();
    await idb.photoBlobPut({ localId, jobId, fileName: file.name, contentType: file.type, blob: file, createdAt: new Date().toISOString() });
    await uploadNow(localId);
  }

  return (
    <div style={{ marginTop: 14 }}>
      <h4 style={{ margin:"12px 0 6px" }}>Photos</h4>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
        <input type="file" accept="image/*" capture="environment" onChange={onPick} />
        <button style={styles.btn} onClick={refreshPhotos}>Refresh photos</button>
        <button style={styles.btn} onClick={syncPendingUploads} disabled={!navigator.onLine}>Upload pending</button>
        {msg && <span style={{ color:"#bbb", fontSize: 12 }}>{msg}</span>}
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(140px, 1fr))", gap:8, marginTop:10 }}>
        {photos.map(p => (
          <div key={p.id} style={{ border:"1px solid #222", borderRadius:12, overflow:"hidden", background:"#0b0b0b" }}>
            {p.url ? <img src={p.url} alt="" style={{ width:"100%", height:140, objectFit:"cover" }} /> :
              <div style={{ height:140, display:"grid", placeItems:"center", color:"#777", fontSize:12 }}>
                {p.id.startsWith("local:") ? "Pending upload" : "No preview"}
              </div>
            }
            <div style={{ padding:8, color:"#bbb", fontSize: 12 }}>{p.caption || ""}</div>
            {p.id.startsWith("local:") && navigator.onLine && (
              <button style={{...styles.btn, width:"100%", borderRadius:0}} onClick={() => uploadNow(p.id.split(":")[1])}>
                Upload now
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function InvoiceQuick({ jobId, customerEmail }) {
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");
  const [line1, setLine1] = useState({ description: "General Pest Control Service", qty: 1, unit_price_cents: 16900 });

  async function createInvoice() {
    setCreating(true); setMsg("");
    try {
      // offline: queue mutation; online: create immediately
      if (!navigator.onLine) {
        await queueMutation("invoice.create_from_job", { job_id: jobId, items: [line1] });
        setMsg("Invoice queued (offline). It will create when you’re online and synced.");
      } else {
        const { invoice_id } = await api.invoiceFromJob({ job_id: jobId, items: [line1] });
        setMsg(`Invoice created.`);
      }
      await runSync();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div style={{ marginTop: 14 }}>
      <h4 style={{ margin:"12px 0 6px" }}>Invoice</h4>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 90px 140px", gap:8 }}>
        <input style={styles.inp} value={line1.description} onChange={(e)=>setLine1({ ...line1, description:e.target.value })} />
        <input style={styles.inp} type="number" value={line1.qty} onChange={(e)=>setLine1({ ...line1, qty:Number(e.target.value) })} />
        <input style={styles.inp} type="number" value={line1.unit_price_cents} onChange={(e)=>setLine1({ ...line1, unit_price_cents:Number(e.target.value) })} />
      </div>
      <button style={{...styles.btn, marginTop:8}} onClick={createInvoice} disabled={creating}>
        Create invoice (offline ok)
      </button>
      {msg && <div style={{ color:"#bbb", fontSize: 12, marginTop: 6 }}>{msg}</div>}
      {customerEmail ? <div style={{ color:"#777", fontSize: 12 }}>Customer email: {customerEmail}</div> : <div style={{ color:"#777", fontSize: 12 }}>No customer email on file yet.</div>}
    </div>
  );
}
