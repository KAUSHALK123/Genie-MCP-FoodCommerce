import { getEnv } from "../../src/config/env.js";
import { getPrisma } from "../../src/database/prisma.js";
import { seedDatabase } from "../../prisma/seed.js";

let seeded = false;

export async function ensureTestDbReady(): Promise<void> {
  const env = getEnv();
  if (env.NODE_ENV !== "test") {
    throw new Error("Test helper can only run in NODE_ENV=test");
  }
  if (!env.TEST_DATABASE_URL || env.ACTIVE_DATABASE_URL !== env.TEST_DATABASE_URL) {
    throw new Error("Safety abort: tests are not pointing to isolated TEST_DATABASE_URL!");
  }

  const prisma = getPrisma();
  if (!seeded) {
    const rCount = await prisma.restaurant.count();
    const dCount = await prisma.dish.count();
    if (rCount !== 120 || dCount !== 3000) {
      await seedDatabase(prisma);
    }
    seeded = true;
  }
}

export async function resetTestUserData(): Promise<void> {
  const prisma = getPrisma();
  // Delete only user-generated data; never touch catalog (restaurants/dishes)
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
