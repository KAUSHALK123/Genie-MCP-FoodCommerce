import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(webDir, "../..");
const serverDir = path.resolve(repoRoot, "apps/server");

const SERVER_PORT = "4010";
const WEB_PORT = "3010";
const BACKEND_URL = `http://127.0.0.1:${SERVER_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

async function waitForHttp(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killTree(child) {
  if (!child || child.killed) return;
  if (process.platform === "win32" && child.pid) {
    spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function main() {
  fs.mkdirSync(path.resolve(repoRoot, "docs/screenshots"), { recursive: true });

  const serverProc = spawn("node", ["dist/src/server.js"], {
    cwd: serverDir,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: SERVER_PORT,
      WEB_APP_URL: WEB_URL,
      SIM_TIME_SCALE: "60",
      MCP_SERVER_URL: `${BACKEND_URL}/mcp`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProc.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));

  const webProc = spawn(
    process.platform === "win32" ? "cmd.exe" : "npx",
    process.platform === "win32"
      ? ["/c", "pnpm", "exec", "next", "start", "-p", WEB_PORT, "-H", "127.0.0.1"]
      : ["next", "start", "-p", WEB_PORT, "-H", "127.0.0.1"],
    {
      cwd: webDir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        BACKEND_API_URL: BACKEND_URL,
        NEXT_PUBLIC_API_BASE_URL: BACKEND_URL,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  webProc.stderr.on("data", (d) => process.stderr.write(`[web] ${d}`));

  try {
    await waitForHttp(`${BACKEND_URL}/ready`, 45_000);
    await waitForHttp(WEB_URL, 45_000);

    const extraArgs = process.argv.slice(2);
    const pwExit = await new Promise((resolve) => {
      const pw = spawn(
        process.platform === "win32" ? "cmd.exe" : "npx",
        process.platform === "win32"
          ? ["/c", "pnpm", "exec", "playwright", "test", ...extraArgs]
          : ["playwright", "test", ...extraArgs],
        {
          cwd: webDir,
          env: {
            ...process.env,
            PLAYWRIGHT_BASE_URL: WEB_URL,
            BACKEND_API_URL: BACKEND_URL,
          },
          stdio: "inherit",
        },
      );
      pw.on("exit", (code) => resolve(code ?? 1));
    });

    process.exitCode = pwExit;
  } finally {
    killTree(webProc);
    killTree(serverProc);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
