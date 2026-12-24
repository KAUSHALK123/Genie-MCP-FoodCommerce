import { z } from "zod";
import { MAX_CART_ITEM_QUANTITY } from "@twiggy/shared";

const cartItemOutputSchema = z.object({
  cart_item_id: z.string(),
  dish_id: z.string(),
  name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  quantity: z.number(),
  unit_price_rupees: z.number(),
  unit_price_paise: z.number(),
  line_total_rupees: z.number(),
  line_total_paise: z.number(),
  prep_minutes: z.number(),
});

export const cartSummaryOutputSchema = z.object({
  id: z.string().nullable(),
  version: z.number(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      is_open: z.boolean(),
      rating: z.number(),
    })
    .nullable(),
  items: z.array(cartItemOutputSchema),
  item_count: z.number(),
  subtotal_rupees: z.number(),
  subtotal_paise: z.number(),
  delivery_fee_rupees: z.number(),
  delivery_fee_paise: z.number(),
  total_rupees: z.number(),
  total_paise: z.number(),
  estimated_eta_minutes: z.number().nullable(),
  distance_km: z.number().nullable(),
  effective_budget_rupees: z.number().nullable(),
  effective_budget_paise: z.number().nullable(),
  within_budget: z.boolean(),
  validation: z.object({
    valid: z.boolean(),
    issues: z.array(
      z.object({
        dish_id: z.string(),
        dish_name: z.string(),
        code: z.string(),
        message: z.string(),
      }),
    ),
  }),
});

export const searchRestaurantsInputSchema = z.object({
  city: z.string().trim().optional().describe("City name (defaults to user's delivery city)"),
  query: z
    .string()
    .trim()
    .max(120)
    .optional()
    .describe(
      "Optional specific restaurant, cuisine, or dish keyword (e.g. 'biryani', 'dosa', 'paneer'). Leave omitted for broad diet/meal/allergen queries like 'light jain lunch' or 'vegetarian dinner'.",
    ),
  cuisine: z
    .string()
    .trim()
    .max(60)
    .optional()
    .describe("Cuisine filter (e.g. South Indian, Chinese)"),
  max_price_rupees: z
    .number()
    .positive()
    .max(100000)
    .optional()
    .describe("Maximum dish price in ₹"),
  min_price_rupees: z
    .number()
    .nonnegative()
    .max(100000)
    .optional()
    .describe("Minimum dish price in ₹"),
  min_rating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating (0..5)"),
  max_eta_minutes: z
    .number()
    .int()
    .positive()
    .max(300)
    .optional()
    .describe("Maximum total delivery ETA in minutes"),
  min_spice_level: z.number().int().min(0).max(5).optional().describe("Minimum spice level (0..5)"),
  max_spice_level: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0..5)"),
  include_closed: z
    .boolean()
    .optional()
    .default(false)
    .describe("Include closed restaurants in results"),
  limit: z.number().int().min(1).max(20).optional().default(10).describe("Page size (1..20)"),
  offset: z.number().int().min(0).optional().default(0).describe("Pagination offset"),
});

export const searchRestaurantsOutputSchema = z.object({
  ok: z.literal(true),
  city: z.string().nullable(),
  total_matches: z.number(),
  limit: z.number(),
  offset: z.number(),
  restaurants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      description_untrusted: z.string(),
      rating: z.number(),
      open_hours: z.string(),
      is_open: z.boolean(),
      price_band: z.number(),
      distance_km: z.number(),
      travel_minutes: z.number(),
      estimated_eta_min: z.number(),
      matching_safe_dishes_count: z.number(),
      sample_safe_dishes: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          price_rupees: z.number(),
          spice_level: z.number(),
          prep_minutes: z.number(),
          eta_minutes: z.number(),
          veg_type: z.string(),
          jain_friendly: z.boolean(),
          allergens: z.array(z.string()),
        }),
      ),
    }),
  ),
});

export const getMenuInputSchema = z.object({
  restaurant_id: z
    .string()
    .trim()
    .regex(/^R\d{3}$/, "restaurant_id must match R001..R120"),
  query: z.string().trim().max(120).optional().describe("Filter dishes by name"),
  max_price_rupees: z.number().positive().max(100000).optional(),
  min_spice_level: z.number().int().min(0).max(5).optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  include_unsafe: z
    .boolean()
    .optional()
    .default(false)
    .describe("When true, returns incompatible dishes flagged with is_safe_for_user: false"),
  limit: z.number().int().min(1).max(25).optional().default(25),
  offset: z.number().int().min(0).optional().default(0),
});

export const getMenuOutputSchema = z.object({
  ok: z.literal(true),
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description_untrusted: z.string(),
    is_open: z.boolean(),
    open_hours: z.string(),
    rating: z.number(),
    distance_km: z.number(),
    travel_minutes: z.number(),
  }),
  total_dishes: z.number(),
  dishes: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      veg_type: z.string(),
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.string()),
      price_rupees: z.number(),
      price_paise: z.number(),
      prep_minutes: z.number(),
      estimated_eta_minutes: z.number(),
      rating: z.number(),
      is_safe_for_user: z.boolean(),
      blocked_reasons: z.array(z.object({ code: z.string(), message: z.string() })),
    }),
  ),
});

export const addToCartInputSchema = z.object({
  dish_id: z
    .string()
    .trim()
    .regex(/^D\d{4}$/, "dish_id must match D0001..D3000"),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY).optional().default(1),
  replace_cart_if_different_restaurant: z.boolean().optional().default(false),
  max_budget_rupees: z
    .number()
    .positive()
    .max(100000)
    .optional()
    .describe("Optional explicit budget ceiling for this order in ₹ (persisted across cart edits)"),
});

export const cartActionOutputSchema = z.object({
  ok: z.literal(true),
  cart: cartSummaryOutputSchema,
});

export const emptyInputSchema = z.object({});

export const previewOrderInputSchema = z.object({
  address_id: z.string().uuid().optional().describe("Optional saved delivery address UUID"),
  max_budget_rupees: z.number().positive().max(100000).optional(),
});

export const previewOrderOutputSchema = z.object({
  ok: z.literal(true),
  confirmation_id: z.string(),
  expires_at: z.string(),
  cart_version: z.number(),
  requires_high_value_confirmation: z.boolean(),
  high_value_threshold_rupees: z.number(),
  summary: z.object({
    restaurant_id: z.string(),
    restaurant_name: z.string(),
    delivery_address: z.object({
      id: z.string(),
      label: z.string(),
      address_line: z.string(),
      city: z.string(),
    }),
    items: z.array(
      z.object({
        dish_id: z.string(),
        name: z.string(),
        quantity: z.number(),
        unit_price_rupees: z.number(),
        line_total_rupees: z.number(),
      }),
    ),
    subtotal_rupees: z.number(),
    delivery_fee_rupees: z.number(),
    total_rupees: z.number(),
    subtotal_paise: z.number(),
    delivery_fee_paise: z.number(),
    total_paise: z.number(),
    estimated_eta_minutes: z.number(),
    prep_minutes: z.number(),
    travel_minutes: z.number(),
  }),
  safety_checks_passed: z.object({
    restaurant_open: z.boolean(),
    diet_ok: z.boolean(),
    allergens_ok: z.boolean(),
    budget_ok: z.boolean(),
  }),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z
    .string()
    .trim()
    .min(10)
    .max(128)
    .describe("Unexpired single-use confirmation_id returned by preview_order"),
  high_value_confirmed: z
    .boolean()
    .optional()
    .default(false)
    .describe("Must be true only after explicit second user approval for orders above ₹2,000"),
});

export const placeOrderOutputSchema = z.object({
  ok: z.literal(true),
  order: z.object({
    order_id: z.string(),
    status: z.string(),
    restaurant_id: z.string(),
    restaurant_name: z.string(),
    subtotal_rupees: z.number(),
    delivery_fee_rupees: z.number(),
    total_rupees: z.number(),
    total_paise: z.number(),
    estimated_eta_minutes: z.number(),
    placed_at: z.string(),
    cancellable: z.boolean(),
    items: z.array(
      z.object({
        dish_id: z.string(),
        name: z.string(),
        quantity: z.number(),
        unit_price_rupees: z.number(),
        line_total_rupees: z.number(),
      }),
    ),
  }),
});

export const trackOrderInputSchema = z.object({
  order_id: z.string().trim().min(5).max(32),
});

export const trackOrderOutputSchema = z.object({
  ok: z.literal(true),
  order: z.object({
    order_id: z.string(),
    status: z.string(),
    restaurant_id: z.string(),
    restaurant_name: z.string(),
    delivery_address: z.object({
      label: z.string(),
      addressLine: z.string(),
      city: z.string(),
      lat: z.number(),
      lng: z.number(),
    }),
    subtotal_rupees: z.number(),
    delivery_fee_rupees: z.number(),
    total_rupees: z.number(),
    total_paise: z.number(),
    estimated_eta_minutes: z.number(),
    remaining_minutes: z.number(),
    placed_at: z.string(),
    cancelled_at: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    cancellable: z.boolean(),
    items: z.array(
      z.object({
        dish_id: z.string(),
        name: z.string(),
        veg_type: z.string(),
        quantity: z.number(),
        unit_price_rupees: z.number(),
        line_total_rupees: z.number(),
      }),
    ),
    timeline: z.array(
      z.object({
        status: z.string(),
        note: z.string(),
        occurred_at: z.string(),
      }),
    ),
  }),
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().trim().min(5).max(32),
  reason: z.string().trim().max(300).optional(),
});

export const cancelOrderOutputSchema = z.object({
  ok: z.literal(true),
  order_id: z.string(),
  status: z.string(),
  cancelled_at: z.string(),
  cancel_reason: z.string().nullable(),
});

export const updateCartItemInputSchema = z.object({
  dish_id: z
    .string()
    .trim()
    .regex(/^D\d{4}$/, "dish_id must match D0001..D3000"),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  max_budget_rupees: z.number().positive().max(100000).optional(),
});

export const removeFromCartInputSchema = z.object({
  dish_id: z
    .string()
    .trim()
    .regex(/^D\d{4}$/, "dish_id must match D0001..D3000"),
});

export const getUserProfileOutputSchema = z.object({
  ok: z.literal(true),
  profile: z.object({
    diet: z.string(),
    allergens: z.array(z.string()),
    default_budget_rupees: z.number().nullable(),
    preferred_spice_max: z.number().nullable(),
    city: z.string().nullable(),
    default_address: z
      .object({
        id: z.string(),
        label: z.string(),
        address_line: z.string(),
        city: z.string(),
      })
      .nullable(),
  }),
});

export const getOrderHistoryInputSchema = z.object({
  limit: z.number().int().min(1).max(20).optional().default(10),
});

export const getOrderHistoryOutputSchema = z.object({
  ok: z.literal(true),
  orders: z.array(
    z.object({
      order_id: z.string(),
      status: z.string(),
      restaurant_id: z.string(),
      restaurant_name: z.string(),
      total_rupees: z.number(),
      estimated_eta_minutes: z.number(),
      placed_at: z.string(),
      cancellable: z.boolean(),
      item_count: z.number(),
    }),
  ),
});
