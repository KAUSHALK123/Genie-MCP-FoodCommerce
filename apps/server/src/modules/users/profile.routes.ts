import { Router, type Router as ExpressRouter } from "express";
import { requireAuth } from "../../middleware/auth.js";
import {
  createUserAddress,
  deleteUserAddress,
  getUserProfile,
  listUserAddresses,
  updateUserAddress,
  updateUserProfile,
} from "./profile.service.js";

export const profileRouter: ExpressRouter = Router();
export const addressesRouter: ExpressRouter = Router();

profileRouter.use(requireAuth);
addressesRouter.use(requireAuth);

profileRouter.get("/", async (req, res) => {
  const profile = await getUserProfile(req.auth!.userId);
  res.status(200).json(profile);
});

profileRouter.patch("/", async (req, res) => {
  const updated = await updateUserProfile(req.auth!.userId, req.body);
  res.status(200).json(updated);
});

addressesRouter.get("/", async (req, res) => {
  const addresses = await listUserAddresses(req.auth!.userId);
  res.status(200).json({ addresses });
});

addressesRouter.post("/", async (req, res) => {
  const address = await createUserAddress(req.auth!.userId, req.body);
  res.status(201).json({ address });
});

addressesRouter.patch("/:id", async (req, res) => {
  const address = await updateUserAddress(req.auth!.userId, String(req.params.id), req.body);
  res.status(200).json({ address });
});

addressesRouter.delete("/:id", async (req, res) => {
  const result = await deleteUserAddress(req.auth!.userId, String(req.params.id));
  res.status(200).json(result);
});
