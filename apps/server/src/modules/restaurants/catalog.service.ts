import { z } from "zod";
import {
  AppError,
  calculateHaversineDistanceKm,
  calculateTravelMinutes,
  CITY_CENTROIDS,
  type DietType,
  ERROR_CODES,
  evaluateDishSafety,
  normalizeAllergens,
  SUPPORTED_CITIES,
  type SupportedCity,
  type VegType,
} from "@twiggy/shared";
import { getPrisma } from "../../database/prisma.js";

export const searchRestaurantsInputSchema = z.object({
  city: z.string().trim().optional(),
  query: z.string().trim().max(120).optional(),
  cuisine: z.string().trim().max(60).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxPriceRupees: z.coerce.number().positive().max(100000).optional(),
  minPriceRupees: z.coerce.number().nonnegative().max(100000).optional(),
  maxEtaMinutes: z.coerce.number().int().positive().max(300).optional(),
  minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.union([z.string(), z.array(z.string())]).optional(),
  includeClosed: z.coerce.boolean().default(false),
  includeIncompatible: z.coerce.boolean().default(false),
  sortBy: z.enum(["rating", "eta", "price"]).default("rating"),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
});

export const getMenuInputSchema = z.object({
  restaurantId: z
    .string()
    .trim()
    .regex(/^R\d{3}$/, "restaurantId must match R001..R120"),
  query: z.string().trim().max(120).optional(),
  maxPriceRupees: z.coerce.number().positive().max(100000).optional(),
  minPriceRupees: z.coerce.number().nonnegative().max(100000).optional(),
  minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  includeUnsafe: z.coerce.boolean().default(false),
  sortBy: z.enum(["rating", "price_asc", "price_desc", "eta"]).default("rating"),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const searchDishesInputSchema = z.object({
  city: z.string().trim().optional(),
  query: z.string().trim().max(120).optional(),
  cuisine: z.string().trim().max(60).optional(),
  maxPriceRupees: z.coerce.number().positive().max(100000).optional(),
  minPriceRupees: z.coerce.number().nonnegative().max(100000).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEtaMinutes: z.coerce.number().int().positive().max(300).optional(),
  minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  includeClosed: z.coerce.boolean().default(false),
  includeUnsafe: z.coerce.boolean().default(false),
  sortBy: z.enum(["rating", "price_asc", "price_desc", "eta"]).default("rating"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

interface ResolvedUserLocationAndSafety {
  city: SupportedCity | null;
  lat: number | null;
  lng: number | null;
  diet: DietType | null;
  allergens: string[];
}

function normalizeCityName(raw?: string): SupportedCity | null {
  if (!raw) return null;
  const found = SUPPORTED_CITIES.find((c) => c.toLowerCase() === raw.toLowerCase());
  if (!found) {
    throw new AppError(
      ERROR_CODES.INVALID_INPUT,
      `Unsupported city '${raw}'. Supported cities: ${SUPPORTED_CITIES.join(", ")}.`,
      400,
    );
  }
  return found;
}

async function resolveUserContext(
  userId?: string,
  explicitCity?: string,
  explicitDiet?: DietType,
  explicitAllergens?: string | string[],
): Promise<ResolvedUserLocationAndSafety> {
  const normalizedExplicitCity = normalizeCityName(explicitCity);
  const parsedExplicitAllergens =
    explicitAllergens === undefined
      ? null
      : normalizeAllergens(
          Array.isArray(explicitAllergens) ? explicitAllergens : explicitAllergens.split(","),
        );

  if (!userId) {
    const fallbackCity = normalizedExplicitCity;
    const coords = fallbackCity ? CITY_CENTROIDS[fallbackCity] : null;
    return {
      city: fallbackCity,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      diet: explicitDiet ?? null,
      allergens: parsedExplicitAllergens ?? [],
    };
  }

  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
    },
  });

  const defaultAddr = user?.addresses[0] ?? null;
  const city = normalizedExplicitCity ?? (defaultAddr ? normalizeCityName(defaultAddr.city) : null);
  const coords =
    defaultAddr && (!normalizedExplicitCity || defaultAddr.city === normalizedExplicitCity)
      ? { lat: defaultAddr.lat, lng: defaultAddr.lng }
      : city
        ? CITY_CENTROIDS[city]
        : null;

  const userAllergens = user?.profile?.allergens ?? [];
  const mergedAllergens = parsedExplicitAllergens
    ? normalizeAllergens([...userAllergens, ...parsedExplicitAllergens])
    : userAllergens;

  return {
    city,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    diet: explicitDiet ?? (user?.profile?.diet as DietType | undefined) ?? null,
    allergens: mergedAllergens,
  };
}

function buildDishWhereFilter(params: {
  query?: string;
  maxPriceRupees?: number;
  minPriceRupees?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  diet: DietType | null;
  allergens: string[];
  includeUnsafe?: boolean;
}) {
  const dishWhere: Record<string, unknown> = {};
  if (params.maxPriceRupees !== undefined || params.minPriceRupees !== undefined) {
    dishWhere.pricePaise = {
      ...(params.minPriceRupees !== undefined
        ? { gte: Math.round(params.minPriceRupees * 100) }
        : {}),
      ...(params.maxPriceRupees !== undefined
        ? { lte: Math.round(params.maxPriceRupees * 100) }
        : {}),
    };
  }
  if (params.minSpiceLevel !== undefined || params.maxSpiceLevel !== undefined) {
    dishWhere.spiceLevel = {
      ...(params.minSpiceLevel !== undefined ? { gte: params.minSpiceLevel } : {}),
      ...(params.maxSpiceLevel !== undefined ? { lte: params.maxSpiceLevel } : {}),
    };
  }

  if (!params.includeUnsafe && params.diet) {
    if (params.diet === "veg") {
      dishWhere.vegType = "veg";
    } else if (params.diet === "jain") {
      dishWhere.vegType = "veg";
      dishWhere.jainFriendly = true;
    } else if (params.diet === "eggetarian") {
      dishWhere.vegType = { in: ["veg", "egg"] };
    }
  }

  if (!params.includeUnsafe && params.allergens.length > 0) {
    dishWhere.NOT = {
      allergens: { hasSome: params.allergens },
    };
  }

  if (params.query) {
    dishWhere.name = { contains: params.query, mode: "insensitive" };
  }

  return dishWhere;
}

const GENERIC_NON_FOOD_QUERY_RE =
  /^(?:light|mild|spicy|healthy|quick|fast|cheap|affordable|good|best|nice|tasty|vegetarian|veg|vegan|jain|eggetarian|non[- ]?veg|gluten[- ]?free|dairy[- ]?free|peanut[- ]?free|soy[- ]?free|egg[- ]?free|nut[- ]?free|breakfast|lunch|dinner|snacks?|food|meal|meals|dish|dishes|items?|options?|menu|restaurant|restaurants|\s)+$/i;

function normalizeCatalogQuery(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (GENERIC_NON_FOOD_QUERY_RE.test(trimmed)) return undefined;
  return trimmed;
}

export async function searchRestaurants(rawInput: unknown, userId?: string) {
  const parsed = searchRestaurantsInputSchema.parse(rawInput);
  const effectiveQuery = normalizeCatalogQuery(parsed.query);
  const input = { ...parsed, query: effectiveQuery };
  const ctx = await resolveUserContext(userId, input.city, input.diet, input.allergens);
  const prisma = getPrisma();

  const dishFilterForMatching = buildDishWhereFilter({
    maxPriceRupees: input.maxPriceRupees,
    minPriceRupees: input.minPriceRupees,
    minSpiceLevel: input.minSpiceLevel,
    maxSpiceLevel: input.maxSpiceLevel,
    diet: ctx.diet,
    allergens: ctx.allergens,
    includeUnsafe: input.includeIncompatible,
  });

  const restaurantWhere: Record<string, unknown> = {
    ...(ctx.city ? { city: ctx.city } : {}),
    ...(input.cuisine ? { cuisine: { contains: input.cuisine, mode: "insensitive" } } : {}),
    ...(input.minRating !== undefined ? { rating: { gte: input.minRating } } : {}),
    ...(!input.includeClosed ? { isOpen: true } : {}),
  };

  if (input.query) {
    restaurantWhere.OR = [
      { name: { contains: input.query, mode: "insensitive" } },
      { cuisine: { contains: input.query, mode: "insensitive" } },
      {
        dishes: {
          some: {
            ...dishFilterForMatching,
            name: { contains: input.query, mode: "insensitive" },
          },
        },
      },
    ];
  } else if (
    input.maxPriceRupees !== undefined ||
    input.minPriceRupees !== undefined ||
    input.minSpiceLevel !== undefined ||
    input.maxSpiceLevel !== undefined
  ) {
    restaurantWhere.dishes = { some: dishFilterForMatching };
  }

  const restaurants = await prisma.restaurant.findMany({
    where: restaurantWhere,
    include: {
      dishes: {
        where: dishFilterForMatching,
        orderBy: [{ rating: "desc" }, { pricePaise: "asc" }],
      },
    },
    orderBy: [{ rating: "desc" }, { id: "asc" }],
  });

  const enriched = restaurants
    .map((r) => {
      const userLat = ctx.lat ?? CITY_CENTROIDS[r.city as SupportedCity]?.lat ?? r.lat;
      const userLng = ctx.lng ?? CITY_CENTROIDS[r.city as SupportedCity]?.lng ?? r.lng;
      const distanceKm = calculateHaversineDistanceKm(r.lat, r.lng, userLat, userLng);
      const travelMinutes = calculateTravelMinutes(distanceKm);

      const candidateDishes = input.query
        ? r.dishes.filter(
            (d) =>
              d.name.toLowerCase().includes(input.query!.toLowerCase()) ||
              r.name.toLowerCase().includes(input.query!.toLowerCase()) ||
              r.cuisine.toLowerCase().includes(input.query!.toLowerCase()),
          )
        : r.dishes;

      const filteredByEtaAndSafety = candidateDishes
        .map((d) => {
          const etaMinutes = d.prepMinutes + travelMinutes;
          const safety = ctx.diet
            ? evaluateDishSafety({
                userDiet: ctx.diet,
                userAllergens: ctx.allergens,
                restaurantIsOpen: r.isOpen,
                restaurantName: r.name,
                dishVegType: d.vegType as VegType,
                dishJainFriendly: d.jainFriendly,
                dishAllergens: d.allergens,
                dishName: d.name,
              })
            : { isSafe: true, reasons: [] };

          return {
            id: d.id,
            name: d.name,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            spiceLevel: d.spiceLevel,
            allergens: d.allergens,
            priceRupees: d.pricePaise / 100,
            pricePaise: d.pricePaise,
            prepMinutes: d.prepMinutes,
            estimatedEtaMinutes: etaMinutes,
            rating: d.rating,
            isSafeForUser: safety.isSafe,
            blockedReasons: safety.reasons.map((x) => ({ code: x.code, message: x.message })),
          };
        })
        .filter((d) => {
          if (input.maxEtaMinutes !== undefined && d.estimatedEtaMinutes > input.maxEtaMinutes) {
            return false;
          }
          if (!input.includeIncompatible && !d.isSafeForUser && r.isOpen) {
            return false;
          }
          return true;
        });

      const minEta =
        filteredByEtaAndSafety.length > 0
          ? Math.min(...filteredByEtaAndSafety.map((d) => d.estimatedEtaMinutes))
          : travelMinutes + 15;

      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        descriptionUntrusted: r.description,
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
        distanceKm,
        travelMinutes,
        estimatedEtaMinutes: minEta,
        matchingDishesCount: filteredByEtaAndSafety.length,
        sampleDishes: filteredByEtaAndSafety.slice(0, 5),
      };
    })
    .filter((r) => {
      if (input.maxEtaMinutes !== undefined && r.matchingDishesCount === 0) {
        return false;
      }
      if (
        (input.query ||
          input.maxPriceRupees !== undefined ||
          input.minPriceRupees !== undefined ||
          input.minSpiceLevel !== undefined ||
          input.maxSpiceLevel !== undefined) &&
        r.matchingDishesCount === 0
      ) {
        return false;
      }
      return true;
    });

  if (input.sortBy === "eta") {
    enriched.sort((a, b) => a.estimatedEtaMinutes - b.estimatedEtaMinutes || b.rating - a.rating);
  } else if (input.sortBy === "price") {
    enriched.sort((a, b) => a.priceBand - b.priceBand || b.rating - a.rating);
  } else {
    enriched.sort((a, b) => b.rating - a.rating || a.estimatedEtaMinutes - b.estimatedEtaMinutes);
  }

  const paged = enriched.slice(input.offset, input.offset + input.limit);
  return {
    city: ctx.city,
    totalMatches: enriched.length,
    limit: input.limit,
    offset: input.offset,
    restaurants: paged,
  };
}

export async function getMenu(rawInput: unknown, userId?: string) {
  const input = getMenuInputSchema.parse(rawInput);
  const prisma = getPrisma();
  const restaurant = await prisma.restaurant.findUnique({ where: { id: input.restaurantId } });
  if (!restaurant) {
    throw new AppError(
      ERROR_CODES.RESTAURANT_NOT_FOUND,
      `Restaurant '${input.restaurantId}' not found.`,
      404,
    );
  }

  const ctx = await resolveUserContext(userId, restaurant.city);
  const userLat =
    ctx.lat ?? CITY_CENTROIDS[restaurant.city as SupportedCity]?.lat ?? restaurant.lat;
  const userLng =
    ctx.lng ?? CITY_CENTROIDS[restaurant.city as SupportedCity]?.lng ?? restaurant.lng;
  const distanceKm = calculateHaversineDistanceKm(restaurant.lat, restaurant.lng, userLat, userLng);
  const travelMinutes = calculateTravelMinutes(distanceKm);

  const dishWhere = buildDishWhereFilter({
    query: input.query,
    maxPriceRupees: input.maxPriceRupees,
    minPriceRupees: input.minPriceRupees,
    minSpiceLevel: input.minSpiceLevel,
    maxSpiceLevel: input.maxSpiceLevel,
    diet: ctx.diet,
    allergens: ctx.allergens,
    includeUnsafe: input.includeUnsafe,
  });

  const orderBy =
    input.sortBy === "price_asc"
      ? [{ pricePaise: "asc" as const }, { rating: "desc" as const }]
      : input.sortBy === "price_desc"
        ? [{ pricePaise: "desc" as const }, { rating: "desc" as const }]
        : [{ rating: "desc" as const }, { id: "asc" as const }];

  const dishes = await prisma.dish.findMany({
    where: {
      restaurantId: restaurant.id,
      ...dishWhere,
    },
    orderBy,
  });

  const mappedDishes = dishes
    .map((d) => {
      const safety = ctx.diet
        ? evaluateDishSafety({
            userDiet: ctx.diet,
            userAllergens: ctx.allergens,
            restaurantIsOpen: true, // Evaluate dish-level diet/allergen flags independently of closed status
            restaurantName: restaurant.name,
            dishVegType: d.vegType as VegType,
            dishJainFriendly: d.jainFriendly,
            dishAllergens: d.allergens,
            dishName: d.name,
          })
        : { isSafe: true, reasons: [] };

      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        priceRupees: d.pricePaise / 100,
        pricePaise: d.pricePaise,
        prepMinutes: d.prepMinutes,
        estimatedEtaMinutes: d.prepMinutes + travelMinutes,
        rating: d.rating,
        isSafeForUser: restaurant.isOpen && safety.isSafe,
        blockedReasons: [
          ...(!restaurant.isOpen
            ? [{ code: ERROR_CODES.RESTAURANT_CLOSED, message: "Restaurant is closed." }]
            : []),
          ...safety.reasons.map((r) => ({ code: r.code, message: r.message })),
        ],
      };
    })
    .filter(
      (d) =>
        input.includeUnsafe ||
        d.blockedReasons.every((b) => b.code === ERROR_CODES.RESTAURANT_CLOSED),
    );

  if (input.sortBy === "eta") {
    mappedDishes.sort((a, b) => a.estimatedEtaMinutes - b.estimatedEtaMinutes);
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      descriptionUntrusted: restaurant.description,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
      distanceKm,
      travelMinutes,
    },
    totalDishes: mappedDishes.length,
    limit: input.limit,
    offset: input.offset,
    dishes: mappedDishes.slice(input.offset, input.offset + input.limit),
  };
}

export async function getDishById(dishId: string, userId?: string) {
  const prisma = getPrisma();
  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });
  if (!dish) {
    throw new AppError(ERROR_CODES.DISH_NOT_FOUND, `Dish '${dishId}' not found.`, 404);
  }

  const ctx = await resolveUserContext(userId, dish.restaurant.city);
  const userLat =
    ctx.lat ?? CITY_CENTROIDS[dish.restaurant.city as SupportedCity]?.lat ?? dish.restaurant.lat;
  const userLng =
    ctx.lng ?? CITY_CENTROIDS[dish.restaurant.city as SupportedCity]?.lng ?? dish.restaurant.lng;
  const distanceKm = calculateHaversineDistanceKm(
    dish.restaurant.lat,
    dish.restaurant.lng,
    userLat,
    userLng,
  );
  const travelMinutes = calculateTravelMinutes(distanceKm);

  const safety = ctx.diet
    ? evaluateDishSafety({
        userDiet: ctx.diet,
        userAllergens: ctx.allergens,
        restaurantIsOpen: dish.restaurant.isOpen,
        restaurantName: dish.restaurant.name,
        dishVegType: dish.vegType as VegType,
        dishJainFriendly: dish.jainFriendly,
        dishAllergens: dish.allergens,
        dishName: dish.name,
      })
    : { isSafe: true, reasons: [] };

  return {
    id: dish.id,
    name: dish.name,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: dish.allergens,
    priceRupees: dish.pricePaise / 100,
    pricePaise: dish.pricePaise,
    prepMinutes: dish.prepMinutes,
    estimatedEtaMinutes: dish.prepMinutes + travelMinutes,
    rating: dish.rating,
    isSafeForUser: safety.isSafe,
    blockedReasons: safety.reasons.map((r) => ({ code: r.code, message: r.message })),
    restaurant: {
      id: dish.restaurant.id,
      name: dish.restaurant.name,
      city: dish.restaurant.city,
      cuisine: dish.restaurant.cuisine,
      isOpen: dish.restaurant.isOpen,
      rating: dish.restaurant.rating,
      distanceKm,
      travelMinutes,
    },
  };
}

export async function searchDishes(rawInput: unknown, userId?: string) {
  const input = searchDishesInputSchema.parse(rawInput);
  const ctx = await resolveUserContext(userId, input.city);
  const prisma = getPrisma();

  const dishWhere = buildDishWhereFilter({
    query: input.query,
    maxPriceRupees: input.maxPriceRupees,
    minPriceRupees: input.minPriceRupees,
    minSpiceLevel: input.minSpiceLevel,
    maxSpiceLevel: input.maxSpiceLevel,
    diet: ctx.diet,
    allergens: ctx.allergens,
    includeUnsafe: input.includeUnsafe,
  });

  const dishes = await prisma.dish.findMany({
    where: {
      ...dishWhere,
      restaurant: {
        ...(ctx.city ? { city: ctx.city } : {}),
        ...(input.cuisine ? { cuisine: { equals: input.cuisine, mode: "insensitive" } } : {}),
        ...(input.minRating !== undefined ? { rating: { gte: input.minRating } } : {}),
        ...(!input.includeClosed ? { isOpen: true } : {}),
      },
    },
    include: { restaurant: true },
    orderBy:
      input.sortBy === "price_asc"
        ? [{ pricePaise: "asc" }]
        : input.sortBy === "price_desc"
          ? [{ pricePaise: "desc" }]
          : [{ rating: "desc" }],
  });

  const results = dishes
    .map((d) => {
      const userLat =
        ctx.lat ?? CITY_CENTROIDS[d.restaurant.city as SupportedCity]?.lat ?? d.restaurant.lat;
      const userLng =
        ctx.lng ?? CITY_CENTROIDS[d.restaurant.city as SupportedCity]?.lng ?? d.restaurant.lng;
      const distanceKm = calculateHaversineDistanceKm(
        d.restaurant.lat,
        d.restaurant.lng,
        userLat,
        userLng,
      );
      const travelMinutes = calculateTravelMinutes(distanceKm);
      const estimatedEtaMinutes = d.prepMinutes + travelMinutes;

      const safety = ctx.diet
        ? evaluateDishSafety({
            userDiet: ctx.diet,
            userAllergens: ctx.allergens,
            restaurantIsOpen: d.restaurant.isOpen,
            restaurantName: d.restaurant.name,
            dishVegType: d.vegType as VegType,
            dishJainFriendly: d.jainFriendly,
            dishAllergens: d.allergens,
            dishName: d.name,
          })
        : { isSafe: true, reasons: [] };

      return {
        dishId: d.id,
        dishName: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        priceRupees: d.pricePaise / 100,
        pricePaise: d.pricePaise,
        prepMinutes: d.prepMinutes,
        estimatedTravelMinutes: travelMinutes,
        estimatedEtaMinutes,
        rating: d.rating,
        isSafeForUser: safety.isSafe,
        blockedReasons: safety.reasons.map((r) => ({ code: r.code, message: r.message })),
        restaurant: {
          id: d.restaurant.id,
          name: d.restaurant.name,
          city: d.restaurant.city,
          cuisine: d.restaurant.cuisine,
          rating: d.restaurant.rating,
          isOpen: d.restaurant.isOpen,
          distanceKm,
        },
      };
    })
    .filter((item) => {
      if (input.maxEtaMinutes !== undefined && item.estimatedEtaMinutes > input.maxEtaMinutes) {
        return false;
      }
      if (!input.includeUnsafe && !item.isSafeForUser) {
        return false;
      }
      return true;
    });

  if (input.sortBy === "eta") {
    results.sort((a, b) => a.estimatedEtaMinutes - b.estimatedEtaMinutes || b.rating - a.rating);
  }

  return {
    city: ctx.city,
    totalMatches: results.length,
    limit: input.limit,
    offset: input.offset,
    dishes: results.slice(input.offset, input.offset + input.limit),
  };
}
