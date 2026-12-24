@echo off
setlocal
echo ============================================================
echo  Twiggy Genie — Local Development Startup
echo ============================================================

where node >nul 2>nul
if errorlevel 1 (
  echo Error: Node.js is not installed or not in PATH.
  exit /b 1
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo Error: pnpm is not installed or not in PATH. Install via: corepack enable
  exit /b 1
)

if not exist "node_modules" (
  echo Error: node_modules not found. Run: pnpm install
  exit /b 1
)

if not exist ".env" (
  echo Error: .env not found in repository root. Copy .env.example to .env and configure DATABASE_URL, JWT_SECRET, and GROQ_API_KEY.
  exit /b 1
)

echo Web Frontend: http://localhost:3000
echo Commerce API: http://localhost:4000
echo Remote MCP:   http://localhost:4000/mcp
echo Press Ctrl+C in this window to stop both services cleanly.
echo.
pnpm dev
