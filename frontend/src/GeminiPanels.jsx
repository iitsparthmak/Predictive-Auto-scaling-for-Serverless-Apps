// GeminiPanel.jsx — API key entry + project analysis + suggestions
import { useState } from "react";
import { T, font, api } from "./tokens.js";
import { Card, Label, ActionBtn, Badge, SectionTitle, Modal, ProgressBar } from "./ui.jsx";

export function GeminiApiPanel({ geminiOk, onKeySet }) {
  const [isEditing, setIsEditing] = useState(!geminiOk);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const save = async () => {
    if (!key.trim()) return;
    setSaving(true);
    const r = await api("/api/gemini/key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: key.trim() }),
    });
    setSaving(false);
    if (r?.success) { 
      setMsg("✓ Key saved!"); 
      onKeySet && onKeySet(); 
      setIsEditing(false);
    }
    else setMsg("✗ Failed to save key");
  };

  return (
    <Card style={{ borderColor: geminiOk ? T.green + "40" : T.amber + "40",
      background: geminiOk ? T.green + "06" : T.amber + "06" }}>
      <SectionTitle color={geminiOk ? T.green : T.amber}>
        <span style={{ fontSize: 18 }}>✦</span> Gemini API
        <Badge label={geminiOk ? "LIVE" : "SETUP NEEDED"} color={geminiOk ? T.green : T.amber} />
      </SectionTitle>

      {isEditing ? (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontFamily: font.sans, fontSize: 12, color: T.muted, marginBottom: 10 }}>
            Enter your key to enable advanced AI features:
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="password"
              placeholder="Paste Gemini API key…"
              value={key}
              onChange={e => setKey(e.target.value)}
              onKeyDown={e => e.key === "Enter" && save()}
              style={{
                flex: 1, background: T.bg2, border: `1px solid ${T.border}`,
                borderRadius: 9, padding: "9px 14px",
                fontFamily: font.mono, fontSize: 12, color: T.text,
                outline: "none",
              }}
            />
            <ActionBtn onClick={save} color={T.teal} disabled={saving}>
              {saving ? "…" : "Save"}
            </ActionBtn>
            {geminiOk && (
              <button 
                onClick={() => setIsEditing(false)}
                style={{ background: "transparent", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 9, padding: "0 12px", fontSize: 11, cursor: "pointer" }}
              >
                Cancel
              </button>
            )}
          </div>
          {msg && <div style={{ fontFamily: font.mono, fontSize: 11,
            color: msg.startsWith("✓") ? T.green : T.red, marginTop: 6 }}>{msg}</div>}
        </div>
      ) : (
        <div style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontFamily: font.sans, fontSize: 12, color: T.muted }}>
            Gemini Flash is active. AI features are ready.
          </div>
          <button 
            onClick={() => setIsEditing(true)}
            style={{ background: T.bg2, border: `1px solid ${T.border}`, color: T.text, borderRadius: 8, padding: "4px 12px", fontSize: 11, cursor: "pointer", fontWeight: 600 }}
          >
            Edit Key
          </button>
        </div>
      )}

      <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer"
          style={{ fontFamily: font.mono, fontSize: 10, color: T.teal, textDecoration: "none",
            background: T.teal + "12", border: `1px solid ${T.teal}30`, borderRadius: 7,
            padding: "4px 10px" }}>
          ↗ Get Free Key
        </a>
        <a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noreferrer"
          style={{ fontFamily: font.mono, fontSize: 10, color: T.violet, textDecoration: "none",
            background: T.violet + "12", border: `1px solid ${T.violet}30`, borderRadius: 7,
            padding: "4px 10px" }}>
          ↗ API Docs
        </a>
      </div>
    </Card>
  );
}

export function ProjectAnalysisPanel({ geminiOk }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    const r = await api("/api/gemini/analyze", { method: "POST" });
    setLoading(false);
    if (r) setData(r);
  };

  const score = data?.overall_score ?? 0;
  const scoreColor = score >= 80 ? T.green : score >= 60 ? T.amber : T.red;

  return (
    <Card glow={T.violet}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <SectionTitle color={T.violet}>
          <span>🔬</span> Project Auto-Analysis
        </SectionTitle>
        <ActionBtn onClick={run} color={T.violet} disabled={loading} style={{ padding: "6px 14px", fontSize: 12 }}>
          {loading ? "Analysing…" : "Run Analysis"}
        </ActionBtn>
      </div>

      {!data && !loading && (
        <div style={{ fontFamily: font.sans, fontSize: 12, color: T.muted }}>
          Click "Run Analysis" to let Gemini {geminiOk ? "AI" : "(rule-based)"} assess your system's purpose, model quality, strengths, and weaknesses.
        </div>
      )}
      {loading && (
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ width: 18, height: 18, border: `2px solid ${T.border}`,
            borderTop: `2px solid ${T.violet}`, borderRadius: "50%",
            animation: "spin 0.8s linear infinite" }} />
          <span style={{ fontFamily: font.mono, fontSize: 11, color: T.muted }}>Gemini thinking…</span>
        </div>
      )}
      {data && (
        <div style={{ animation: "fadeUp 0.3s ease" }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
            <div style={{ fontFamily: font.mono, fontSize: 28, fontWeight: 700, color: scoreColor }}>
              {data.overall_score}<span style={{ fontSize: 12, color: T.muted }}>/100</span>
            </div>
            <div>
              <div style={{ fontFamily: font.sans, fontSize: 12, color: T.text, fontWeight: 600 }}>
                {data.model_assessment}
              </div>
              <div style={{ fontFamily: font.sans, fontSize: 11, color: T.muted, marginTop: 2 }}>
                via {data.source === "gemini" ? "✦ Gemini AI" : "rule-based engine"}
              </div>
            </div>
          </div>
          <div style={{ fontFamily: font.sans, fontSize: 13, color: T.text, marginBottom: 10,
            lineHeight: 1.6 }}>{data.purpose}</div>
          {data.insight && (
            <div style={{ background: T.violet + "10", border: `1px solid ${T.violet}30`,
              borderRadius: 8, padding: "8px 12px", fontFamily: font.sans, fontSize: 12,
              color: T.violet, marginBottom: 10 }}>
              💡 {data.insight}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <Label style={{ color: T.green + "aa" }}>Strengths</Label>
              {(data.strengths || []).map((s, i) => (
                <div key={i} style={{ fontFamily: font.sans, fontSize: 11, color: T.muted,
                  marginBottom: 3 }}>✓ {s}</div>
              ))}
            </div>
            <div>
              <Label style={{ color: T.red + "aa" }}>Weaknesses</Label>
              {(data.weaknesses || []).map((w, i) => (
                <div key={i} style={{ fontFamily: font.sans, fontSize: 11, color: T.muted,
                  marginBottom: 3 }}>⚠ {w}</div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

export function SuggestionsPanel({ geminiOk }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(null);
  const [results, setResults] = useState({});

  const fetch_ = async () => {
    setLoading(true);
    const r = await api("/api/gemini/suggestions", { method: "POST" });
    setLoading(false);
    if (r?.suggestions) setSuggestions(r.suggestions);
  };

  const apply = async (s) => {
    setApplying(s.id);
    const r = await api("/api/gemini/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, action: s.action, title: s.title, params: { model: s.id.replace("add_", "") } }),
    });
    setApplying(null);
    if (r?.success) {
      setResults(prev => ({ ...prev, [s.id]: "✓ Applied!" }));
      onApplied && onApplied();
    } else {
      setResults(prev => ({ ...prev, [s.id]: "✗ Failed" }));
    }
  };

  const catColors = { Model: T.teal, Dataset: T.blue, Algorithm: T.violet,
    "UI/UX": T.pink, Cost: T.green, Anomaly: T.amber };
  const impactColors = { High: T.green, Medium: T.amber, Low: T.muted };

  return (
    <Card glow={T.teal}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <SectionTitle color={T.teal}>
          <span>🧠</span> AI Suggestions
          {suggestions.length > 0 && (
            <Badge label={`${suggestions.length} IDEAS`} color={T.teal} />
          )}
        </SectionTitle>
        <ActionBtn onClick={fetch_} color={T.teal} disabled={loading} style={{ padding: "6px 14px", fontSize: 12 }}>
          {loading ? "Fetching…" : suggestions.length ? "Refresh" : "Get Suggestions"}
        </ActionBtn>
      </div>

      {!suggestions.length && !loading && (
        <div style={{ fontFamily: font.sans, fontSize: 12, color: T.muted }}>
          Gemini {geminiOk ? "(with Google Search)" : "(rule-based)"} will suggest models, datasets, UI improvements, and cost optimizations.
        </div>
      )}
      {loading && (
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ width: 18, height: 18, border: `2px solid ${T.border}`,
            borderTop: `2px solid ${T.teal}`, borderRadius: "50%",
            animation: "spin 0.8s linear infinite" }} />
          <span style={{ fontFamily: font.mono, fontSize: 11, color: T.muted }}>
            {geminiOk ? "Searching web for best practices…" : "Generating suggestions…"}
          </span>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {suggestions.map(s => {
          const cc = catColors[s.category] || T.muted;
          const ic = impactColors[s.impact] || T.muted;
          const res = results[s.id];
          return (
            <div key={s.id} style={{
              background: T.bg2, border: `1px solid ${T.border}`,
              borderRadius: 12, padding: "12px 14px",
              animation: "fadeUp 0.3s ease",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                    <Badge label={s.category} color={cc} />
                    <Badge label={`Impact: ${s.impact}`} color={ic} />
                    <Badge label={`Difficulty: ${s.difficulty}`} color={T.muted} />
                  </div>
                  <div style={{ fontFamily: font.sans, fontSize: 13, fontWeight: 600, color: T.text, marginBottom: 4 }}>
                    {s.title}
                  </div>
                  <div style={{ fontFamily: font.sans, fontSize: 11, color: T.muted, lineHeight: 1.5 }}>
                    {s.description}
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end", flexShrink: 0 }}>
                  <ActionBtn
                    onClick={() => apply(s)}
                    color={cc}
                    disabled={applying === s.id || !!res}
                    style={{ padding: "6px 14px", fontSize: 11 }}
                  >
                    {applying === s.id ? "…" : res || "Apply"}
                  </ActionBtn>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal isOpen={!!applying} title="Applying AI Suggestion" subtitle="Hotswapping backend configurations on the fly...">
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 12 }}>
          <div style={{ fontSize: 24, animation: "spin 2s linear infinite" }}>🔄</div>
          <div style={{ fontFamily: font.mono, fontSize: 11, color: T.text }}>
            Connecting to Autoscale API...<br/>
            Optimizing serverless states...
          </div>
        </div>
        <ProgressBar progress={100} label="UPDATING SYSTEM" />
      </Modal>

    </Card>
  );
}
