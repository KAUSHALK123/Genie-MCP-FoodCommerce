import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { normalizeAllergens, SUPPORTED_CITIES } from "@twiggy/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const rawRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1).max(120),
  city: z.enum(SUPPORTED_CITIES),
  cuisine: z.string().min(1).max(60),
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1).max(32),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const rawDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1).max(160),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

export interface SeedSummary {
  restaurantsCount: number;
  dishesCount: number;
  citiesCount: number;
  durationMs: number;
}

export async function seedDatabase(prisma: PrismaClient): Promise<SeedSummary> {
  const started = Date.now();
  const dataDir = path.resolve(__dirname, "../../../data/twiggy_genie_v1");

  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8"),
  ) as unknown[];
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8"),
  ) as unknown[];

  const restaurantIds = new Set<string>();
  const validRestaurants = restaurantsRaw.map((row, idx) => {
    const parsed = rawRestaurantSchema.safeParse(row);
    if (!parsed.success) {
      throw new Error(`Invalid restaurant at index ${idx}: ${parsed.error.message}`);
    }
    if (restaurantIds.has(parsed.data.id)) {
      throw new Error(`Duplicate restaurant ID: ${parsed.data.id}`);
    }
    restaurantIds.add(parsed.data.id);
    return parsed.data;
  });

  const dishIds = new Set<string>();
  const validDishes = dishesRaw.map((row, idx) => {
    const parsed = rawDishSchema.safeParse(row);
    if (!parsed.success) {
      throw new Error(`Invalid dish at index ${idx}: ${parsed.error.message}`);
    }
    if (dishIds.has(parsed.data.id)) {
      throw new Error(`Duplicate dish ID: ${parsed.data.id}`);
    }
    if (!restaurantIds.has(parsed.data.restaurant_id)) {
      throw new Error(
        `Dish ${parsed.data.id} references unknown restaurant_id ${parsed.data.restaurant_id}`,
      );
    }
    dishIds.add(parsed.data.id);
    return {
      id: parsed.data.id,
      restaurant_id: parsed.data.restaurant_id,
      name: parsed.data.name,
      veg_type: parsed.data.veg_type,
      jain_friendly: parsed.data.jain_friendly,
      spice_level: parsed.data.spice_level,
      allergens: normalizeAllergens(parsed.data.allergens),
      price_paise: parsed.data.price * 100,
      prep_minutes: parsed.data.prep_minutes,
      rating: parsed.data.rating,
    };
  });

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`
        INSERT INTO restaurants (
          id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band
        )
        SELECT
          id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band
        FROM jsonb_to_recordset(${JSON.stringify(validRestaurants)}::jsonb) AS x(
          id varchar(16),
          name varchar(120),
          city varchar(60),
          cuisine varchar(60),
          description text,
          lat double precision,
          lng double precision,
          rating double precision,
          open_hours varchar(32),
          is_open boolean,
          price_band smallint
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          city = EXCLUDED.city,
          cuisine = EXCLUDED.cuisine,
          description = EXCLUDED.description,
          lat = EXCLUDED.lat,
          lng = EXCLUDED.lng,
          rating = EXCLUDED.rating,
          open_hours = EXCLUDED.open_hours,
          is_open = EXCLUDED.is_open,
          price_band = EXCLUDED.price_band
      `,
    );

    const chunkSize = 1000;
    for (let i = 0; i < validDishes.length; i += chunkSize) {
      const chunk = validDishes.slice(i, i + chunkSize);
      await tx.$executeRaw(
        Prisma.sql`
          INSERT INTO dishes (
            id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price_paise, prep_minutes, rating
          )
          SELECT
            id, restaurant_id, name, veg_type::"VegType", jain_friendly, spice_level, allergens, price_paise, prep_minutes, rating
          FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS x(
            id varchar(16),
            restaurant_id varchar(16),
            name varchar(160),
            veg_type text,
            jain_friendly boolean,
            spice_level smallint,
            allergens text[],
            price_paise integer,
            prep_minutes integer,
            rating double precision
          )
          ON CONFLICT (id) DO UPDATE SET
            restaurant_id = EXCLUDED.restaurant_id,
            name = EXCLUDED.name,
            veg_type = EXCLUDED.veg_type,
            jain_friendly = EXCLUDED.jain_friendly,
            spice_level = EXCLUDED.spice_level,
            allergens = EXCLUDED.allergens,
            price_paise = EXCLUDED.price_paise,
            prep_minutes = EXCLUDED.prep_minutes,
            rating = EXCLUDED.rating
        `,
      );
    }
  });

  const [restaurantsCount, dishesCount, cityRows] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.restaurant.findMany({ select: { city: true }, distinct: ["city"] }),
  ]);

  return {
    restaurantsCount,
    dishesCount,
    citiesCount: cityRows.length,
    durationMs: Date.now() - started,
  };
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  const connectionString =
    process.env.SEED_TARGET === "test" ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DATABASE_URL (or TEST_DATABASE_URL) in .env");
  }
  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  seedDatabase(prisma)
    .then((summary) => {
      console.log("Seed completed:", summary);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
