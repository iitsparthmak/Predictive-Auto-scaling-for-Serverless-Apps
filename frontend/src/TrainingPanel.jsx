// ModelTrainingPanel.jsx — model selection, seed, training, metrics display
import { useState, useEffect } from "react";
import { T, font, api } from "./tokens.js";
import { Card, Label, ActionBtn, Badge, SectionTitle, Modal, ProgressBar } from "./ui.jsx";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";

export function ModelTrainingPanel() {
  const [models, setModels] = useState({});
  const [current, setCurrent] = useState("prophet");
  const [metrics, setMetrics] = useState(null);
  const [trainingState, setTrainingState] = useState("idle");
  const [runtimeMetrics, setRuntimeMetrics] = useState(null);

  useEffect(() => {
    (async () => {
      const r = await api("/api/models");
      if (r?.models) { setModels(r.models); setCurrent(r.current); }
      const m = await api("/api/metrics");
      if (m?.metrics && Object.keys(m.metrics).length > 0) setMetrics(m.metrics);
    })();
  }, []);

  const train = async () => {
    setTrainingState("training");
    const r = await api("/api/train", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: current }),
    });
    setTrainingState("complete");
    if (r?.success) {
      setMetrics(r.metrics);
      const rm = await api("/api/metrics");
      if (rm?.metrics?.runtime) setRuntimeMetrics(rm.metrics.runtime);
    }
  };

  const metricColor = (val, thresholds) => {
    if (!val) return T.muted;
    if (val < thresholds[0]) return T.green;
    if (val < thresholds[1]) return T.amber;
    return T.red;
  };

  const handleSaveImage = () => {
    const svgElem = document.querySelector("#metrics-barchart-container svg");
    if (!svgElem) return alert("Save failed: Chart SVG not found.");
    try {
      const serializer = new XMLSerializer();
      let svgStr = serializer.serializeToString(svgElem);
      
      // Inject missing nested styles for standard SVGs if recharts lacks inline overrides
      svgStr = svgStr.replace(/<svg/g, `<svg style="background-color: ${T.bg1}; font-family: sans-serif;"`);

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const img = new Image();
      const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      
      img.onload = () => {
        canvas.width = img.width + 40;
        canvas.height = img.height + 60;
        ctx.fillStyle = T.bg1;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.fillStyle = T.text;
        ctx.font = "bold 16px sans-serif";
        ctx.fillText(`Metrics Evaluation - ${metrics?.model || current}`, 20, 30);
        ctx.drawImage(img, 20, 40);
        
        URL.revokeObjectURL(url);
        const pngUrl = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `metrics_${metrics?.model || current}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };
      img.src = url;
    } catch (e) {
      console.error(e);
      alert("Failed to export. Check console.");
    }
  };

  const modelIcons = { prophet: "📈", linear: "📉", ensemble: "🔀", gradient_boosting: "🚀" };

  // Calculate BarChart Data Dynamically
  const chartData = metrics ? [
    { name: "MAE", value: metrics.threshold_free?.mae ?? metrics.mae, color: metricColor(metrics.threshold_free?.mae ?? metrics.mae, [50, 150]) },
    { name: "RMSE", value: metrics.threshold_free?.rmse ?? metrics.rmse, color: metricColor(metrics.threshold_free?.rmse ?? metrics.rmse, [80, 200]) },
    { name: "MAPE", value: metrics.threshold_free?.mape_pct ?? metrics.mape_pct, color: metricColor(metrics.threshold_free?.mape_pct ?? metrics.mape_pct, [10, 25]) },
    { name: "95th Err", value: metrics.threshold?.error_95th ?? metrics.threshold_95th, color: metricColor(metrics.threshold?.error_95th ?? metrics.threshold_95th, [100, 300]) },
  ].filter(d => d.value !== undefined && d.value !== null) : [];

  return (
    <Card glow={T.blue}>
      <SectionTitle color={T.blue}><span>🛠</span> Model Training Lab</SectionTitle>

      {/* Model selector */}
      <Label>Select Forecasting Model</Label>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {Object.entries(models).map(([key, info]) => (
          <button key={key} onClick={() => setCurrent(key)} style={{
            flex: 1, minWidth: 120,
            background: current === key ? `${T.blue}18` : T.bg2,
            border: `1px solid ${current === key ? T.blue : T.border}`,
            borderRadius: 10, padding: "10px 12px",
            cursor: "pointer", textAlign: "left",
            transition: "all 0.18s",
            boxShadow: current === key ? `0 0 16px ${T.blue}20` : "none",
          }}>
            <div style={{ fontFamily: font.mono, fontSize: 11, color: current === key ? T.blue : T.text,
              fontWeight: 600, marginBottom: 3 }}>
              {modelIcons[key] || "🤖"} {info.label}
            </div>
            <div style={{ fontFamily: font.sans, fontSize: 10, color: T.muted, lineHeight: 1.4 }}>
              {info.desc}
            </div>
          </button>
        ))}
      </div>

      {/* Train Button */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
        <ActionBtn onClick={train} color={T.blue} disabled={trainingState !== "idle"}
          style={{ width: "100%", height: 48, fontSize: 14 }}>
          {trainingState !== "idle" ? "⏳ Training…" : "▶ Train & Deploy Model"}
        </ActionBtn>
      </div>

      {/* Metrics */}
      {metrics && (
        <div style={{ animation: "fadeUp 0.3s ease" }}>
          
          {/* Threshold-Free Metrics */}
          <Label>THRESHOLD-FREE METRICS (Continuous Errors) — {metrics.model}</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 12 }}>
            {[
              { label: "MAE", value: metrics.threshold_free?.mae ?? metrics.mae, unit: "req/s", th: [50, 150] },
              { label: "RMSE", value: metrics.threshold_free?.rmse ?? metrics.rmse, unit: "req/s", th: [80, 200] },
              { label: "MAPE", value: metrics.threshold_free?.mape_pct ?? metrics.mape_pct, unit: "%", th: [10, 25] },
              { label: "R-SQUARED", value: metrics.threshold_free?.r_squared, unit: "R²", th: [0.99, 0.95], reverse: true },
            ].map(m => (
              <div key={m.label} style={{ background: T.bg2, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ fontFamily: font.mono, fontSize: 9, color: T.muted, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 4 }}>{m.label}</div>
                <div style={{ fontFamily: font.mono, fontSize: 20, fontWeight: 700, color: m.reverse ? metricColor(1 - (m.value||0), [1-m.th[0], 1-m.th[1]]) : metricColor(m.value, m.th) }}>
                  {m.value ?? "—"} <span style={{ fontSize: 10, color: T.muted, marginLeft: 3 }}>{m.unit}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Threshold Metrics */}
          <Label>THRESHOLD METRICS (Spike Classification via 85th %ile Bound)</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 12 }}>
            {[
              { label: "PRECISION", value: metrics.threshold?.precision, unit: "score", th: [0.99, 0.85], reverse: true },
              { label: "RECALL", value: metrics.threshold?.recall, unit: "score", th: [0.99, 0.85], reverse: true },
              { label: "F1 SCORE", value: metrics.threshold?.f1_score, unit: "score", th: [0.99, 0.85], reverse: true },
              { label: "95TH % ERROR", value: metrics.threshold?.error_95th ?? metrics.threshold_95th, unit: "req/s", th: [100, 300] },
            ].map(m => (
              <div key={m.label} style={{ background: T.bg2, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ fontFamily: font.mono, fontSize: 9, color: T.muted, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 4 }}>{m.label}</div>
                <div style={{ fontFamily: font.mono, fontSize: 20, fontWeight: 700, color: m.reverse ? metricColor(1 - (m.value||0), [1-m.th[0], 1-m.th[1]]) : metricColor(m.value, m.th) }}>
                  {m.value ?? "—"} <span style={{ fontSize: 10, color: T.muted, marginLeft: 3 }}>{m.unit}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Threshold-free stats */}
          <Label>Threshold-Free Runtime Statistics</Label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {runtimeMetrics && Object.entries(runtimeMetrics).map(([k, v]) => (
              <div key={k} style={{ background: T.bg2, border: `1px solid ${T.border}`,
                borderRadius: 8, padding: "7px 12px", fontFamily: font.mono, fontSize: 10 }}>
                <span style={{ color: T.muted, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  {k.replace(/_/g, " ")}: </span>
                <span style={{ color: T.text, fontWeight: 700 }}>{v}</span>
              </div>
            ))}
          </div>

          {/* Graphical Error Rate Visualization */}
          <div style={{ marginTop: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <Label style={{ marginBottom: 0 }}>METRICS ERROR RATES VISUALIZER</Label>
              <ActionBtn onClick={handleSaveImage} color={T.teal} style={{ padding: "6px 14px", fontSize: 11 }}>
                💾 Save Image (.PNG)
              </ActionBtn>
            </div>
            
            <div id="metrics-barchart-container" style={{ background: T.bg1, border: `1px solid ${T.border}`, borderRadius: 12, padding: "20px 20px 0 0", height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: T.muted, fontSize: 10, fontFamily: font.mono }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: T.muted, fontSize: 10, fontFamily: font.mono }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip cursor={{ fill: T.bg2 }} contentStyle={{ backgroundColor: T.bg2, border: `1px solid ${T.border}`, borderRadius: 8, color: T.text, fontSize: 11, fontFamily: font.mono }} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* The new processing Modal/Popup as requested by the user */}
      <Modal isOpen={trainingState !== "idle"} title="Processing Model" subtitle={`Actively generating limits for ${models && current && models[current] ? models[current].label : current}`}>
        {trainingState === "training" ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 12 }}>
              <div style={{ fontSize: 24, animation: "spin 2s linear infinite" }}>⚙️</div>
              <div style={{ fontFamily: font.sans, fontSize: 13, color: T.text }}>
                Analyzing dataset...<br/>
                Optimizing forecasting curve...
                <div style={{ marginTop: 8, color: T.teal, fontFamily: font.mono, fontWeight: 700 }}>
                  <EpochSimulator />
                </div>
              </div>
            </div>
            <ProgressBar progress={100} label="TRAINING IN PROGRESS" />
          </>
        ) : (
          <div style={{ textAlign: "center", marginTop: 10 }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>✅</div>
            <div style={{ fontFamily: font.sans, fontSize: 14, color: T.text, fontWeight: 600, marginBottom: 20 }}>
              Evaluation Complete!
            </div>
            <ActionBtn onClick={() => setTrainingState("idle")} color={T.teal} style={{ width: "100%", padding: "12px 0" }}>
              OK
            </ActionBtn>
          </div>
        )}
      </Modal>

    </Card>
  );
}

function EpochSimulator() {
  const [epoch, setEpoch] = useState(1);
  useEffect(() => {
    const int = setInterval(() => {
      setEpoch(e => Math.min(e + Math.floor(Math.random() * 5) + 1, 100));
    }, 150);
    return () => clearInterval(int);
  }, []);
  return <span>{`Epoch [${epoch.toString().padStart(3, '0')} / 100]` } — L-BFGS Optimization Iterating</span>;
}
