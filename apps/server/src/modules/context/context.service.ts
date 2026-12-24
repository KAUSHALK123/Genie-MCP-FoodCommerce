import {
  AppError,
  CITY_CENTROIDS,
  ERROR_CODES,
  SUPPORTED_CITIES,
  type SupportedCity,
} from "@twiggy/shared";
import { z } from "zod";
import { getPrisma } from "../../database/prisma.js";
import { searchDishes } from "../restaurants/catalog.service.js";

export type MealSlot = "breakfast" | "lunch" | "evening_snacks" | "dinner" | "late_night";
export type WeatherCondition = "rainy" | "hot" | "cool" | "pleasant" | "unknown";

export interface ContextWeatherInfo {
  status: "live" | "unavailable";
  condition: WeatherCondition;
  temperatureC: number | null;
  weatherCode: number | null;
  label: string;
  cached: boolean;
  source: "open-meteo";
}

export interface ContextRecommendationsResult {
  city: SupportedCity;
  timezone: "Asia/Kolkata";
  localHour: number;
  localTimeLabel: string;
  mealSlot: MealSlot;
  mealLabel: string;
  weather: ContextWeatherInfo;
  heuristicNote: string;
  safetyNote: string;
  suggestedPrompts: string[];
  dishes: Awaited<ReturnType<typeof searchDishes>>["dishes"];
}

const contextQuerySchema = z.object({
  city: z.string().trim().optional(),
  nowIso: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(12).default(4),
});

interface WeatherCacheEntry {
  fetchedAt: number;
  weather: Omit<ContextWeatherInfo, "cached">;
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const weatherCache = new Map<SupportedCity, WeatherCacheEntry>();

export function clearWeatherCacheForTest(): void {
  weatherCache.clear();
}

export function getIstClockParts(now: Date): { hour: number; minute: number; label: string } {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hourStr = parts.find((p) => p.type === "hour")?.value ?? "12";
  const minStr = parts.find((p) => p.type === "minute")?.value ?? "00";
  const hour = Number.parseInt(hourStr, 10) % 24;
  const minute = Number.parseInt(minStr, 10) % 60;
  return {
    hour,
    minute,
    label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} IST`,
  };
}

export function resolveMealSlot(
  hour: number,
  minute: number,
): { mealSlot: MealSlot; mealLabel: string; queryKeywords: string[]; maxEtaMinutes?: number } {
  const totalMinutes = hour * 60 + minute;
  if (totalMinutes >= 6 * 60 && totalMinutes < 11 * 60) {
    return {
      mealSlot: "breakfast",
      mealLabel: "Breakfast Time",
      queryKeywords: ["dosa", "idli", "poha"],
      maxEtaMinutes: 35,
    };
  }
  if (totalMinutes >= 11 * 60 && totalMinutes < 16 * 60) {
    return {
      mealSlot: "lunch",
      mealLabel: "Lunch Hour",
      queryKeywords: ["biryani", "thali", "bowl"],
      maxEtaMinutes: 45,
    };
  }
  if (totalMinutes >= 16 * 60 && totalMinutes < 19 * 60) {
    return {
      mealSlot: "evening_snacks",
      mealLabel: "Evening Cravings",
      queryKeywords: ["chaat", "momo", "samosa", "roll"],
      maxEtaMinutes: 35,
    };
  }
  if (totalMinutes >= 19 * 60 && totalMinutes < 22 * 60 + 30) {
    return {
      mealSlot: "dinner",
      mealLabel: "Dinner Time",
      queryKeywords: ["paneer", "curry", "biryani", "noodle"],
    };
  }
  return {
    mealSlot: "late_night",
    mealLabel: "Late Night Bites",
    queryKeywords: ["roll", "noodle", "burger"],
    maxEtaMinutes: 35,
  };
}

function classifyOpenMeteoWeather(
  temperatureC: number,
  weatherCode: number,
): { condition: WeatherCondition; label: string } {
  const isRainy =
    (weatherCode >= 51 && weatherCode <= 67) ||
    (weatherCode >= 80 && weatherCode <= 82) ||
    (weatherCode >= 95 && weatherCode <= 99);

  if (isRainy) {
    return {
      condition: "rainy",
      label: `${Math.round(temperatureC)}°C · Rainy`,
    };
  }
  if (temperatureC >= 32) {
    return {
      condition: "hot",
      label: `${Math.round(temperatureC)}°C · Warm`,
    };
  }
  if (temperatureC <= 20) {
    return {
      condition: "cool",
      label: `${Math.round(temperatureC)}°C · Cool`,
    };
  }
  return {
    condition: "pleasant",
    label: `${Math.round(temperatureC)}°C · Pleasant`,
  };
}

export async function fetchCityWeather(city: SupportedCity): Promise<ContextWeatherInfo> {
  const existing = weatherCache.get(city);
  if (existing && Date.now() - existing.fetchedAt < WEATHER_CACHE_TTL_MS) {
    return { ...existing.weather, cached: true };
  }

  const coords = CITY_CENTROIDS[city];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3000),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return {
        status: "unavailable",
        condition: "unknown",
        temperatureC: null,
        weatherCode: null,
        label: "Weather unavailable",
        cached: false,
        source: "open-meteo",
      };
    }

    const payload = (await res.json()) as {
      current?: {
        temperature_2m?: unknown;
        weather_code?: unknown;
      };
    };

    const temp = payload.current?.temperature_2m;
    const code = payload.current?.weather_code;
    if (typeof temp !== "number" || typeof code !== "number" || Number.isNaN(temp)) {
      return {
        status: "unavailable",
        condition: "unknown",
        temperatureC: null,
        weatherCode: null,
        label: "Weather unavailable",
        cached: false,
        source: "open-meteo",
      };
    }

    const classified = classifyOpenMeteoWeather(temp, code);
    const entry: Omit<ContextWeatherInfo, "cached"> = {
      status: "live",
      condition: classified.condition,
      temperatureC: Math.round(temp * 10) / 10,
      weatherCode: code,
      label: classified.label,
      source: "open-meteo",
    };

    weatherCache.set(city, { fetchedAt: Date.now(), weather: entry });
    return { ...entry, cached: false };
  } catch {
    return {
      status: "unavailable",
      condition: "unknown",
      temperatureC: null,
      weatherCode: null,
      label: "Weather unavailable",
      cached: false,
      source: "open-meteo",
    };
  }
}

function buildHeuristicPrompts(params: {
  mealSlot: MealSlot;
  condition: WeatherCondition;
  diet: string;
  budgetRupees: number | null;
}): { heuristicNote: string; suggestedPrompts: string[] } {
  const budgetCap = params.budgetRupees ? Math.min(params.budgetRupees, 400) : 350;
  const dietWord =
    params.diet === "jain"
      ? "Jain"
      : params.diet === "veg"
        ? "vegetarian"
        : params.diet === "eggetarian"
          ? "eggetarian"
          : "";

  const weatherCue =
    params.condition === "rainy"
      ? "Rainy outside — hot soups, spicy bowls, or crisp snacks fit nicely."
      : params.condition === "cool"
        ? "Cool air — warm comfort curries, biryani, or steaming noodles hit the spot."
        : params.condition === "hot"
          ? "Warm outside — lighter plates, fresh bowls, or cooling treats work best."
          : params.condition === "pleasant"
            ? "Pleasant weather — great time for fresh favorites delivered on schedule."
            : "Weather feed paused — ranking purely by local meal hour and your safety filters.";

  const mealPromptMap: Record<MealSlot, string[]> = {
    breakfast: [
      `Quick ${dietWord ? `${dietWord} ` : ""}breakfast dosa or idli under ₹${budgetCap}`,
      `Something light and fast within 30 minutes`,
    ],
    lunch: [
      `Filling ${dietWord ? `${dietWord} ` : ""}lunch bowl or biryani under ₹${budgetCap}`,
      `High-rated lunch delivered within 35 minutes`,
    ],
    evening_snacks: [
      `Crispy ${dietWord ? `${dietWord} ` : ""}evening snacks under ₹250`,
      `Something spicy and quick right now`,
    ],
    dinner: [
      `Cozy ${dietWord ? `${dietWord} ` : ""}dinner under ₹${budgetCap}`,
      `Top-rated restaurant favorites near me`,
    ],
    late_night: [
      `Fast late-night ${dietWord ? `${dietWord} ` : ""}bites under ₹${budgetCap}`,
      `Quick comfort food arriving within 35 minutes`,
    ],
  };

  const weatherPrompt =
    params.condition === "rainy"
      ? `Hot & spicy ${dietWord ? `${dietWord} ` : ""}comfort food under ₹${budgetCap}`
      : params.condition === "hot"
        ? `Light & mild ${dietWord ? `${dietWord} ` : ""}meal under ₹${budgetCap}`
        : params.condition === "cool"
          ? `Warm ${dietWord ? `${dietWord} ` : ""}biryani or curry under ₹${budgetCap}`
          : `Chef favorites under ₹${budgetCap}`;

  return {
    heuristicNote: weatherCue,
    suggestedPrompts: [
      ...mealPromptMap[params.mealSlot],
      weatherPrompt,
      `Show safe ${dietWord || "compatible"} options without my allergens`,
      "Track my order",
      "Reorder my last meal",
    ],
  };
}

export async function getContextualRecommendations(
  userId: string,
  rawQuery: unknown,
): Promise<ContextRecommendationsResult> {
  const query = contextQuerySchema.parse(rawQuery ?? {});
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      profile: true,
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        take: 1,
      },
    },
  });

  if (!user || !user.profile) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
  }

  let resolvedCity: SupportedCity = "Bengaluru";
  if (query.city) {
    const matched = SUPPORTED_CITIES.find(
      (c) => c.toLowerCase() === query.city!.trim().toLowerCase(),
    );
    if (!matched) {
      throw new AppError(
        ERROR_CODES.INVALID_INPUT,
        `Unsupported city '${query.city}'. Supported cities: ${SUPPORTED_CITIES.join(", ")}.`,
        400,
      );
    }
    resolvedCity = matched;
  } else if (user.addresses[0]?.city) {
    const defaultCity = user.addresses[0].city;
    const addrCity = SUPPORTED_CITIES.find((c) => c.toLowerCase() === defaultCity.toLowerCase());
    if (addrCity) resolvedCity = addrCity;
  }

  const now = query.nowIso ? new Date(query.nowIso) : new Date();
  const clock = getIstClockParts(now);
  const slot = resolveMealSlot(clock.hour, clock.minute);
  const weather = await fetchCityWeather(resolvedCity);

  const budgetRupees =
    user.profile.defaultBudgetPaise != null ? user.profile.defaultBudgetPaise / 100 : null;

  const { heuristicNote, suggestedPrompts } = buildHeuristicPrompts({
    mealSlot: slot.mealSlot,
    condition: weather.condition,
    diet: user.profile.diet,
    budgetRupees,
  });

  // Heuristic dish filter: warm/spicy bias when rainy or cool, mild/light bias when hot,
  // while NEVER bypassing user diet, declared allergens, open restaurants, or stored budget.
  const searchResult = await searchDishes(
    {
      city: resolvedCity,
      maxPriceRupees: budgetRupees ?? undefined,
      maxEtaMinutes: slot.maxEtaMinutes,
      minSpiceLevel:
        weather.condition === "rainy" &&
        (user.profile.preferredSpiceMax === null || user.profile.preferredSpiceMax >= 2)
          ? 2
          : undefined,
      maxSpiceLevel:
        user.profile.preferredSpiceMax !== null
          ? user.profile.preferredSpiceMax
          : weather.condition === "hot"
            ? 2
            : undefined,
      sortBy: slot.mealSlot === "late_night" || slot.mealSlot === "breakfast" ? "eta" : "rating",
      limit: query.limit,
    },
    userId,
  );

  // If weather spice heuristic was too restrictive for this user's strict diet/city, broaden safely
  let dishes = searchResult.dishes;
  if (dishes.length === 0) {
    const fallback = await searchDishes(
      {
        city: resolvedCity,
        maxPriceRupees: budgetRupees ?? undefined,
        maxSpiceLevel: user.profile.preferredSpiceMax ?? undefined,
        sortBy: "rating",
        limit: query.limit,
      },
      userId,
    );
    dishes = fallback.dishes;
  }

  return {
    city: resolvedCity,
    timezone: "Asia/Kolkata",
    localHour: clock.hour,
    localTimeLabel: clock.label,
    mealSlot: slot.mealSlot,
    mealLabel: slot.mealLabel,
    weather,
    heuristicNote,
    safetyNote:
      "Heuristic ranking only — diet rules, declared allergens, open restaurants, and budget limits always take strict precedence.",
    suggestedPrompts,
    dishes,
  };
}
