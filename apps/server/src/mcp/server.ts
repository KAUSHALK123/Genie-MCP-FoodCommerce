import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AuthenticatedContext } from "../middleware/auth.js";
import { registerAllCommerceTools } from "./tools.js";

export function createTwiggyMcpServer(auth: AuthenticatedContext, requestId?: string): McpServer {
  const server = new McpServer(
    {
      name: "twiggy-genie-mcp",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  registerAllCommerceTools(server, auth, requestId);
  return server;
}
