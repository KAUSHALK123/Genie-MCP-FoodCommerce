import type { IncomingMessage } from "node:http";
import { Router, type Router as ExpressRouter } from "express";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { AuthenticatedContext } from "../middleware/auth.js";
import { logger } from "../utils/logger.js";
import { requireMcpBearerAuth, validateMcpOrigin } from "./auth.js";
import { createTwiggyMcpServer } from "./server.js";

export const mcpRouter: ExpressRouter = Router();

mcpRouter.use(validateMcpOrigin);
mcpRouter.use(requireMcpBearerAuth);

mcpRouter.post("/", async (req, res) => {
  const mcpAuth = res.locals.mcpAuth as AuthenticatedContext;
  const server = createTwiggyMcpServer(mcpAuth, req.requestId);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    const mcpReq = req as unknown as IncomingMessage & { auth?: AuthInfo };
    mcpReq.auth = {
      token: "[redacted]",
      clientId: mcpAuth.userId,
      scopes: [mcpAuth.tokenKind],
      extra: { userId: mcpAuth.userId, isEvalUser: mcpAuth.isEvalUser },
    };
    await transport.handleRequest(mcpReq, res, req.body);
  } catch (err) {
    logger.error({
      requestId: req.requestId,
      event: "mcp_transport_error",
      err: err instanceof Error ? err.message : String(err),
    });
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal MCP transport error.",
        },
        id: null,
      });
    }
  }
});

// Stateless Streamable HTTP does not maintain standalone GET SSE streams or session DELETEs.
// Returning 405 Method Not Allowed complies with the MCP Streamable HTTP specification.
mcpRouter.get("/", (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed. Use POST /mcp for stateless Streamable HTTP requests.",
    },
    id: null,
  });
});

mcpRouter.delete("/", (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Session termination is not required in stateless Streamable HTTP mode.",
    },
    id: null,
  });
});
