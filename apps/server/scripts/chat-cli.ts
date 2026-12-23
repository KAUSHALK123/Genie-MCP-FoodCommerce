import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:4000";

async function main() {
  const rl = readline.createInterface({ input, output });
  console.log(`Twiggy Genie Developer CLI -> ${BASE_URL}`);

  const evalRes = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    }),
  });
  if (!evalRes.ok) {
    console.error(`Failed to obtain eval token (${evalRes.status}). Start server with pnpm dev:server first.`);
    rl.close();
    process.exit(1);
  }
  const { token } = (await evalRes.json()) as { token: string };
  let conversationId: string | undefined;

  console.log("Session initialized (veg, allergens=[peanuts], city=Bengaluru, budget=₹500).");
  console.log("Commands: /approve | /approve-hv | /reject | exit\n");

  while (true) {
    const line = (await rl.question("You> ")).trim();
    if (!line || line === "exit" || line === "quit") break;

    if (line === "/approve" || line === "/approve-hv") {
      if (!conversationId) {
        console.log("No active conversation yet.\n");
        continue;
      }
      const res = await fetch(`${BASE_URL}/api/conversations/${conversationId}/approve`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ high_value_confirmed: line === "/approve-hv" }),
      });
      console.log("Approve>", res.status, JSON.stringify(await res.json(), null, 2), "\n");
      continue;
    }

    if (line === "/reject") {
      if (!conversationId) {
        console.log("No active conversation yet.\n");
        continue;
      }
      const res = await fetch(`${BASE_URL}/api/conversations/${conversationId}/reject`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reason: "Rejected via CLI" }),
      });
      console.log("Reject>", res.status, JSON.stringify(await res.json(), null, 2), "\n");
      continue;
    }

    const res = await fetch(`${BASE_URL}/api/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ conversationId, message: line }),
    });

    const raw = await res.text();
    let reply = "";
    for (const block of raw.split("\n\n")) {
      const dataLine = block.split("\n").find((l) => l.startsWith("data: "));
      if (!dataLine) continue;
      const evt = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
      if (evt.type === "conversation") {
        conversationId = String(evt.conversationId);
      } else if (evt.type === "tool_call") {
        console.log(`  [tool_call] ${String(evt.toolName)} ${JSON.stringify(evt.args)}`);
      } else if (evt.type === "tool_result") {
        console.log(`  [tool_result] ${String(evt.toolName)} -> ${String(evt.status)} (${String(evt.durationMs)}ms${evt.errorCode ? `, ${String(evt.errorCode)}` : ""})`);
      } else if (evt.type === "text_delta") {
        reply += String(evt.delta ?? "");
      } else if (evt.type === "done") {
        console.log(`\nGenie (${String(evt.model)}, ${String(evt.latencyMs)}ms, ${String(evt.promptTokens)}+${String(evt.completionTokens)} tok)>\n${reply}\n`);
      } else if (evt.type === "error") {
        console.error(`\n[ERROR ${String(evt.code)}] ${String(evt.message)}\n`);
      }
    }
  }

  rl.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
