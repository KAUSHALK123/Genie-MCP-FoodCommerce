import { Router, type Router as ExpressRouter } from "express";
import { z } from "zod";
import {
  AppError,
  approveConversationOrderSchema,
  chatRequestSchema,
  createConversationSchema,
  ERROR_CODES,
  rejectConversationOrderSchema,
} from "@twiggy/shared";
import { requireAuth } from "../../middleware/auth.js";
import { logger } from "../../utils/logger.js";
import {
  approvePendingOrderViaMcp,
  createUserConversation,
  deleteUserConversation,
  getConversationMessagesWithTraces,
  listUserConversations,
  rejectPendingOrder,
  runChatTurn,
} from "./orchestrator.js";
import type { GenieSseEvent } from "./types.js";

export const conversationsRouter: ExpressRouter = Router();
export const chatRouter: ExpressRouter = Router();

const conversationIdParamSchema = z.object({
  id: z.string().uuid(),
});

conversationsRouter.use(requireAuth);

conversationsRouter.get("/", async (req, res, next) => {
  try {
    const conversations = await listUserConversations(req.auth!.userId);
    res.status(200).json({ conversations });
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post("/", async (req, res, next) => {
  try {
    const body = createConversationSchema.parse(req.body ?? {});
    const conversation = await createUserConversation(req.auth!.userId, body.title);
    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
});

conversationsRouter.get("/:id", async (req, res, next) => {
  try {
    const { id } = conversationIdParamSchema.parse(req.params);
    const data = await getConversationMessagesWithTraces(req.auth!.userId, id);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.get("/:id/messages", async (req, res, next) => {
  try {
    const { id } = conversationIdParamSchema.parse(req.params);
    const data = await getConversationMessagesWithTraces(req.auth!.userId, id);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.delete("/:id", async (req, res, next) => {
  try {
    const { id } = conversationIdParamSchema.parse(req.params);
    const result = await deleteUserConversation(req.auth!.userId, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post("/:id/approve", async (req, res, next) => {
  try {
    const { id } = conversationIdParamSchema.parse(req.params);
    const body = approveConversationOrderSchema.parse(req.body ?? {});
    const bearerToken = res.locals.mcpBearerToken as string | undefined;
    if (!bearerToken) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Missing authentication token.", 401);
    }

    const result = await approvePendingOrderViaMcp({
      userId: req.auth!.userId,
      bearerToken,
      conversationId: id,
      confirmationId: body.confirmation_id,
      highValueConfirmed: body.high_value_confirmed,
    });

    res.status(result.status === "placed" ? 201 : 200).json(result);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post("/:id/reject", async (req, res, next) => {
  try {
    const { id } = conversationIdParamSchema.parse(req.params);
    const body = rejectConversationOrderSchema.parse(req.body ?? {});
    const result = await rejectPendingOrder({
      userId: req.auth!.userId,
      conversationId: id,
      confirmationId: body.confirmation_id,
      reason: body.reason,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

chatRouter.use(requireAuth);

function writeSseEvent(res: { write: (chunk: string) => boolean }, event: GenieSseEvent): void {
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

chatRouter.post("/", async (req, res, next) => {
  let body: z.infer<typeof chatRequestSchema>;
  try {
    body = chatRequestSchema.parse(req.body);
  } catch (err) {
    next(err);
    return;
  }

  const bearerToken = res.locals.mcpBearerToken as string | undefined;
  if (!bearerToken) {
    next(new AppError(ERROR_CODES.UNAUTHENTICATED, "Missing authentication token.", 401));
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });

  try {
    await runChatTurn({
      userId: req.auth!.userId,
      bearerToken,
      conversationId: body.conversationId,
      message: body.message,
      confirmToken: body.confirmToken,
      highValueConfirmed: body.highValueConfirmed,
      onEvent: (evt) => {
        if (!clientClosed && !res.writableEnded) {
          writeSseEvent(res, evt);
        }
      },
    });
  } catch (err) {
    const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_ERROR;
    const message =
      err instanceof Error ? err.message : "An unexpected error occurred during Genie chat.";
    logger.error({
      requestId: req.requestId,
      userId: req.auth?.userId,
      code,
      event: "genie_chat_stream_error",
      err: message,
    });
    if (!clientClosed && !res.writableEnded) {
      writeSseEvent(res, {
        type: "error",
        code,
        message,
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});
