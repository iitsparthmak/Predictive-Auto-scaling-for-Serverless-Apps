import { useState, useEffect, useRef, useCallback } from "react";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Legend,
} from "recharts";

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
  bg0:      "#060910",
  bg1:      "#0b1120",
  bg2:      "#101827",
  surface:  "#131f30",
  surfaceHi:"#1a2a3f",
  border:   "#1e3050",
  borderHi: "#2a4060",
  text:     "#d4e8ff",
  muted:    "#4a6a8a",
  dim:      "#2a4060",

  teal:     "#00d4c8",
  blue:     "#3d9eff",
  amber:    "#f0a500",
  red:      "#f04060",
  green:    "#30d48a",
  violet:   "#9d6fff",
  pink:     "#f060a0",
};

const font = {
  mono:  "'JetBrains Mono', 'Fira Code', monospace",
  sans:  "'DM Sans', sans-serif",
  display: "'Syne', sans-serif",
};

// ─── Utilities ────────────────────────────────────────────────────────────────
const BASE = "http://localhost:8000";
const api = (path, opts) => fetch(BASE + path, opts).then(r => r.json()).catch(() => null);

const fmt = {
  traffic: v => v >= 1000 ? `${(v/1000).toFixed(1)}k` : String(v),
  cost:    v => `$${Number(v).toFixed(4)}`,
  pct:     v => `${v}%`,
};

const severity = {
  low:      { color: T.green,  bg: T.green  + "18" },
  medium:   { color: T.amber,  bg: T.amber  + "18" },
  high:     { color: T.red,    bg: T.red    + "18" },
  critical: { color: T.pink,   bg: T.pink   + "18" },
};

// ─── Reusable UI ──────────────────────────────────────────────────────────────
function Card({ children, style, glow }) {
  return (
    <div style={{
      background: T.surface,
      border: `1px solid ${T.border}`,
      borderRadius: 14,
      padding: "18px 20px",
      position: "relative",
      overflow: "hidden",
      ...(glow ? { boxShadow: `0 0 32px ${glow}18, inset 0 0 0 1px ${glow}28` } : {}),
      ...style,
    }}>
      {children}
    </div>
  );
}

function Label({ children, style }) {
  return (
    <div style={{
      fontFamily: font.mono, fontSize: 10, letterSpacing: "0.18em",
      textTransform: "uppercase", color: T.muted, marginBottom: 10,
      ...style,
    }}>{children}</div>
  );
}

function KPI({ label, value, unit, color, sub, delta }) {
  return (
    <Card glow={color} style={{ flex: 1, minWidth: 140 }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2,
        background: `linear-gradient(90deg, transparent 0%, ${color} 50%, transparent 100%)` }} />
      <Label>{label}</Label>
      <div style={{ fontFamily: font.mono, fontSize: 28, fontWeight: 700,
        color, lineHeight: 1.1, letterSpacing: "-0.02em" }}>
        {value}
        {unit && <span style={{ fontSize: 12, color: T.muted, fontWeight: 400,
          marginLeft: 3 }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontFamily: font.sans, fontSize: 11, color: T.muted, marginTop: 5 }}>{sub}</div>}
      {delta !== undefined && (
        <div style={{ fontFamily: font.mono, fontSize: 10, marginTop: 4,
          color: delta >= 0 ? T.green : T.red }}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}%
        </div>
      )}
    </Card>
  );
}

function ModeBtn({ label, active, color, onClick, sub }) {
  return (
    <button onClick={onClick} style={{
      background: active ? `${color}18` : "transparent",
      border: `1px solid ${active ? color : T.border}`,
      color: active ? color : T.muted,
      borderRadius: 9, padding: "8px 18px",
      fontFamily: font.mono, fontSize: 11, cursor: "pointer",
      letterSpacing: "0.12em", textTransform: "uppercase",
      transition: "all 0.18s",
      boxShadow: active ? `0 0 16px ${color}30` : "none",
    }}>
      {label}
      {sub && <div style={{ fontSize: 9, marginTop: 2, opacity: 0.7 }}>{sub}</div>}
    </button>
  );
}

const CustomTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: T.bg2, border: `1px solid ${T.border}`,
      borderRadius: 10, padding: "10px 14px",
      fontFamily: font.mono, fontSize: 10, color: T.text }}>
      <div style={{ color: T.muted, marginBottom: 5 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color, marginBottom: 2 }}>
          {p.name}: <b>{typeof p.value === "number" ? p.value.toLocaleString() : p.value}</b>
        </div>
      ))}
    </div>
  );
};

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [status, setStatus]     = useState(null);
  const [liveData, setLiveData] = useState([]);
  const [forecast, setForecast] = useState([]);
  const [history, setHistory]   = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [events, setEvents]     = useState([]);
  const [savings, setSavings]   = useState(null);
  const [mode, setMode]         = useState("balanced");
  const [dataset, setDataset]   = useState("wikipedia");
  const [loading, setLoading]   = useState(true);
  const [paused, setPaused]     = useState(false);
  const [connErr, setConnErr]   = useState(false);
  const [switching, setSwitching] = useState(false);
  const intervalRef = useRef(null);
  const tickRef     = useRef(0);

  // Init
  useEffect(() => {
    const init = async () => {
      const s = await api("/api/status");
      if (!s) { setConnErr(true); setLoading(false); return; }
      setStatus(s);
      setMode(s.mode || "balanced");

      const [fc, hist] = await Promise.all([
        api("/api/forecast"),
        api("/api/history"),
      ]);
      if (fc?.data) setForecast(fc.data.slice(-48).map((d, i) => ({
        ...d, label: `+${i}h`,
      })));
      if (hist?.data) setHistory(hist.data.map((d, i) => ({
        ...d, label: `D-${hist.data.length - i}`,
      })));
      setLoading(false);
    };
    init();
  }, []);

  // Live tick loop
  const doTick = useCallback(async () => {
    if (paused) return;
    const res = await api("/api/tick");
    if (!res?.ready) return;
    tickRef.current++;
    setLiveData(prev => [...prev.slice(-59), {
      ...res.point,
      label: `T${res.point.tick}`,
    }]);
    if (res.analysis) setAnalysis(res.analysis);
    if (res.events)   setEvents(res.events);
    if (res.savings)  setSavings(res.savings);
  }, [paused]);

  useEffect(() => {
    if (loading || connErr) return;
    intervalRef.current = setInterval(doTick, 1000);
    return () => clearInterval(intervalRef.current);
  }, [loading, connErr, doTick]);

  const handleModeChange = async (m) => {
    setMode(m);
    await api(`/api/mode/${m}`, { method: "POST" });
  };

  const handleDatasetChange = async (d) => {
    setSwitching(true);
    setDataset(d);
    setLiveData([]);
    await api(`/api/dataset/${d}`, { method: "POST" });
    const [fc, hist] = await Promise.all([
      api("/api/forecast"), api("/api/history"),
    ]);
    if (fc?.data) setForecast(fc.data.slice(-48).map((d, i) => ({ ...d, label: `+${i}h` })));
    if (hist?.data) setHistory(hist.data.map((d, i) => ({ ...d, label: `D-${hist.data.length - i}` })));
    setSwitching(false);
  };

  const latest     = liveData[liveData.length - 1];
  const prev       = liveData[liveData.length - 2];
  const delta      = latest && prev ? ((latest.traffic - prev.traffic) / Math.max(prev.traffic, 1)) * 100 : 0;
  const sev        = severity[analysis?.severity || "low"];
  const geminiOk   = status?.gemini_configured;

  // ── Error State ──
  if (connErr) return (
    <div style={{ minHeight: "100vh", background: T.bg0, display: "flex",
      alignItems: "center", justifyContent: "center", fontFamily: font.mono, color: T.muted }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 16 }}>⚠</div>
        <div style={{ color: T.red, fontSize: 14, marginBottom: 8 }}>Backend not reachable</div>
        <div style={{ fontSize: 11 }}>Make sure the backend is running on port 8000</div>
        <div style={{ fontSize: 11, marginTop: 4 }}>Run: <span style={{ color: T.teal }}>bash run.sh</span></div>
      </div>
    </div>
  );

  // ── Loading State ──
  if (loading) return (
    <div style={{ minHeight: "100vh", background: T.bg0, display: "flex",
      alignItems: "center", justifyContent: "center", fontFamily: font.mono, color: T.muted }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 48, height: 48, border: `2px solid ${T.border}`,
          borderTop: `2px solid ${T.teal}`, borderRadius: "50%",
          animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
        <div style={{ fontSize: 11, letterSpacing: "0.2em" }}>LOADING DATASET & TRAINING MODEL...</div>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: T.bg0, color: T.text,
      fontFamily: font.sans,
      backgroundImage: `radial-gradient(ellipse at 15% 0%, ${T.teal}07 0%, transparent 55%),
        radial-gradient(ellipse at 85% 100%, ${T.violet}06 0%, transparent 55%)`,
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=DM+Sans:wght@400;500;600&family=Syne:wght@700;800&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: ${T.bg0}; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        @keyframes slideIn { from{opacity:0;transform:translateY(-6px)} to{opacity:1;transform:translateY(0)} }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: ${T.bg0}; }
        ::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 4px; }
      `}</style>

      <div style={{ maxWidth: 1400, margin: "0 auto", padding: "20px 24px" }}>

        {/* ── Header ── */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
          marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 3 }}>
              <div style={{ width: 9, height: 9, borderRadius: "50%",
                background: T.teal, boxShadow: `0 0 10px ${T.teal}`,
                animation: "pulse 1.8s ease-in-out infinite" }} />
              <h1 style={{ fontFamily: font.display, fontSize: 20, fontWeight: 800,
                letterSpacing: "0.04em", color: T.text }}>
                AutoScale <span style={{ color: T.teal }}>·</span> Predictor
              </h1>
            </div>
            <div style={{ fontFamily: font.mono, fontSize: 10, color: T.muted,
              letterSpacing: "0.15em" }}>
              SERVERLESS TRAFFIC INTELLIGENCE &nbsp;·&nbsp; {status?.dataset || "—"}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {/* Dataset switcher */}
            <div style={{ display: "flex", gap: 6 }}>
              {["wikipedia", "taxi"].map(d => (
                <ModeBtn key={d} label={d === "wikipedia" ? "Wikipedia" : "NYC Taxi"}
                  active={dataset === d} color={T.blue}
                  onClick={() => handleDatasetChange(d)} />
              ))}
            </div>

            {/* Gemini status */}
            <div style={{ fontFamily: font.mono, fontSize: 10,
              color: geminiOk ? T.green : T.amber,
              background: geminiOk ? T.green + "15" : T.amber + "15",
              border: `1px solid ${geminiOk ? T.green : T.amber}30`,
              borderRadius: 7, padding: "5px 10px" }}>
              {geminiOk ? "✦ GEMINI LIVE" : "⚠ ADD GEMINI KEY"}
            </div>

            {/* Pause */}
            <button onClick={() => setPaused(p => !p)} style={{
              background: paused ? `${T.amber}18` : `${T.red}10`,
              border: `1px solid ${paused ? T.amber : T.border}`,
              color: paused ? T.amber : T.muted,
              borderRadius: 9, padding: "7px 16px",
              fontFamily: font.mono, fontSize: 10, cursor: "pointer",
              letterSpacing: "0.12em",
            }}>
              {paused ? "▶ RESUME" : "⏸ PAUSE"}
            </button>
          </div>
        </div>

        {/* ── Scaling Mode ── */}
        <Card style={{ marginBottom: 16, padding: "12px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <Label style={{ marginBottom: 0 }}>SCALING STRATEGY</Label>
            <div style={{ display: "flex", gap: 7 }}>
              {[
                { key: "economy",     color: T.green,  rate: "$0.012", buf: "1.1×" },
                { key: "balanced",    color: T.teal,   rate: "$0.018", buf: "1.25×" },
                { key: "performance", color: T.amber,  rate: "$0.026", buf: "1.5×" },
              ].map(m => (
                <ModeBtn key={m.key} label={m.key}
                  sub={`${m.buf} · ${m.rate}/pod/hr`}
                  active={mode === m.key} color={m.color}
                  onClick={() => handleModeChange(m.key)} />
              ))}
            </div>
            {switching && (
              <div style={{ fontFamily: font.mono, fontSize: 10, color: T.muted,
                animation: "pulse 1s infinite" }}>switching dataset...</div>
            )}
          </div>
        </Card>

        {/* ── KPIs ── */}
        <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <KPI label="Live Traffic" value={latest ? fmt.traffic(latest.traffic) : "—"}
            unit="req/s" color={T.teal} delta={delta} />
          <KPI label="Predicted" value={latest ? fmt.traffic(latest.predicted) : "—"}
            unit="req/s" color={T.violet} sub="next period" />
          <KPI label="Active Pods" value={latest?.instances ?? "—"}
            unit="pods" color={T.blue}
            sub={savings ? `vs ${savings.naive_instances} naive` : ""} />
          <KPI label="Cost / hr" value={latest ? `$${(latest.cost_hr).toFixed(3)}` : "—"}
            unit="" color={T.amber}
            sub={latest ? `total: ${fmt.cost(latest.total_cost)}` : ""} />
          <KPI label="Cost Saved" value={savings ? `${savings.saved_percent}%` : "—"}
            unit="" color={T.green} sub="vs overprovisioning" />
        </div>

        {/* ── AI Analysis Banner ── */}
        {analysis && (
          <div style={{ animation: "slideIn 0.3s ease", marginBottom: 16,
            background: sev.bg, border: `1px solid ${sev.color}30`,
            borderRadius: 12, padding: "12px 18px",
            display: "flex", alignItems: "flex-start", gap: 14 }}>
            <span style={{ fontSize: 22, lineHeight: 1 }}>{analysis.icon}</span>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 4 }}>
                <span style={{ fontFamily: font.mono, fontSize: 10, color: sev.color,
                  letterSpacing: "0.15em", textTransform: "uppercase" }}>
                  {analysis.severity} severity &nbsp;·&nbsp; {analysis.traffic_trend}
                </span>
                <span style={{ fontFamily: font.mono, fontSize: 9, color: T.muted }}>
                  via {analysis.source?.toUpperCase()}
                </span>
              </div>
              <div style={{ fontFamily: font.sans, fontSize: 13, color: T.text, marginBottom: 3 }}>
                {analysis.summary}
              </div>
              <div style={{ fontFamily: font.sans, fontSize: 12, color: T.muted }}>
                💡 {analysis.recommendation}
              </div>
            </div>
          </div>
        )}

        {/* ── Live Traffic Chart ── */}
        <Card style={{ marginBottom: 16 }} glow={T.teal}>
          <Label>LIVE TRAFFIC — ACTUAL vs PREDICTED (last 60 ticks)</Label>
          <ResponsiveContainer width="100%" height={190}>
            <AreaChart data={liveData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="gT" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={T.teal}   stopOpacity={0.25} />
                  <stop offset="95%" stopColor={T.teal}   stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gP" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={T.violet} stopOpacity={0.2} />
                  <stop offset="95%" stopColor={T.violet} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
              <XAxis dataKey="label" tick={{ fill: T.muted, fontSize: 8, fontFamily: font.mono }}
                interval={9} />
              <YAxis tick={{ fill: T.muted, fontSize: 8, fontFamily: font.mono }} />
              <Tooltip content={<CustomTip />} />
              <Area type="monotone" dataKey="traffic" name="actual"
                stroke={T.teal} strokeWidth={2} fill="url(#gT)" dot={false} />
              <Area type="monotone" dataKey="predicted" name="predicted"
                stroke={T.violet} strokeWidth={1.5} strokeDasharray="5 3"
                fill="url(#gP)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </Card>

        {/* ── Row: Forecast + Instances + Events ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1.2fr 1fr",
          gap: 14, marginBottom: 16 }}>

          {/* Prophet Forecast */}
          <Card glow={T.blue}>
            <Label>PROPHET 24H FORECAST</Label>
            <ResponsiveContainer width="100%" height={170}>
              <AreaChart data={forecast} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gFc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor={T.blue} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={T.blue} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                <XAxis dataKey="label" tick={{ fill: T.muted, fontSize: 8 }} interval={5} />
                <YAxis tick={{ fill: T.muted, fontSize: 8 }} />
                <Tooltip content={<CustomTip />} />
                <Area type="monotone" dataKey="yhat" name="forecast"
                  stroke={T.blue} strokeWidth={2} fill="url(#gFc)" dot={false} />
                <Area type="monotone" dataKey="yhat_upper" name="upper bound"
                  stroke={T.blue} strokeWidth={0} strokeDasharray="3 2"
                  fill={T.blue + "10"} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </Card>

          {/* Instances + Cost */}
          <Card glow={T.amber}>
            <Label>INSTANCES & COST/HR</Label>
            <ResponsiveContainer width="100%" height={170}>
              <LineChart data={liveData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                <XAxis dataKey="label" tick={{ fill: T.muted, fontSize: 8 }} interval={9} />
                <YAxis yAxisId="l" tick={{ fill: T.muted, fontSize: 8 }} />
                <YAxis yAxisId="r" orientation="right" tick={{ fill: T.muted, fontSize: 8 }} />
                <Tooltip content={<CustomTip />} />
                <Line yAxisId="l" type="stepAfter" dataKey="instances" name="pods"
                  stroke={T.green} strokeWidth={2.5} dot={false} />
                <Line yAxisId="r" type="monotone" dataKey="cost_hr" name="$/hr"
                  stroke={T.amber} strokeWidth={1.5} strokeDasharray="4 2" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </Card>

          {/* Scaling Events */}
          <Card glow={T.violet}>
            <Label>SCALING EVENTS</Label>
            {events.length === 0 && (
              <div style={{ color: T.muted, fontSize: 11, fontFamily: font.mono,
                paddingTop: 20 }}>Monitoring... no events yet</div>
            )}
            <div style={{ maxHeight: 160, overflowY: "auto" }}>
              {events.map((ev, i) => (
                <div key={i} style={{
                  display: "flex", alignItems: "flex-start", gap: 10,
                  padding: "8px 0",
                  borderBottom: `1px solid ${T.border}`,
                  opacity: Math.max(0.3, 1 - i * 0.1),
                }}>
                  <div style={{
                    width: 7, height: 7, borderRadius: "50%", marginTop: 3,
                    flexShrink: 0,
                    background: ev.direction === "up" ? T.green : ev.direction === "down" ? T.red : T.muted,
                    boxShadow: `0 0 6px ${ev.direction === "up" ? T.green : T.red}`,
                  }} />
                  <div>
                    <div style={{ fontFamily: font.mono, fontSize: 10,
                      color: ev.direction === "up" ? T.green : ev.direction === "down" ? T.red : T.muted }}>
                      {ev.direction === "up" ? "↑ SCALE UP" : ev.direction === "down" ? "↓ SCALE DOWN" : "— STABLE"}
                      &nbsp; {ev.from}→{ev.to} pods
                    </div>
                    <div style={{ fontFamily: font.sans, fontSize: 10, color: T.muted, marginTop: 1 }}>
                      {ev.traffic?.toLocaleString()} req/s · T+{ev.tick}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* ── Historical Dataset Chart ── */}
        <Card glow={T.pink} style={{ marginBottom: 16 }}>
          <Label>HISTORICAL DATASET — {status?.dataset || "Training Data"}</Label>
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={history.slice(-30)} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
              <XAxis dataKey="label" tick={{ fill: T.muted, fontSize: 8 }} interval={4} />
              <YAxis tick={{ fill: T.muted, fontSize: 8 }} />
              <Tooltip content={<CustomTip />} />
              <Bar dataKey="y" name="traffic" fill={T.pink} opacity={0.7} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        {/* ── Gemini API Key Setup Guide ── */}
        {!geminiOk && (
          <Card style={{ marginBottom: 16, borderColor: T.amber + "50",
            background: T.amber + "08" }}>
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
              <div style={{ fontSize: 24 }}>🔑</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: font.display, fontSize: 13, fontWeight: 700,
                  color: T.amber, marginBottom: 10 }}>
                  Connect Gemini AI — 3 Steps
                </div>
                {[
                  { n: 1, text: "Go to", link: "https://aistudio.google.com/app/apikey", label: "aistudio.google.com/app/apikey" },
                  { n: 2, text: 'Click "Create API Key" → Copy the key' },
                  { n: 3, text: 'Open config.env → replace YOUR_GEMINI_API_KEY_HERE → restart run.sh' },
                ].map(s => (
                  <div key={s.n} style={{ display: "flex", gap: 10, alignItems: "flex-start",
                    marginBottom: 7 }}>
                    <div style={{ width: 20, height: 20, borderRadius: "50%",
                      background: T.amber + "25", border: `1px solid ${T.amber}50`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontFamily: font.mono, fontSize: 9, color: T.amber, flexShrink: 0 }}>
                      {s.n}
                    </div>
                    <div style={{ fontFamily: font.sans, fontSize: 12, color: T.muted, paddingTop: 2 }}>
                      {s.text} {s.link && (
                        <a href={s.link} target="_blank" rel="noreferrer"
                          style={{ color: T.teal }}>
                          {s.label}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        )}

        {/* ── Footer ── */}
        <div style={{ textAlign: "center", fontFamily: font.mono, fontSize: 9,
          color: T.dim, letterSpacing: "0.18em", paddingBottom: 16 }}>
          AUTOSCALE PREDICTOR · FUSION FEST AI · PROPHET + GEMINI + FASTAPI + REACT
          &nbsp;·&nbsp; TICK {tickRef.current}
        </div>

      </div>
    </div>
  );
}
