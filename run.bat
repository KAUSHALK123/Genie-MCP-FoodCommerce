@echo off
setlocal
echo Starting Twiggy Genie (Backend Commerce/MCP + Next.js Frontend)...
where pnpm >nul 2>nul
if errorlevel 1 (
  echo Error: pnpm is not installed or not in PATH.
  exit /b 1
)
if not exist ".env" (
  echo Warning: .env not found in repository root. Copy .env.example to .env and configure your keys.
  exit /b 1
)
pnpm dev
