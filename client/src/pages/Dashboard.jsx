import React, { useEffect, useState } from "react";
import { api, runSync } from "../api.js";
import { styles, money } from "../ui.js";
import { idb } from "../idb.js";

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  async function load() {
    setErr("");
    try {
      // Try server first
      const d = await api.dashboard();
      setData(d);
      // cache minimal
      await idb.set("dash", d);
    } catch (e) {
      // fallback cached
      const cached = await idb.get("dash");
      if (cached) setData(cached);
      else setErr(e.message);
    }
  }

  useEffect(() => { load(); }, []);

  if (err) return <p style={{ color:"tomato" }}>{err}</p>;
  if (!data) return <p style={{ color:"#bbb" }}>Loading…</p>;

  return (
    <div>
      <h1 style={{ marginTop:0 }}>Dashboard</h1>

      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:12 }}>
        <Card title="Customers" value={data.stats.customers} />
        <Card title="Upcoming jobs" value={data.stats.upcoming_jobs} />
        <Card title="Offline ready" value={navigator.onLine ? "Online" : "Offline"} />
      </div>

      <div style={styles.card}>
        <h3 style={{ marginTop:0 }}>Today’s jobs</h3>
        {data.todaysJobs?.length ? data.todaysJobs.map(j => (
          <div key={j.id} style={{ ...styles.row, marginTop:8 }}>
            <div>
              <div style={{ fontWeight:800 }}>{j.customer_name}</div>
              <div style={{ color:"#bbb" }}>{j.address}</div>
            </div>
            <div style={{ textAlign:"right" }}>
              <div style={{ fontWeight:800 }}>{j.status}</div>
              <div style={{ color:"#bbb" }}>{j.window_start ? `${j.window_start}-${j.window_end || ""}` : ""}</div>
            </div>
          </div>
        )) : <p style={{ color:"#bbb" }}>No jobs today.</p>}
      </div>
    </div>
  );
}

function Card({ title, value }) {
  return (
    <div style={styles.card}>
      <div style={{ color:"#bbb" }}>{title}</div>
      <div style={{ fontSize:24, fontWeight:900 }}>{value}</div>
    </div>
  );
}
