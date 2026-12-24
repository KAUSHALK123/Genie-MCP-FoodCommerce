export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  isEvalUser: boolean;
}

export interface UserProfileRecord {
  diet: DietType;
  allergens: string[];
  defaultBudgetPaise: number | null;
  defaultBudgetRupees?: number | null;
  preferredSpiceMax: number | null;
}

export interface UserAddressRecord {
  id: string;
  label: string;
  addressLine: string;
  city: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface AuthSessionState {
  user: UserRecord;
  profile: UserProfileRecord;
  addresses: UserAddressRecord[];
}

export interface CartItemView {
  cartItemId?: string;
  dishId?: string;
  dish_id?: string;
  name: string;
  vegType?: string;
  veg_type?: string;
  jainFriendly?: boolean;
  jain_friendly?: boolean;
  spiceLevel?: number;
  spice_level?: number;
  allergens?: string[];
  quantity: number;
  unitPricePaise?: number;
  unitPriceRupees?: number;
  unit_price_rupees?: number;
  lineTotalPaise?: number;
  lineTotalRupees?: number;
  line_total_rupees?: number;
  prepMinutes?: number;
}

export interface CartView {
  id: string | null;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen?: boolean;
    is_open?: boolean;
    rating: number;
  } | null;
  items: CartItemView[];
  itemCount?: number;
  item_count?: number;
  subtotalPaise?: number;
  subtotalRupees?: number;
  subtotal_rupees?: number;
  deliveryFeePaise?: number;
  deliveryFeeRupees?: number;
  delivery_fee_rupees?: number;
  totalPaise?: number;
  totalRupees?: number;
  total_rupees?: number;
  estimatedEtaMinutes?: number | null;
  estimated_eta_minutes?: number | null;
  distanceKm?: number | null;
  effectiveBudgetPaise?: number | null;
  effectiveBudgetRupees?: number | null;
  effective_budget_rupees?: number | null;
  withinBudget?: boolean;
  within_budget?: boolean;
  validation?: {
    valid: boolean;
    issues: Array<{
      dishId?: string;
      dish_id?: string;
      dishName?: string;
      dish_name?: string;
      code: string;
      message: string;
    }>;
  };
}

export interface OrderPreviewPayload {
  confirmation_id: string;
  expires_at: string;
  cart_version: number;
  requires_high_value_confirmation: boolean;
  high_value_threshold_rupees: number;
  summary: {
    restaurant_id: string;
    restaurant_name: string;
    delivery_address: {
      id: string;
      label: string;
      address_line: string;
      city: string;
    };
    items: Array<{
      dish_id: string;
      name: string;
      quantity: number;
      unit_price_rupees: number;
      line_total_rupees: number;
    }>;
    subtotal_rupees: number;
    delivery_fee_rupees: number;
    total_rupees: number;
    estimated_eta_minutes: number;
    prep_minutes: number;
    travel_minutes: number;
  };
  safety_checks_passed: {
    restaurant_open: boolean;
    diet_ok: boolean;
    allergens_ok: boolean;
    budget_ok: boolean;
  };
}

export interface ToolTraceEntry {
  id?: string;
  toolCallId?: string;
  toolName: string;
  args: Record<string, unknown>;
  status: "running" | "success" | "error" | "blocked";
  errorCode: string | null;
  durationMs: number;
  resultSummary?: Record<string, unknown>;
}

export interface RecommendationDish {
  id: string;
  name: string;
  veg_type?: string;
  vegType?: string;
  jain_friendly?: boolean;
  jainFriendly?: boolean;
  spice_level?: number;
  spiceLevel?: number;
  allergens?: string[];
  price_rupees?: number;
  priceRupees?: number;
  prep_minutes?: number;
  prepMinutes?: number;
  estimated_eta_minutes?: number;
  estimatedEtaMinutes?: number;
  eta_minutes?: number;
  rating?: number;
  is_safe_for_user?: boolean;
  isSafeForUser?: boolean;
  blocked_reasons?: Array<{ code: string; message: string }>;
  blockedReasons?: Array<{ code: string; message: string }>;
}

export interface RecommendationRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open?: boolean;
  isOpen?: boolean;
  travel_minutes?: number;
  travelMinutes?: number;
  description_untrusted?: string;
  descriptionUntrusted?: string;
  matching_dishes?: RecommendationDish[];
  sample_safe_dishes?: RecommendationDish[];
}

export interface OrderRecordView {
  order_id?: string;
  id?: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  restaurant_id?: string;
  restaurant_name?: string;
  restaurant?: { id: string; name: string; city: string; cuisine: string };
  subtotal_rupees?: number;
  delivery_fee_rupees?: number;
  total_rupees: number;
  estimated_eta_minutes?: number;
  remaining_minutes?: number;
  placed_at?: string;
  cancelled_at?: string | null;
  cancellable: boolean;
  delivery_address?: {
    label?: string;
    addressLine?: string;
    address_line?: string;
    city?: string;
  };
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price_rupees: number;
    line_total_rupees: number;
  }>;
  timeline?: Array<{
    status: string;
    note: string;
    occurred_at: string;
  }>;
}
