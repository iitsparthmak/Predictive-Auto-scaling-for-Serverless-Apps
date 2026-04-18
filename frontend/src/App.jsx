import { useState, useEffect, useRef, useCallback } from "react";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { T, font, api, fmt, SEV, GLOBAL_CSS } from "./tokens.js";
import { Card, Label, KPI, Btn, ActionBtn, Spinner, CustomTip, SectionTitle, Badge } from "./ui.jsx";
import { GeminiApiPanel, ProjectAnalysisPanel, SuggestionsPanel } from "./GeminiPanels.jsx";
import { ModelTrainingPanel } from "./TrainingPanel.jsx";
import { Chatbot } from "./Chatbot.jsx";

const TABS = ["Dashboard", "Training Lab", "Gemini AI", "Datasets", "Report"];

export default function App() {
  const [tab, setTab] = useState("Dashboard");
  const [status, setStatus]   = useState(null);
  const [liveData, setLive]   = useState([]);
  const [forecast, setFc]     = useState([]);
  const [history, setHist]    = useState([]);
  const [analysis, setAnal]   = useState(null);
  const [events, setEvts]     = useState([]);
  const [savings, setSavings] = useState(null);
  const [mode, setMode]       = useState("balanced");
  const [dataset, setDs]      = useState("wikipedia");
  const [availDs, setAvailDs] = useState({});
  const [loading, setLoad]    = useState(true);
  const [paused, setPaused]   = useState(false);
  const [connErr, setErr]     = useState(false);
  const [switching, setSw]    = useState(false);
  const iRef = useRef(null);
  const tickRef = useRef(0);

  useEffect(() => {
    const init = async () => {
      const s = await api("/api/status");
      if (!s) { setErr(true); setLoad(false); return; }
      setStatus(s); setMode(s.mode || "balanced"); setDs("wikipedia");
      const [fc, hist, ds] = await Promise.all([
        api("/api/forecast"), api("/api/history"), api("/api/datasets"),
      ]);
      if (fc?.data) setFc(fc.data.slice(-48).map((d, i) => ({ ...d, label: `+${i}h` })));
      if (hist?.data) setHist(hist.data.map((d, i) => ({ ...d, label: `D-${hist.data.length - i}` })));
      if (ds?.datasets) setAvailDs(ds.datasets);
      setLoad(false);
    };
    init();
  }, []);

  const doTick = useCallback(async () => {
    if (paused) return;
    const res = await api("/api/tick");
    if (!res?.ready) return;
    tickRef.current++;
    setLive(prev => [...prev.slice(-59), { ...res.point, label: `T${res.point.tick}` }]);
    if (res.analysis) setAnal(res.analysis);
    if (res.events)   setEvts(res.events);
    if (res.savings)  setSavings(res.savings);
    // Refresh status every 30 ticks
    if (tickRef.current % 30 === 0) {
      const s = await api("/api/status");
      if (s) setStatus(s);
    }
  }, [paused]);

  useEffect(() => {
    if (loading || connErr) return;
    iRef.current = setInterval(doTick, 1000);
    return () => clearInterval(iRef.current);
  }, [loading, connErr, doTick]);

  const handleMode = async m => {
    setMode(m);
    await api(`/api/mode/${m}`, { method: "POST" });
  };

  const handleDs = async d => {
    setSw(true); setDs(d); setLive([]);
    await api(`/api/dataset/${d}`, { method: "POST" });
    const [fc2, h2] = await Promise.all([api("/api/forecast"), api("/api/history")]);
    if (fc2?.data) setFc(fc2.data.slice(-48).map((dd, i) => ({ ...dd, label: `+${i}h` })));
    if (h2?.data) setHist(h2.data.map((dd, i) => ({ ...dd, label: `D-${h2.data.length - i}` })));
    setSw(false);
  };

  const handleKeySet = async () => {
    const s = await api("/api/status");
    if (s) setStatus(s);
  };

  const handleApplied = async () => {
    const [s, ds, m] = await Promise.all([
      api("/api/status"), 
      api("/api/datasets"),
      api("/api/models")
    ]);
    if (s) setStatus(s);
    if (ds?.datasets) setAvailDs(ds.datasets);
  };

  const handleSaveReport = () => {
    const lines = [
      `AUTOSCALE PREDICTOR - SYSTEM REPORT`,
      `Generated: ${new Date().toLocaleString()}`,
      `==========================================`,
      ``,
      `--- CONFIGURATION ---`,
      `Dataset in use: ${status?.dataset || "N/A"}`,
      `Live Serving Model: ${(status?.model || "N/A").toUpperCase()}`,
      `Scaling Strategy Mode: ${mode.toUpperCase()}`,
      ``,
      `--- LIVE METRICS ---`,
      `Current Traffic: ${latest?.traffic?.toFixed(2)} req/s`,
      `Active Serverless Pods: ${latest?.instances}`,
      `Current Cost Ratio: $${latest?.cost_hr?.toFixed(3)}/hr`,
      ``,
      `--- GEMINI AI ANALYSIS ---`,
      `System Score: ${analysis?.overall_score || "N/A"}/100`,
      `Assessment: ${analysis?.model_assessment || "N/A"}`,
      `AI Strengths Highlight: ${(analysis?.strengths || []).join(", ") || "None"}`,
      `AI Weaknesses Raised: ${(analysis?.weaknesses || []).join(", ") || "None"}`
    ];
    const file = new Blob([lines.join("\\n")], { type: "text/plain" });
    const element = document.createElement("a");
    element.href = URL.createObjectURL(file);
    element.download = "Predictor_Report.txt";
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const latest  = liveData[liveData.length - 1];
  const prev    = liveData[liveData.length - 2];
  const delta   = latest && prev ? ((latest.traffic - prev.traffic) / Math.max(prev.traffic, 1)) * 100 : 0;
  const sev     = SEV[analysis?.severity || "low"];
  const gemOk   = status?.gemini_configured;

  if (connErr) return (
    <div style={{ minHeight:"100vh", background:T.bg0, display:"flex",
      alignItems:"center", justifyContent:"center", fontFamily:font.mono, color:T.muted }}>
      <style>{GLOBAL_CSS}</style>
      <div style={{ textAlign:"center" }}>
        <div style={{ fontSize:48, marginBottom:16 }}>⚠</div>
        <div style={{ color:T.red, fontSize:14, marginBottom:8 }}>Backend not reachable</div>
        <div style={{ fontSize:11 }}>Make sure backend is running on port 8000</div>
        <div style={{ fontSize:11, marginTop:4, color:T.teal }}>Run: .\run.ps1</div>
      </div>
    </div>
  );

  if (loading) return (
    <div style={{ minHeight:"100vh", background:T.bg0, display:"flex",
      alignItems:"center", justifyContent:"center" }}>
      <style>{GLOBAL_CSS}</style>
      <div style={{ textAlign:"center" }}>
        <Spinner size={52} color={T.teal} />
        <div style={{ fontFamily:font.mono, fontSize:11, color:T.muted,
          letterSpacing:"0.2em", marginTop:16 }}>LOADING DATASET & TRAINING MODEL…</div>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight:"100vh", background:T.bg0, color:T.text, fontFamily:font.sans,
      backgroundImage:`radial-gradient(ellipse at 10% 0%,${T.teal}07 0%,transparent 50%),
        radial-gradient(ellipse at 90% 100%,${T.violet}07 0%,transparent 50%)` }}>
      <style>{GLOBAL_CSS}</style>

      <div style={{ maxWidth:1480, margin:"0 auto", padding:"20px 24px" }}>
        {/* ── HEADER ── */}
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
          marginBottom:22, flexWrap:"wrap", gap:12 }}>
          <div style={{ display:"flex", alignItems:"center", gap:14 }}>
            <div style={{ position:"relative" }}>
              <div style={{ width:40, height:40, borderRadius:12,
                background:`linear-gradient(135deg,${T.teal}40,${T.violet}30)`,
                border:`1px solid ${T.teal}40`, display:"flex", alignItems:"center",
                justifyContent:"center", fontSize:20 }}>⚡</div>
              <div style={{ position:"absolute", bottom:-2, right:-2, width:9, height:9,
                borderRadius:"50%", background:T.teal,
                animation:"pulse 1.8s ease-in-out infinite",
                boxShadow:`0 0 8px ${T.teal}` }} />
            </div>
            <div>
              <div style={{ fontFamily:font.display, fontSize:22, fontWeight:700,
                letterSpacing:"-0.01em", color:T.text }}>
                AutoScale <span style={{ color:T.teal }}>Predictor</span>
              </div>
              <div style={{ fontFamily:font.mono, fontSize:10, color:T.muted,
                letterSpacing:"0.14em" }}>
                SERVERLESS TRAFFIC INTELLIGENCE · {status?.dataset || "—"}
              </div>
            </div>
          </div>
          <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
            <div style={{ fontFamily:font.mono, fontSize:9,
              color: gemOk ? T.green : T.amber,
              background: gemOk ? T.green+"14" : T.amber+"14",
              border:`1px solid ${gemOk ? T.green : T.amber}30`,
              borderRadius:7, padding:"5px 10px" }}>
              {gemOk ? "✦ GEMINI LIVE" : "⚠ ADD GEMINI KEY"}
            </div>
            <div style={{ fontFamily:font.mono, fontSize:9, color:T.blue,
              background:T.blue+"14", border:`1px solid ${T.blue}30`,
              borderRadius:7, padding:"5px 10px" }}>
              MODEL: {(status?.model || "prophet").toUpperCase()}
            </div>
            <button onClick={() => setPaused(p => !p)} style={{
              background: paused ? `${T.amber}18` : `${T.red}10`,
              border:`1px solid ${paused ? T.amber : T.border}`,
              color: paused ? T.amber : T.muted,
              borderRadius:9, padding:"7px 16px",
              fontFamily:font.mono, fontSize:10, cursor:"pointer", letterSpacing:"0.12em",
            }}>
              {paused ? "▶ RESUME" : "⏸ PAUSE"}
            </button>
          </div>
        </div>

        {/* ── TAB NAV ── */}
        <div style={{ display:"flex", gap:6, marginBottom:20, borderBottom:`1px solid ${T.border}`,
          paddingBottom:-1 }}>
          {TABS.map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              background: tab===t ? `${T.teal}14` : "transparent",
              border:"none",
              borderBottom:`2px solid ${tab===t ? T.teal : "transparent"}`,
              color: tab===t ? T.teal : T.muted,
              padding:"10px 18px",
              fontFamily:font.sans, fontSize:13, fontWeight:600, cursor:"pointer",
              transition:"all 0.18s", borderRadius:"8px 8px 0 0",
            }}>{t}</button>
          ))}
          <div style={{ flex:1 }} />
          <div style={{ fontFamily:font.mono, fontSize:9, color:T.dim,
            alignSelf:"center", paddingRight:4 }}>
            TICK {tickRef.current} {switching && "· switching…"}
          </div>
        </div>

        {/* ══════════════════════════════════════════════════
            TAB: DASHBOARD
        ══════════════════════════════════════════════════ */}
        {tab === "Dashboard" && (
          <>
            {/* Scaling mode */}
            <Card style={{ marginBottom:14, padding:"12px 18px" }}>
              <div style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" }}>
                <Label style={{ marginBottom:0 }}>SCALING STRATEGY</Label>
                <div style={{ display:"flex", gap:7 }}>
                  {[
                    { key:"economy",     color:T.green,  buf:"1.1×", rate:"$0.012" },
                    { key:"balanced",    color:T.teal,   buf:"1.25×",rate:"$0.018" },
                    { key:"performance", color:T.amber,  buf:"1.5×", rate:"$0.026" },
                  ].map(m => (
                    <Btn key={m.key} label={m.key}
                      sub={`${m.buf} · ${m.rate}/pod/hr`}
                      active={mode===m.key} color={m.color}
                      onClick={() => handleMode(m.key)} />
                  ))}
                </div>
              </div>
            </Card>

            {/* KPIs */}
            <div style={{ display:"flex", gap:12, marginBottom:14, flexWrap:"wrap" }}>
              <KPI label="Live Traffic" value={latest ? fmt.traffic(latest.traffic) : "—"}
                unit="req/s" color={T.teal} delta={delta} />
              <KPI label="Predicted" value={latest ? fmt.traffic(latest.predicted) : "—"}
                unit="req/s" color={T.violet} sub="next period" />
              <KPI label="Active Pods" value={latest?.instances ?? "—"}
                unit="pods" color={T.blue}
                sub={savings ? `vs ${savings.naive_instances} naive` : ""} />
              <KPI label="Cost / hr" value={latest ? `$${(latest.cost_hr).toFixed(3)}` : "—"}
                color={T.amber} sub={latest ? `total: ${fmt.cost(latest.total_cost)}` : ""} />
              <KPI label="Cost Saved" value={savings ? `${savings.saved_percent}%` : "—"}
                color={T.green} sub="vs overprovisioning" />
            </div>

            {/* AI analysis banner */}
            {analysis && (
              <div style={{ animation:"fadeUp 0.3s ease", marginBottom:14,
                background:sev.bg, border:`1px solid ${sev.color}30`,
                borderRadius:14, padding:"14px 18px",
                display:"flex", alignItems:"flex-start", gap:14 }}>
                <span style={{ fontSize:24, lineHeight:1 }}>{analysis.icon}</span>
                <div style={{ flex:1 }}>
                  <div style={{ display:"flex", gap:10, alignItems:"center", marginBottom:4 }}>
                    <span style={{ fontFamily:font.mono, fontSize:10, color:sev.color,
                      letterSpacing:"0.14em", textTransform:"uppercase" }}>
                      {analysis.severity} · {analysis.traffic_trend}
                    </span>
                    <span style={{ fontFamily:font.mono, fontSize:9, color:T.muted }}>
                      via {analysis.source?.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontFamily:font.sans, fontSize:13, color:T.text }}>{analysis.summary}</div>
                  <div style={{ fontFamily:font.sans, fontSize:12, color:T.muted, marginTop:3 }}>
                    💡 {analysis.recommendation}
                  </div>
                </div>
              </div>
            )}

            {/* Live traffic chart */}
            <Card style={{ marginBottom:14 }} glow={T.teal}>
              <Label>LIVE TRAFFIC — ACTUAL vs PREDICTED (last 60 ticks)</Label>
              <ResponsiveContainer width="100%" height={190}>
                <AreaChart data={liveData} margin={{ top:4, right:8, left:-18, bottom:0 }}>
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
                  <XAxis dataKey="label" tick={{ fill:T.muted, fontSize:8, fontFamily:font.mono }} interval={9} />
                  <YAxis tick={{ fill:T.muted, fontSize:8, fontFamily:font.mono }} />
                  <Tooltip content={<CustomTip />} />
                  <Legend wrapperStyle={{ fontFamily:font.mono, fontSize:10 }} />
                  <Area type="monotone" dataKey="traffic" name="actual"
                    stroke={T.teal} strokeWidth={2} fill="url(#gT)" dot={false} />
                  <Area type="monotone" dataKey="predicted" name="predicted"
                    stroke={T.violet} strokeWidth={1.5} strokeDasharray="5 3"
                    fill="url(#gP)" dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </Card>

            {/* Row: Forecast + Instances + Events */}
            <div style={{ display:"grid", gridTemplateColumns:"1.6fr 1.2fr 1fr",
              gap:14, marginBottom:14 }}>
              {/* Prophet forecast */}
              <Card glow={T.blue}>
                <Label>24H FORECAST — {(status?.model || "prophet").toUpperCase()}</Label>
                <ResponsiveContainer width="100%" height={170}>
                  <AreaChart data={forecast} margin={{ top:4, right:8, left:-18, bottom:0 }}>
                    <defs>
                      <linearGradient id="gFc" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor={T.blue} stopOpacity={0.25} />
                        <stop offset="95%" stopColor={T.blue} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                    <XAxis dataKey="label" tick={{ fill:T.muted, fontSize:8 }} interval={5} />
                    <YAxis tick={{ fill:T.muted, fontSize:8 }} />
                    <Tooltip content={<CustomTip />} />
                    <Area type="monotone" dataKey="yhat" name="forecast"
                      stroke={T.blue} strokeWidth={2} fill="url(#gFc)" dot={false} />
                    <Area type="monotone" dataKey="yhat_upper" name="upper bound"
                      stroke={T.blue} strokeWidth={0} fill={T.blue+"10"} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </Card>

              {/* Instances + Cost */}
              <Card glow={T.amber}>
                <Label>INSTANCES & COST/HR</Label>
                <ResponsiveContainer width="100%" height={170}>
                  <LineChart data={liveData} margin={{ top:4, right:8, left:-18, bottom:0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                    <XAxis dataKey="label" tick={{ fill:T.muted, fontSize:8 }} interval={9} />
                    <YAxis yAxisId="l" tick={{ fill:T.muted, fontSize:8 }} />
                    <YAxis yAxisId="r" orientation="right" tick={{ fill:T.muted, fontSize:8 }} />
                    <Tooltip content={<CustomTip />} />
                    <Line yAxisId="l" type="stepAfter" dataKey="instances" name="pods"
                      stroke={T.green} strokeWidth={2.5} dot={false} />
                    <Line yAxisId="r" type="monotone" dataKey="cost_hr" name="$/hr"
                      stroke={T.amber} strokeWidth={1.5} strokeDasharray="4 2" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </Card>

              {/* Scaling events */}
              <Card glow={T.violet}>
                <Label>SCALING EVENTS</Label>
                {events.length === 0 && (
                  <div style={{ color:T.muted, fontSize:11, fontFamily:font.mono, paddingTop:20 }}>
                    Monitoring… no events yet
                  </div>
                )}
                <div style={{ maxHeight:160, overflowY:"auto" }}>
                  {events.map((ev, i) => (
                    <div key={i} style={{ display:"flex", gap:10, alignItems:"flex-start",
                      padding:"8px 0", borderBottom:`1px solid ${T.border}`,
                      opacity:Math.max(0.3, 1 - i * 0.1) }}>
                      <div style={{ width:7, height:7, borderRadius:"50%", marginTop:3,
                        flexShrink:0,
                        background: ev.direction==="up" ? T.green : ev.direction==="down" ? T.red : T.muted,
                        boxShadow:`0 0 6px ${ev.direction==="up" ? T.green : T.red}` }} />
                      <div>
                        <div style={{ fontFamily:font.mono, fontSize:10,
                          color: ev.direction==="up" ? T.green : ev.direction==="down" ? T.red : T.muted }}>
                          {ev.direction==="up" ? "↑ SCALE UP" : ev.direction==="down" ? "↓ SCALE DOWN" : "— STABLE"}
                          &nbsp; {ev.from}→{ev.to} pods
                        </div>
                        <div style={{ fontFamily:font.sans, fontSize:10, color:T.muted, marginTop:1 }}>
                          {ev.traffic?.toLocaleString()} req/s · T+{ev.tick}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Historical */}
            <Card glow={T.pink} style={{ marginBottom:14 }}>
              <Label>HISTORICAL DATASET — {status?.dataset || "Training Data"}</Label>
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={history.slice(-30)} margin={{ top:4, right:8, left:-18, bottom:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                  <XAxis dataKey="label" tick={{ fill:T.muted, fontSize:8 }} interval={4} />
                  <YAxis tick={{ fill:T.muted, fontSize:8 }} />
                  <Tooltip content={<CustomTip />} />
                  <Bar dataKey="y" name="traffic" fill={T.pink} opacity={0.75} radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </>
        )}

        {/* ══════════════════════════════════════════════════
            TAB: TRAINING LAB
        ══════════════════════════════════════════════════ */}
        {tab === "Training Lab" && (
          <div style={{ display:"grid", gridTemplateColumns:"1fr", gap:14 }}>
            <ModelTrainingPanel />
          </div>
        )}

        {/* ══════════════════════════════════════════════════
            TAB: GEMINI AI
        ══════════════════════════════════════════════════ */}
        {tab === "Gemini AI" && (
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>
            <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
              <GeminiApiPanel geminiOk={gemOk} onKeySet={handleKeySet} />
              <ProjectAnalysisPanel geminiOk={gemOk} />
            </div>
            <SuggestionsPanel geminiOk={gemOk} onApplied={handleApplied} />
          </div>
        )}

        {/* ══════════════════════════════════════════════════
            TAB: DATASETS
        ══════════════════════════════════════════════════ */}
        {tab === "Datasets" && (
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Card>
              <SectionTitle color={T.cyan}>🗄 Available Datasets</SectionTitle>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12 }}>
                {Object.entries(availDs).length > 0
                  ? Object.entries(availDs).map(([key, info]) => (
                    <div key={key} onClick={() => handleDs(key)} style={{
                      background: dataset===key ? `${T.cyan}10` : T.bg2,
                      border:`1px solid ${dataset===key ? T.cyan : T.border}`,
                      borderRadius:12, padding:"14px 16px", cursor:"pointer",
                      transition:"all 0.18s",
                      boxShadow: dataset===key ? `0 0 20px ${T.cyan}18` : "none",
                    }}>
                      <div style={{ fontFamily:font.sans, fontSize:14, fontWeight:700,
                        color: dataset===key ? T.cyan : T.text, marginBottom:4 }}>
                        {info.label || key}
                        {dataset===key && <Badge label="ACTIVE" color={T.cyan} />}
                      </div>
                      <div style={{ fontFamily:font.sans, fontSize:11, color:T.muted,
                        marginBottom:8, lineHeight:1.5 }}>
                        {info.desc || key}
                      </div>
                      <div style={{ fontFamily:font.mono, fontSize:9, color:T.dim }}>
                        {info.source || ""} · {info.freq || ""}
                      </div>
                    </div>
                  ))
                  : ["wikipedia","taxi","synthetic"].map(k => (
                    <div key={k} onClick={() => handleDs(k)} style={{
                      background: dataset===k ? `${T.cyan}10` : T.bg2,
                      border:`1px solid ${dataset===k ? T.cyan : T.border}`,
                      borderRadius:12, padding:"14px", cursor:"pointer",
                    }}>
                      <div style={{ fontFamily:font.sans, fontSize:13, fontWeight:700,
                        color: dataset===k ? T.cyan : T.text }}>{k}</div>
                    </div>
                  ))
                }
              </div>
              {switching && (
                <div style={{ display:"flex", gap:10, alignItems:"center", marginTop:12 }}>
                  <div style={{ width:16, height:16, border:`2px solid ${T.border}`,
                    borderTop:`2px solid ${T.teal}`, borderRadius:"50%",
                    animation:"spin 0.8s linear infinite" }} />
                  <span style={{ fontFamily:font.mono, fontSize:11, color:T.muted }}>Switching dataset and retraining…</span>
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ══════════════════════════════════════════════════
            TAB: REPORT
        ══════════════════════════════════════════════════ */}
        {tab === "Report" && (
          <div style={{ display:"grid", gridTemplateColumns:"1fr", gap:14 }}>
            <Card glow={T.blue}>
              <SectionTitle color={T.blue}>📄 Generated Analysis Report</SectionTitle>
              <div style={{ fontFamily: font.sans, fontSize: 13, color: T.muted, marginBottom: 16 }}>
                Review the latest metrics and AI suggestions compiled for download.
              </div>
              
              <div style={{ background: T.bg1, border: `1px solid ${T.border}`, borderRadius: 8, padding: 16, marginBottom: 16, fontFamily: font.mono, fontSize: 11, color: T.text, whiteSpace: "pre-wrap" }}>
                {`AUTOSCALE PREDICTOR - SYSTEM REPORT\\nGenerated: ${new Date().toLocaleString()}\\n==========================================\\n\\nDataset: ${status?.dataset || "N/A"}\\nServing Model: ${(status?.model || "N/A").toUpperCase()}\\nScaling Mode: ${mode.toUpperCase()}\\n\\nLive Traffic: ${latest?.traffic?.toFixed(2)} req/s\\nActive Pods: ${latest?.instances}\\nCost: $${latest?.cost_hr?.toFixed(3)}/hr\\n\\nGemini AI Score: ${analysis?.overall_score || "N/A"}/100\\nAssessment: ${analysis?.model_assessment || "N/A"}`}
              </div>

              <ActionBtn onClick={handleSaveReport} color={T.blue} style={{ padding: "10px 24px" }}>
                💾 Save Report to .TXT
              </ActionBtn>
            </Card>
          </div>
        )}

        {/* FOOTER */}
        <div style={{ textAlign:"center", fontFamily:font.mono, fontSize:9,
          color:T.dim, letterSpacing:"0.16em", paddingBottom:16, marginTop:16 }}>
          AUTOSCALE PREDICTOR · PROPHET + GEMINI FLASH + FASTAPI + REACT · TICK {tickRef.current}
        </div>
      </div>
      <Chatbot />
    </div>
  );
}
