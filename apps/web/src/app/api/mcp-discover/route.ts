import { NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/backendUrl";

function parseMcpSseOrJson(raw: string, contentType: string): unknown {
  if (contentType.includes("text/event-stream") || raw.startsWith("event:")) {
    for (const line of raw.split("\n")) {
      if (line.startsWith("data: ")) {
        try {
          return JSON.parse(line.slice(6));
        } catch {
          // continue
        }
      }
    }
  }
  return JSON.parse(raw);
}

/**
 * Executes a real stateless MCP protocol `initialize` + `tools/list` probe
 * against `/mcp` using a freshly created isolated eval user, without exposing
 * any user token to browser JavaScript.
 */
export async function POST() {
  const backendUrl = getBackendBaseUrl();
  try {
    const tokenRes = await fetch(`${backendUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 500,
      }),
      cache: "no-store",
    });
    if (!tokenRes.ok) {
      return NextResponse.json(
        { ok: false, message: "Could not mint isolated MCP probe token." },
        { status: 502 },
      );
    }
    const { token } = (await tokenRes.json()) as { token: string };

    const initRes = await fetch(`${backendUrl}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "twiggy-web-inspector", version: "1.0.0" },
        },
      }),
      cache: "no-store",
    });
    const initParsed = parseMcpSseOrJson(
      await initRes.text(),
      initRes.headers.get("content-type") || "",
    ) as { result?: { serverInfo?: unknown; protocolVersion?: string } };

    const listRes = await fetch(`${backendUrl}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
      cache: "no-store",
    });
    const listParsed = parseMcpSseOrJson(
      await listRes.text(),
      listRes.headers.get("content-type") || "",
    ) as {
      result?: {
        tools?: Array<{
          name: string;
          title?: string;
          description?: string;
          inputSchema?: unknown;
          outputSchema?: unknown;
          annotations?: unknown;
        }>;
      };
    };

    const tools = listParsed.result?.tools ?? [];
    return NextResponse.json({
      ok: true,
      protocolVersion: initParsed.result?.protocolVersion ?? "streamable-http",
      serverInfo: initParsed.result?.serverInfo ?? { name: "twiggy-mcp-server" },
      toolsCount: tools.length,
      tools,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "MCP discovery failed.",
      },
      { status: 503 },
    );
  }
}
