export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export const CITY_CENTROIDS: Record<SupportedCity, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.06, lng: 72.88 },
  Delhi: { lat: 28.62, lng: 77.21 },
  Hyderabad: { lat: 17.39, lng: 78.48 },
  Pune: { lat: 18.51, lng: 73.87 },
  Chennai: { lat: 13.07, lng: 80.27 },
};

export const DIET_TYPES = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type DietType = (typeof DIET_TYPES)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const CANONICAL_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

export const ALLERGEN_ALIASES: Record<string, CanonicalAllergen> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",

  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",

  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  paneer: "dairy",
  cheese: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cream: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  yoghurt: "dairy",

  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  barley: "gluten",
  rye: "gluten",

  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  soya_sauce: "soy",
  soy_sauce: "soy",
  tofu: "soy",

  egg: "egg",
  eggs: "egg",

  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  crustacean: "shellfish",
  crustaceans: "shellfish",
  seafood: "shellfish",
};

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CANCELLABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set(["PLACED", "ACCEPTED"]);

export const HIGH_VALUE_THRESHOLD_PAISE = 200_000; // ₹2,000.00
export const DELIVERY_FEE_PAISE = 0;
export const MAX_CART_ITEM_QUANTITY = 50;
export const DEFAULT_CONFIRMATION_TTL_SECONDS = 300;
