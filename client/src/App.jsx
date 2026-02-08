import React, { useEffect, useState } from "react";
import { api, auth, runSync } from "./api.js";
import { styles } from "./ui.js";
import Dashboard from "./pages/Dashboard.jsx";
import Customers from "./pages/Customers.jsx";
import Jobs from "./pages/Jobs.jsx";
import Invoices from "./pages/Invoices.jsx";
import Settings from "./pages/Settings.jsx";

export default function App() {
  const [boot, setBoot] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [syncMsg, setSyncMsg] = useState("");

  useEffect(() => {
    api.bootstrap().then(setBoot).catch(() => setBoot({ ownerExists: true }));
  }, []);

  // periodic sync
  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const r = await runSync();
        if (alive && r.ok) setSyncMsg(`Synced (${r.cleared} queued)`);
        else if (alive && r.reason === "offline") setSyncMsg("Offline mode");
      } catch {
        if (alive) setSyncMsg("Sync error (will retry)");
      }
    }
    tick();
    const id = setInterval(tick, 15000);
    window.addEventListener("online", tick);
    return () => { alive = false; clearInterval(id); window.removeEventListener("online", tick); };
  }, []);

  const authed = !!auth.token();

  if (!boot) return <div style={{...styles.page, display:"grid", placeItems:"center"}}><p style={{color:"#bbb"}}>Loading…</p></div>;

  if (!boot.ownerExists) return <Auth mode="register" />;

  if (!authed) return <Auth mode="login" />;

  return (
    <div style={styles.page}>
      <TopNav page={page} setPage={setPage} syncMsg={syncMsg} />
      <div style={styles.container}>
        {page === "dashboard" && <Dashboard />}
        {page === "customers" && <Customers />}
        {page === "jobs" && <Jobs />}
        {page === "invoices" && <Invoices />}
        {page === "settings" && <Settings />}
      </div>
    </div>
  );
}

function TopNav({ page, setPage, syncMsg }) {
  const tabs = [
    ["dashboard", "Dashboard"],
    ["customers", "Customers"],
    ["jobs", "Work Orders"],
    ["invoices", "Invoices"],
    ["settings", "Settings"]
  ];
  return (
    <div style={{ position:"sticky", top:0, background:"#0b0b0b", borderBottom:"1px solid #222", zIndex: 10 }}>
      <div style={{ maxWidth:1100, margin:"0 auto", padding:12, display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setPage(k)} style={styles.pill(page===k)}>{label}</button>
        ))}
        <div style={{ flex:1 }} />
        <div style={{ color:"#bbb", fontSize: 12 }}>{syncMsg}</div>
        <button onClick={() => { auth.clear(); window.location.reload(); }} style={styles.btn}>Log out</button>
      </div>
    </div>
  );
}

function Auth({ mode }) {
  const [email, setEmail] = useState("owner@solodesk.local");
  const [password, setPassword] = useState("ChangeMe123!");
  const [err, setErr] = useState("");

  async function submit() {
    setErr("");
    try {
      const fn = mode === "register" ? api.register : api.login;
      const res = await fn({ email, password });
      auth.setToken(res.token);
      window.location.reload();
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <div style={{ minHeight:"100vh", background:"#0b0b0b", color:"white", display:"grid", placeItems:"center", padding:16 }}>
      <div style={{ width:"100%", maxWidth:420, border:"1px solid #222", borderRadius:16, padding:18, background:"#111" }}>
        <h2 style={{ margin:0 }}>{mode === "register" ? "Create owner login" : "Login"}</h2>
        <p style={{ color:"#bbb" }}>SoloDesk (offline + sync)</p>

        <label style={styles.label}>Email</label>
        <input value={email} onChange={(e)=>setEmail(e.target.value)} style={styles.inp} />

        <label style={styles.label}>Password</label>
        <input type="password" value={password} onChange={(e)=>setPassword(e.target.value)} style={styles.inp} />

        {err && <p style={{ color:"tomato" }}>{err}</p>}
        <button onClick={submit} style={{...styles.btn, width:"100%", marginTop:12}}>
          {mode === "register" ? "Create account" : "Login"}
        </button>

        <p style={{ color:"#777", fontSize:12, marginTop:10 }}>
          Tip: Use a real email & strong password when deployed.
        </p>
      </div>
    </div>
  );
}
