const CUISINE_IMAGE_MAP: Record<string, string> = {
  biryani: "/images/cat-biryani.jpg",
  "south indian": "/images/cat-south-indian.jpg",
  desserts: "/images/cat-dessert.jpg",
  beverages: "/images/cat-dessert.jpg",
  "north indian": "/images/hero-spread.jpg",
  chinese: "/images/hero-spread.jpg",
  "street food": "/images/cat-south-indian.jpg",
  healthy: "/images/cat-biryani.jpg",
};

export function getCuisineImagePath(cuisine?: string | null): string {
  const key = (cuisine ?? "").trim().toLowerCase();
  return CUISINE_IMAGE_MAP[key] ?? "/images/hero-spread.jpg";
}

export const SUPPORTED_CITY_OPTIONS = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export const COMMON_ALLERGENS = [
  { id: "peanut", label: "Peanuts" },
  { id: "tree_nut", label: "Tree Nuts" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "soy", label: "Soy" },
  { id: "egg", label: "Egg" },
  { id: "shellfish", label: "Shellfish" },
] as const;

export const DIET_OPTIONS = [
  { value: "veg", label: "Vegetarian", desc: "Plant-based & dairy dishes only" },
  { value: "jain", label: "Jain", desc: "Strictly Jain-friendly veg dishes" },
  { value: "eggetarian", label: "Eggetarian", desc: "Vegetarian + egg dishes" },
  { value: "nonveg", label: "Non-Vegetarian", desc: "All veg, egg & meat dishes" },
] as const;
