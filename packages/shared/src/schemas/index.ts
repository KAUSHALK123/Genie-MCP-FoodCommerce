import { z } from "zod";
import {
  DIET_TYPES,
  MAX_CART_ITEM_QUANTITY,
  SUPPORTED_CITIES,
  type SupportedCity,
} from "../constants/domain.js";

export const citySchema = z
  .string()
  .trim()
  .transform((val, ctx): SupportedCity => {
    const match = SUPPORTED_CITIES.find((c) => c.toLowerCase() === val.toLowerCase());
    if (!match) {
      ctx.addIssue({
        code: "custom",
        message: `Unsupported city '${val}'. Supported cities: ${SUPPORTED_CITIES.join(", ")}.`,
      });
      return z.NEVER;
    }
    return match;
  });

export const dietSchema = z.enum(DIET_TYPES);

export const allergensArraySchema = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

export const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(120),
  city: citySchema,
  addressLine: z.string().trim().min(3).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: dietSchema.default("veg"),
  allergens: allergensArraySchema,
  defaultBudgetRupees: z.number().int().positive().max(100000).nullable().optional(),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const evalTokenRequestSchema = z.object({
  diet: dietSchema,
  allergens: allergensArraySchema,
  city: citySchema,
  budget: z.number().positive().max(100000).optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  defaultBudgetRupees: z.number().int().positive().max(100000).nullable().optional(),
  preferredSpiceMax: z.number().int().min(0).max(5).nullable().optional(),
});

export const createAddressSchema = z.object({
  label: z.string().trim().min(1).max(60).default("Home"),
  addressLine: z.string().trim().min(3).max(300),
  city: citySchema,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

export const updateAddressSchema = z.object({
  label: z.string().trim().min(1).max(60).optional(),
  addressLine: z.string().trim().min(3).max(300).optional(),
  city: citySchema.optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

export const addToCartSchema = z.object({
  dish_id: z
    .string()
    .trim()
    .regex(/^D\d{4}$/, "dish_id must match format D0001..D3000"),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY).default(1),
  replace_cart_if_different_restaurant: z.boolean().default(false),
  max_budget_rupees: z.number().positive().max(100000).optional(),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  max_budget_rupees: z.number().positive().max(100000).optional(),
});

export const previewOrderSchema = z.object({
  address_id: z.string().uuid().optional(),
  max_budget_rupees: z.number().positive().max(100000).optional(),
});

export const placeOrderSchema = z.object({
  confirmation_id: z.string().trim().min(10).max(128),
  high_value_confirmed: z.boolean().default(false),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1, "Message cannot be empty.").max(4000),
  confirmToken: z.string().trim().min(10).max(128).optional(),
  highValueConfirmed: z.boolean().optional(),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

export const approveConversationOrderSchema = z.object({
  confirmation_id: z.string().trim().min(10).max(128).optional(),
  high_value_confirmed: z.boolean().default(false),
});

export const rejectConversationOrderSchema = z.object({
  confirmation_id: z.string().trim().min(10).max(128).optional(),
  reason: z.string().trim().max(300).optional(),
});
