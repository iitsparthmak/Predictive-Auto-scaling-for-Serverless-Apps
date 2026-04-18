import { useState, useRef, useEffect } from "react";
import { T, font, api } from "./tokens.js";

export function Chatbot() {
  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isConfigured, setIsConfigured] = useState(false);
  const [tempKey, setTempKey] = useState("");
  const [messages, setMessages] = useState([
    { role: "bot", text: "Hello! I am your Architecture Expert 🤖. Need advice on LSTM, XGBoost, or Serverless scaling strategy?" }
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const res = await api("/api/gemini/status");
        if (res?.configured) setIsConfigured(true);
        else setIsConfigured(false);
      } catch (e) {
        setIsConfigured(false);
      }
    };
    if (open) checkStatus();
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, isTyping]);

  const handleSetKey = async () => {
    if (!tempKey.trim()) return;
    try {
      const res = await api("/api/gemini/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: tempKey.trim() }),
      });
      if (res?.success) {
        setIsConfigured(true);
        setShowSettings(false);
        setMessages(prev => [...prev, { role: "bot", text: "✅ Gemini API Key updated manually! I am now ready to provide architectural insights." }]);
      }
    } catch (e) {
      alert("Failed to update API key");
    }
  };

  const sendMessage = async () => {
    if (!input.trim()) return;
    const msg = input.trim();
    setInput("");
    setMessages(prev => [...prev, { role: "user", text: msg }]);
    
    if (!isConfigured) {
        setMessages(prev => [...prev, { role: "bot", text: "⚠️ Gemini is not configured. Please use the gear icon (⚙️) above to enter your API key manually." }]);
        setShowSettings(true);
        return;
    }

    setIsTyping(true);

    try {
      const res = await api("/api/gemini/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history: messages.slice(-5) }),
      });
      setIsTyping(false);
      if (res?.success && res?.reply) {
        setMessages(prev => [...prev, { role: "bot", text: res.reply }]);
      } else {
        setMessages(prev => [...prev, { role: "bot", text: "⚠️ Error: " + (res?.error || "Check your API key in settings.") }]);
      }
    } catch (e) {
      setIsTyping(false);
      setMessages(prev => [...prev, { role: "bot", text: "⚠️ Network Error: Check backend connectivity." }]);
    }
  };

  if (!open) {
    return (
      <button 
        onClick={() => setOpen(true)}
        style={{
          position: "fixed", bottom: 24, right: 30, zIndex: 9999,
          width: 60, height: 60, borderRadius: "50%", background: T.text, color: T.bg1,
          border: `2px solid ${T.border}`, boxShadow: `0 8px 24px ${T.bg1}80`,
          cursor: "pointer", fontSize: 24, display: "flex", alignItems: "center", justifyContent: "center",
          transition: "transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275)"
        }}
        onMouseOver={e => e.currentTarget.style.transform = "scale(1.1)"}
        onMouseOut={e => e.currentTarget.style.transform = "scale(1)"}
      >
        💬
      </button>
    );
  }

  return (
    <div style={{
      position: "fixed", bottom: 24, right: 30, zIndex: 9999,
      width: 400, height: 550, background: T.bg1, border: `1px solid ${T.border}`,
      borderRadius: 16, boxShadow: `0 12px 40px ${T.bg1}EE`,
      display: "flex", flexDirection: "column", overflow: "hidden",
      animation: "fadeUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)"
    }}>
      {/* Header */}
      <div style={{
        background: T.bg2, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between",
        borderBottom: `1px solid ${T.border}`
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: isConfigured ? T.green : T.amber }}></div>
          <span style={{ fontFamily: font.sans, fontWeight: 700, color: T.text, fontSize: 13 }}>Architecture GPT</span>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
            <button 
              onClick={() => setShowSettings(!showSettings)}
              title="Manual API Entry"
              style={{ background: "transparent", border: "none", color: showSettings ? T.blue : T.muted, cursor: "pointer", fontSize: 16 }}
            >
              ⚙️
            </button>
            <button onClick={() => setOpen(false)} style={{
              background: "transparent", border: "none", color: T.muted, cursor: "pointer", fontSize: 20
            }}>×</button>
        </div>
      </div>

      {/* Manual settings Panel */}
      {showSettings && (
          <div style={{ 
              background: T.bg2, padding: "14px 20px", borderBottom: `1px solid ${T.border}`,
              animation: "fadeDown 0.2s ease"
          }}>
              <div style={{ fontFamily: font.mono, fontSize: 10, color: T.muted, marginBottom: 8, letterSpacing: "0.1em" }}>MANUAL API KEY ENTRY</div>
              <div style={{ display: "flex", gap: 8 }}>
                <input 
                    type="password"
                    placeholder="Enter Gemini API Key..."
                    value={tempKey}
                    onChange={e => setTempKey(e.target.value)}
                    style={{
                        flex: 1, background: T.bg1, border: `1px solid ${T.border}`, borderRadius: 8,
                        padding: "8px 12px", color: T.text, fontSize: 12, fontFamily: font.mono, outline: "none"
                    }}
                />
                <button 
                    onClick={handleSetKey}
                    style={{
                        background: T.blue, color: T.bg1, border: "none", borderRadius: 8,
                        padding: "0 16px", cursor: "pointer", fontWeight: 700, fontSize: 11
                    }}
                >SET</button>
              </div>
          </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} style={{
        flex: 1, padding: 20, overflowY: "auto", display: "flex", flexDirection: "column", gap: 16
      }}>
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-end" : "flex-start",
            maxWidth: "85%",
            background: m.role === "user" ? T.text : T.bg2,
            color: m.role === "user" ? T.bg1 : T.text,
            padding: "10px 14px",
            borderRadius: m.role === "user" ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
            fontFamily: font.sans, fontSize: 13, lineHeight: 1.5,
            border: m.role === "bot" ? `1px solid ${T.border}` : "none"
          }}>
            {m.text}
          </div>
        ))}
        {isTyping && (
          <div style={{ alignSelf: "flex-start", padding: "10px 14px", background: T.bg2, borderRadius: "14px 14px 14px 2px", border: `1px solid ${T.border}` }}>
            <span style={{ fontFamily: font.mono, fontSize: 12, color: T.muted }}>Typing...</span>
          </div>
        )}
      </div>

      {/* Input area */}
      <div style={{ padding: 14, background: T.bg2, borderTop: `1px solid ${T.border}`, display: "flex", gap: 8 }}>
        <input 
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && sendMessage()}
          placeholder="Ask a technical question..."
          style={{
            flex: 1, background: T.bg1, border: `1px solid ${T.border}`, borderRadius: 20,
            padding: "10px 16px", color: T.text, fontFamily: font.sans, fontSize: 13, outline: "none"
          }}
        />
        <button 
          onClick={sendMessage}
          disabled={!input.trim() || isTyping}
          style={{
            width: 40, height: 40, borderRadius: "50%", background: input.trim() ? T.blue : T.muted, 
            color: T.bg1, border: "none", cursor: input.trim() ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center"
          }}
        >
          ➤
        </button>
      </div>
    </div>
  );
}
