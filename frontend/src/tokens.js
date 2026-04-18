// Design tokens + shared utilities
export const T = {
  bg0:      "#000000",
  bg1:      "#0a0a0a",
  bg2:      "#111111",
  surface:  "#181818",
  surfaceHi:"#222222",
  border:   "#333333",
  borderHi: "#444444",
  text:     "#ffffff",
  muted:    "#bbbbbb",
  dim:      "#777777",

  teal:   "#ffffff",
  blue:   "#dddddd",
  amber:  "#cccccc",
  red:    "#888888",
  green:  "#aaaaaa",
  violet: "#eeeeee",
  pink:   "#999999",
  cyan:   "#ffffff",
};

export const font = {
  mono:    "'JetBrains Mono', 'Fira Code', monospace",
  sans: "'Poppins', sans-serif",
  display: "'Poppins', sans-serif",
  mono: "'JetBrains Mono', monospace",
};

export const BASE = "http://localhost:8000";
export const api = (path, opts) =>
  fetch(BASE + path, opts).then(r => r.json()).catch(() => null);

export const fmt = {
  traffic: v => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)),
  cost:    v => `$${Number(v).toFixed(4)}`,
  pct:     v => `${v}%`,
};

export const SEV = {
  low: { color: T.green, bg: "#1a1a1a" },
  medium: { color: T.amber, bg: "#222222" },
  high: { color: T.red, bg: "#333333" },
};

export const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Poppins:wght@400;500;600;700&display=swap');
  * { box-sizing: border-box; }
  body { margin: 0; background: ${T.bg0}; color: ${T.text}; overflow-x: hidden; }
  @keyframes spin { 100% { transform: rotate(360deg); } }
  @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }
  @keyframes fadeUp { 0% { opacity: 0; transform: translateY(6px); } 100% { opacity: 1; transform: translateY(0); } }
`;
