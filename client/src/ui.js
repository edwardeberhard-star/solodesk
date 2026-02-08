export const styles = {
  page: { fontFamily: "system-ui", color: "white", background: "#0b0b0b", minHeight: "100vh" },
  container: { maxWidth: 1100, margin: "0 auto", padding: 16 },
  card: { border: "1px solid #222", borderRadius: 16, padding: 14, background: "#111", marginBottom: 12 },
  inp: { width:"100%", padding:"10px 12px", borderRadius:10, border:"1px solid #2a2a2a", background:"#0b0b0b", color:"white", outline:"none" },
  btn: { padding:"10px 12px", borderRadius:10, border:"1px solid #2a2a2a", background:"#121212", color:"white", cursor:"pointer" },
  pill: (active) => ({ padding:"10px 12px", borderRadius:999, border:"1px solid #2a2a2a", background: active ? "#1b1b1b" : "#101010", color:"white", cursor:"pointer" }),
  row: { display:"flex", justifyContent:"space-between", gap:10, padding:12, borderRadius:12, border:"1px solid #1f1f1f", background:"#0b0b0b" },
  label: { display:"block", marginTop: 10, color:"#bbb" }
};

export function money(cents) {
  const n = Number(cents || 0);
  return `$${(n / 100).toFixed(2)}`;
}
