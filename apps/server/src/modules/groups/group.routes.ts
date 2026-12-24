import { Router, type Router as ExpressRouter } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.js";
import { evalTokenRateLimiter } from "../../middleware/rateLimit.js";
import {
  addGroupItem,
  createGroupSession,
  getGroupDetails,
  getInvitePreview,
  joinGroupAsIsolatedGuest,
  joinGroupAuthenticated,
  listMyGroupSessions,
  placeGroupOrderHost,
  previewGroupOrderHost,
  removeGroupItem,
  revokeGroupInviteHost,
  rotateGroupInviteHost,
  updateGroupBudgetHost,
  updateGroupItem,
  updateMyGroupMember,
} from "./group.service.js";
import { subscribeGroupUpdates } from "./groupEvents.js";

export const groupsRouter: ExpressRouter = Router();

const groupIdParam = z.object({ id: z.string().uuid() });
const inviteIdParam = z.object({ id: z.string().uuid(), inviteId: z.string().uuid() });
const itemIdParam = z.object({ id: z.string().uuid(), itemId: z.string().uuid() });
const inviteTokenParam = z.object({ token: z.string().trim().min(10).max(80) });

// Public invitation metadata & isolated guest join (never exposes host JWT or private street address)
groupsRouter.get("/invite/:token", async (req, res, next) => {
  try {
    const { token } = inviteTokenParam.parse(req.params);
    const preview = await getInvitePreview(token);
    res.status(200).json({ invitation: preview });
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/join/:token/guest", evalTokenRateLimiter, async (req, res, next) => {
  try {
    const { token } = inviteTokenParam.parse(req.params);
    const result = await joinGroupAsIsolatedGuest(token, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

groupsRouter.use(requireAuth);

groupsRouter.get("/", async (req, res, next) => {
  try {
    const groups = await listMyGroupSessions(req.auth!.userId);
    res.status(200).json({ groups });
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/", async (req, res, next) => {
  try {
    const created = await createGroupSession(req.auth!.userId, req.body);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/join/:token", async (req, res, next) => {
  try {
    const { token } = inviteTokenParam.parse(req.params);
    const group = await joinGroupAuthenticated(req.auth!.userId, token, req.body);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.get("/:id", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const group = await getGroupDetails(req.auth!.userId, id);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.get("/:id/stream", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const initial = await getGroupDetails(req.auth!.userId, id);

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const pushSnapshot = (evtName: string, payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${evtName}\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    };

    pushSnapshot("group_sync", { group: initial });

    const unsubscribe = subscribeGroupUpdates(id, async (evt) => {
      try {
        const latest = await getGroupDetails(req.auth!.userId, id);
        pushSnapshot(evt.type, { group: latest, placedOrderId: evt.placedOrderId });
        if (evt.type === "order_placed") {
          clearInterval(heartbeat);
          unsubscribe();
          if (!res.writableEnded) res.end();
        }
      } catch {
        // Ignore transient sync error on stream
      }
    });

    const heartbeat = setInterval(async () => {
      try {
        const latest = await getGroupDetails(req.auth!.userId, id);
        pushSnapshot("group_sync", { group: latest });
      } catch {
        // ignore
      }
    }, 5000);

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      if (!res.writableEnded) res.end();
    });
  } catch (err) {
    next(err);
  }
});

groupsRouter.patch("/:id/member", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const group = await updateMyGroupMember(req.auth!.userId, id, req.body);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.patch("/:id/budget", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const group = await updateGroupBudgetHost(req.auth!.userId, id, req.body);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/:id/invitations/rotate", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const invite = await rotateGroupInviteHost(req.auth!.userId, id);
    res.status(201).json({ invitation: invite });
  } catch (err) {
    next(err);
  }
});

groupsRouter.delete("/:id/invitations/:inviteId", async (req, res, next) => {
  try {
    const { id, inviteId } = inviteIdParam.parse(req.params);
    const resObj = await revokeGroupInviteHost(req.auth!.userId, id, inviteId);
    res.status(200).json(resObj);
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/:id/items", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const group = await addGroupItem(req.auth!.userId, id, req.body);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.patch("/:id/items/:itemId", async (req, res, next) => {
  try {
    const { id, itemId } = itemIdParam.parse(req.params);
    const group = await updateGroupItem(req.auth!.userId, id, itemId, req.body);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.delete("/:id/items/:itemId", async (req, res, next) => {
  try {
    const { id, itemId } = itemIdParam.parse(req.params);
    const group = await removeGroupItem(req.auth!.userId, id, itemId);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/:id/preview", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const preview = await previewGroupOrderHost(req.auth!.userId, id);
    res.status(200).json(preview);
  } catch (err) {
    next(err);
  }
});

groupsRouter.post("/:id/place", async (req, res, next) => {
  try {
    const { id } = groupIdParam.parse(req.params);
    const placed = await placeGroupOrderHost(req.auth!.userId, id, req.body);
    res.status(placed.status === "placed" ? 201 : 200).json(placed);
  } catch (err) {
    next(err);
  }
});
