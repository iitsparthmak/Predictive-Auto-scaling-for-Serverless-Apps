// Shared UI primitives
import { T, font } from "./tokens.js";

export function Card({ children, style, glow }) {
  return (
    <div style={{
      background: T.surface,
      border: `1px solid ${T.border}`,
      borderRadius: 16,
      padding: "18px 20px",
      position: "relative",
      overflow: "hidden",
      ...(glow ? { boxShadow: `0 0 36px ${glow}14, inset 0 0 0 1px ${glow}20` } : {}),
      ...style,
    }}>
      {children}
    </div>
  );
}

export function Label({ children, style }) {
  return (
    <div style={{
      fontFamily: font.mono,
      fontSize: 10,
      letterSpacing: "0.18em",
      textTransform: "uppercase",
      color: T.muted,
      marginBottom: 10,
      ...style,
    }}>{children}</div>
  );
}

export function KPI({ label, value, unit, color, sub, delta }) {
  return (
    <Card glow={color} style={{ flex: 1, minWidth: 130 }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2,
        background: `linear-gradient(90deg,transparent,${color},transparent)` }} />
      <Label>{label}</Label>
      <div style={{ fontFamily: font.mono, fontSize: 26, fontWeight: 700,
        color, lineHeight: 1.1, letterSpacing: "-0.02em" }}>
        {value}
        {unit && <span style={{ fontSize: 11, color: T.muted, fontWeight: 400, marginLeft: 3 }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontFamily: font.sans, fontSize: 11, color: T.muted, marginTop: 4 }}>{sub}</div>}
      {delta !== undefined && (
        <div style={{ fontFamily: font.mono, fontSize: 10, marginTop: 4,
          color: delta >= 0 ? T.green : T.red }}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}%
        </div>
      )}
    </Card>
  );
}

export function Btn({ label, active, color, onClick, sub, style }) {
  return (
    <button onClick={onClick} style={{
      background: active ? `${color}18` : "transparent",
      border: `1px solid ${active ? color : T.border}`,
      color: active ? color : T.muted,
      borderRadius: 10,
      padding: "8px 16px",
      fontFamily: font.mono,
      fontSize: 11,
      cursor: "pointer",
      letterSpacing: "0.1em",
      textTransform: "uppercase",
      transition: "all 0.18s",
      boxShadow: active ? `0 0 16px ${color}28` : "none",
      ...style,
    }}>
      {label}
      {sub && <div style={{ fontSize: 9, marginTop: 2, opacity: 0.7 }}>{sub}</div>}
    </button>
  );
}

export function ActionBtn({ children, onClick, color, style, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      background: `linear-gradient(135deg,${color}22,${color}10)`,
      border: `1px solid ${color}50`,
      color: color,
      borderRadius: 10,
      padding: "9px 20px",
      fontFamily: font.sans,
      fontSize: 13,
      fontWeight: 600,
      cursor: disabled ? "not-allowed" : "pointer",
      transition: "all 0.18s",
      opacity: disabled ? 0.5 : 1,
      ...style,
    }}>
      {children}
    </button>
  );
}

export function Badge({ label, color }) {
  return (
    <span style={{
      background: `${color}20`,
      border: `1px solid ${color}40`,
      color,
      borderRadius: 6,
      padding: "2px 8px",
      fontFamily: font.mono,
      fontSize: 9,
      letterSpacing: "0.1em",
      textTransform: "uppercase",
    }}>{label}</span>
  );
}

export const CustomTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: `${T.bg2}f0`, border: `1px solid ${T.border}`, padding: "10px 14px",
      borderRadius: 8, backdropFilter: "blur(10px)", boxShadow: `0 4px 20px ${T.bg0}` }}>
      <div style={{ fontFamily: font.mono, fontSize: 10, color: T.muted, marginBottom: 6 }}>
        {label}
      </div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 3 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: font.mono, fontSize: 11,
            color: p.color !== T.border ? p.color : T.text }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: p.color !== T.border ? p.color : T.text }} />
            {p.name.toUpperCase()}
          </div>
          <div style={{ fontFamily: font.mono, fontSize: 12, fontWeight: 700, color: T.text, marginLeft: "auto" }}>
            {p.name === "$/hr" ? `$${p.value.toFixed(3)}` : Math.round(p.value)}
          </div>
        </div>
      ))}
    </div>
  );
};

export function Spinner({ size = 36, color }) {
  return (
    <div style={{
      width: size, height: size,
      border: `2px solid ${T.border}`,
      borderTop: `2px solid ${color || T.teal}`,
      borderRadius: "50%",
      animation: "spin 0.8s linear infinite",
    }} />
  );
}

export function SectionTitle({ children, color }) {
  return (
    <div style={{
      fontFamily: font.sans,
      fontSize: 15,
      fontWeight: 700,
      color: color || T.text,
      letterSpacing: "0.02em",
      marginBottom: 14,
      display: "flex",
      alignItems: "center",
      gap: 8,
    }}>
      {children}
    </div>
  );
}

export const Modal = ({ isOpen, title, subtitle, children }) => {
  if (!isOpen) return null;
  return (
    <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center",
      zIndex: 9999, backdropFilter: "blur(4px)", animation: "fadeUp 0.2s ease-out" }}>
      <div style={{ background: T.bg1, border: `1px solid ${T.border}`, width: 440,
        borderRadius: 16, padding: "24px 32px", boxShadow: `0 20px 60px rgba(0,0,0,0.6)` }}>
        {title && <div style={{ fontFamily: font.sans, fontSize: 20, fontWeight: 600, color: T.text }}>{title}</div>}
        {subtitle && <div style={{ fontFamily: font.sans, fontSize: 13, color: T.muted, marginTop: 4, marginBottom: 20 }}>{subtitle}</div>}
        {children}
      </div>
    </div>
  );
};

export const ProgressBar = ({ progress = 0, label }) => (
  <div style={{ width: "100%", marginTop: 8 }}>
    {label && <div style={{ fontFamily: font.mono, fontSize: 10, color: T.muted, marginBottom: 6 }}>{label}</div>}
    <div style={{ height: 6, background: T.bg2, borderRadius: 3, overflow: "hidden" }}>
      <div style={{ width: `${Math.max(5, progress)}%`, height: "100%", background: T.text,
        transition: "width 0.3s ease", boxShadow: `0 0 10px ${T.text}40` }} />
    </div>
  </div>
);
