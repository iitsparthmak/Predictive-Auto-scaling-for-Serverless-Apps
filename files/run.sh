#!/usr/bin/env bash
# ============================================================
#  AutoScale Predictor — ONE-COMMAND RUNNER
#  Usage: bash run.sh
# ============================================================

set -e

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
CONFIG="$ROOT_DIR/config.env"

echo ""
echo -e "${CYAN}${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${CYAN}${BOLD}   AutoScale Predictor — Fusion Fest AI           ${NC}"
echo -e "${CYAN}${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

# ── Load config ──────────────────────────────────────────────
if [ ! -f "$CONFIG" ]; then
  echo -e "${RED}✗ config.env not found at $CONFIG${NC}"
  exit 1
fi
export $(grep -v '^#' "$CONFIG" | grep -v '^$' | xargs)
echo -e "${GREEN}✓ Config loaded${NC}"

# ── Check API key ────────────────────────────────────────────
if [ "$GEMINI_API_KEY" = "YOUR_GEMINI_API_KEY_HERE" ] || [ -z "$GEMINI_API_KEY" ]; then
  echo -e "${YELLOW}⚠ Gemini API key not set — AI analysis will use rule-based fallback${NC}"
  echo -e "${YELLOW}  To add: edit config.env → set GEMINI_API_KEY=your_key_here${NC}"
  echo -e "${YELLOW}  Get free key: https://aistudio.google.com/app/apikey${NC}"
  echo ""
fi

# ── Python check ─────────────────────────────────────────────
if ! command -v python3 &>/dev/null; then
  echo -e "${RED}✗ Python 3 not found. Install from python.org${NC}"; exit 1
fi
echo -e "${GREEN}✓ Python $(python3 --version | cut -d' ' -f2) found${NC}"

# ── Node check ───────────────────────────────────────────────
if ! command -v node &>/dev/null; then
  echo -e "${RED}✗ Node.js not found. Install from nodejs.org${NC}"; exit 1
fi
echo -e "${GREEN}✓ Node $(node --version) found${NC}"

# ── Virtual env setup ────────────────────────────────────────
VENV="$ROOT_DIR/.venv"
if [ ! -d "$VENV" ]; then
  echo ""
  echo -e "${CYAN}▶ Creating Python virtual environment...${NC}"
  python3 -m venv "$VENV"
fi
source "$VENV/bin/activate"

# ── Install Python deps ──────────────────────────────────────
echo ""
echo -e "${CYAN}▶ Installing Python dependencies (first run takes ~2 min)...${NC}"
pip install -q --upgrade pip
pip install -q -r "$BACKEND_DIR/requirements.txt"
echo -e "${GREEN}✓ Python dependencies ready${NC}"

# ── Install Node deps ────────────────────────────────────────
echo ""
echo -e "${CYAN}▶ Installing Node dependencies...${NC}"
cd "$FRONTEND_DIR"
npm install --silent
echo -e "${GREEN}✓ Node dependencies ready${NC}"
cd "$ROOT_DIR"

# ── Start backend ────────────────────────────────────────────
echo ""
echo -e "${CYAN}▶ Starting Backend (FastAPI) on port ${BACKEND_PORT:-8000}...${NC}"
cd "$BACKEND_DIR"
source "$VENV/bin/activate"
python main.py &
BACKEND_PID=$!
echo -e "${GREEN}✓ Backend started (PID $BACKEND_PID)${NC}"
cd "$ROOT_DIR"

# ── Wait for backend to be ready ─────────────────────────────
echo -e "${CYAN}  Waiting for model training...${NC}"
for i in $(seq 1 40); do
  sleep 2
  STATUS=$(curl -s http://localhost:${BACKEND_PORT:-8000}/api/status 2>/dev/null)
  if echo "$STATUS" | grep -q '"ready":true'; then
    echo -e "${GREEN}✓ Backend ready & model trained!${NC}"
    break
  fi
  if [ $i -eq 40 ]; then
    echo -e "${RED}✗ Backend failed to start. Check logs above.${NC}"
    kill $BACKEND_PID 2>/dev/null
    exit 1
  fi
  echo -e "  Waiting... ($((i*2))s)"
done

# ── Start frontend ───────────────────────────────────────────
echo ""
echo -e "${CYAN}▶ Starting Frontend (React/Vite) on port ${FRONTEND_PORT:-3000}...${NC}"
cd "$FRONTEND_DIR"
npm run dev &
FRONTEND_PID=$!
cd "$ROOT_DIR"
sleep 3
echo -e "${GREEN}✓ Frontend started (PID $FRONTEND_PID)${NC}"

# ── Summary ──────────────────────────────────────────────────
echo ""
echo -e "${CYAN}${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GREEN}${BOLD}   🚀 ALL SYSTEMS RUNNING                         ${NC}"
echo -e "${CYAN}${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "   Dashboard →  ${CYAN}http://localhost:${FRONTEND_PORT:-3000}${NC}"
echo -e "   API       →  ${CYAN}http://localhost:${BACKEND_PORT:-8000}/docs${NC}"
echo -e "   Dataset   →  ${BOLD}$DATASET${NC}"
echo -e "   Mode      →  ${BOLD}$SCALING_MODE${NC}"
echo ""
echo -e "${YELLOW}   Press Ctrl+C to stop all services${NC}"
echo ""

# ── Cleanup on exit ──────────────────────────────────────────
cleanup() {
  echo ""
  echo -e "${YELLOW}Shutting down...${NC}"
  kill $BACKEND_PID  2>/dev/null
  kill $FRONTEND_PID 2>/dev/null
  echo -e "${GREEN}Done. Goodbye!${NC}"
}
trap cleanup INT TERM

wait $BACKEND_PID
