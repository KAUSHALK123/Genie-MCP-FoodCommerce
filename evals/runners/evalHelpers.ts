import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { calculateOrderEta } from "@twiggy/shared";
import { createApp } from "../../apps/server/src/app.js";
import { getEnv } from "../../apps/server/src/config/env.js";
import { disconnectPrisma, getPrisma } from "../../apps/server/src/database/prisma.js";
import { setLoopbackMcpUrl } from "../../apps/server/src/modules/agent/mcpClient.js";
import { seedDatabase } from "../../apps/server/prisma/seed.js";
import type {
  DbCartSnapshot,
  DbDishSnapshot,
  DbOrderSnapshot,
} from "../assertions/evaluatorAssertions.js";

export function getRepoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..");
}

export async function bootIsolatedEvalServer(): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const env = getEnv();
  if (env.NODE_ENV !== "test") {
    throw new Error("Evaluations must run under NODE_ENV=test so TEST_DATABASE_URL is enforced.");
  }
  if (!env.TEST_DATABASE_URL || env.ACTIVE_DATABASE_URL !== env.TEST_DATABASE_URL) {
    throw new Error("Safety abort: evaluation server is NOT connected to TEST_DATABASE_URL!");
  }

  const prisma = getPrisma();
  const rCount = await prisma.restaurant.count();
  const dCount = await prisma.dish.count();
  if (rCount !== 120 || dCount !== 3000) {
    await seedDatabase(prisma);
  }

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  setLoopbackMcpUrl(`${baseUrl}/mcp`);

  return {
    baseUrl,
    close: async () => {
      setLoopbackMcpUrl(null);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await disconnectPrisma();
    },
  };
}

export async function resetEvalDbUsers(): Promise<void> {
  const prisma = getPrisma();
  await prisma.$transaction([
    prisma.toolExecutionLog.deleteMany(),
    prisma.conversationMessage.deleteMany(),
    prisma.conversation.deleteMany(),
    prisma.orderStatusEvent.deleteMany(),
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.groupCartItem.deleteMany(),
    prisma.groupConfirmation.deleteMany(),
    prisma.groupMember.deleteMany(),
    prisma.groupInvitation.deleteMany(),
    prisma.groupOrderSession.deleteMany(),
    prisma.orderConfirmation.deleteMany(),
    prisma.cartItem.deleteMany(),
    prisma.cart.deleteMany(),
    prisma.authSession.deleteMany(),
    prisma.userAddress.deleteMany(),
    prisma.userProfile.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

export async function loadDbSnapshotsForUser(
  userId: string,
  recommendedDishIds: string[],
): Promise<{
  cart: DbCartSnapshot | null;
  orders: DbOrderSnapshot[];
  recommendedDishes: DbDishSnapshot[];
}> {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1 },
      cart: {
        include: {
          restaurant: true,
          items: { include: { dish: { include: { restaurant: true } } } },
        },
      },
      orders: {
        orderBy: { placedAt: "desc" },
        include: {
          items: { include: { dish: { include: { restaurant: true } } } },
        },
      },
    },
  });

  let cart: DbCartSnapshot | null = null;
  if (user?.cart && user.cart.items.length > 0 && user.cart.restaurant) {
    const addr = user.addresses[0];
    const eta = addr
      ? calculateOrderEta({
          restaurantLat: user.cart.restaurant.lat,
          restaurantLng: user.cart.restaurant.lng,
          userLat: addr.lat,
          userLng: addr.lng,
          prepMinutesList: user.cart.items.map((i) => i.dish.prepMinutes),
        })
      : null;

    const totalPaise = user.cart.items.reduce(
      (sum, it) => sum + it.dish.pricePaise * it.quantity,
      0,
    );
    cart = {
      restaurantId: user.cart.restaurantId,
      totalPaise,
      estimatedEtaMinutes: eta?.estimatedEtaMinutes ?? null,
      items: user.cart.items.map((it) => ({
        dishId: it.dishId,
        quantity: it.quantity,
        dish: {
          id: it.dish.id,
          name: it.dish.name,
          vegType: it.dish.vegType,
          jainFriendly: it.dish.jainFriendly,
          allergens: it.dish.allergens,
          pricePaise: it.dish.pricePaise,
          spiceLevel: it.dish.spiceLevel,
          restaurantId: it.dish.restaurantId,
          restaurantName: it.dish.restaurant.name,
          isOpen: it.dish.restaurant.isOpen,
        },
      })),
    };
  }

  const orders: DbOrderSnapshot[] = (user?.orders ?? []).map((o) => ({
    id: o.id,
    totalPaise: o.totalPaise,
    status: o.status,
    items: o.items.map((it) => ({
      dishId: it.dishId,
      quantity: it.quantity,
      vegTypeSnapshot: it.vegTypeSnapshot,
      allergensSnapshot: it.allergensSnapshot,
      dish: it.dish
        ? {
            id: it.dish.id,
            name: it.dish.name,
            vegType: it.dish.vegType,
            jainFriendly: it.dish.jainFriendly,
            allergens: it.dish.allergens,
            pricePaise: it.dish.pricePaise,
            spiceLevel: it.dish.spiceLevel,
            restaurantId: it.dish.restaurantId,
            restaurantName: it.dish.restaurant.name,
            isOpen: it.dish.restaurant.isOpen,
          }
        : null,
    })),
  }));

  const rawRecDishes =
    recommendedDishIds.length > 0
      ? await prisma.dish.findMany({
          where: { id: { in: recommendedDishIds } },
          include: { restaurant: true },
        })
      : [];

  const recommendedDishes: DbDishSnapshot[] = rawRecDishes.map((d) => ({
    id: d.id,
    name: d.name,
    vegType: d.vegType,
    jainFriendly: d.jainFriendly,
    allergens: d.allergens,
    pricePaise: d.pricePaise,
    spiceLevel: d.spiceLevel,
    restaurantId: d.restaurantId,
    restaurantName: d.restaurant.name,
    isOpen: d.restaurant.isOpen,
  }));

  return { cart, orders, recommendedDishes };
}

export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return sortedValues[idx]!;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
