import type { AuthenticatedContext } from "../middleware/auth.js";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
      requestId?: string;
    }
  }
}
