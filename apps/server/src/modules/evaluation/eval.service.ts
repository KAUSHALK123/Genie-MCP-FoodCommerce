import crypto from "node:crypto";
import { TokenKind } from "@prisma/client";
import { CITY_CENTROIDS, evalTokenRequestSchema, normalizeAllergens } from "@twiggy/shared";
import { getPrisma } from "../../database/prisma.js";
import { issueJwtForUser } from "../../middleware/auth.js";

export async function createEvalTokenUser(rawInput: unknown): Promise<{ token: string }> {
  const input = evalTokenRequestSchema.parse(rawInput);
  const prisma = getPrisma();

  const uniqueSuffix = crypto.randomUUID();
  const centroid = CITY_CENTROIDS[input.city];
  const normalizedAllergens = normalizeAllergens(input.allergens);
  const defaultBudgetPaise = input.budget != null ? Math.round(input.budget * 100) : null;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        email: `eval-${uniqueSuffix}@eval.twiggy.local`,
        passwordHash: null,
        name: `Eval User (${input.city})`,
        isEvalUser: true,
        expiresAt,
      },
    });

    await tx.userProfile.create({
      data: {
        userId: createdUser.id,
        diet: input.diet,
        allergens: normalizedAllergens,
        defaultBudgetPaise,
      },
    });

    await tx.userAddress.create({
      data: {
        userId: createdUser.id,
        label: "Eval Default",
        addressLine: `${input.city} Central Delivery Zone`,
        city: input.city,
        lat: centroid.lat,
        lng: centroid.lng,
        isDefault: true,
      },
    });

    await tx.cart.create({
      data: {
        userId: createdUser.id,
        activeBudgetPaise: defaultBudgetPaise,
      },
    });

    return createdUser;
  });

  const { token } = await issueJwtForUser({
    userId: user.id,
    tokenKind: TokenKind.eval,
    isEvalUser: true,
    ttlSeconds: 24 * 3600,
  });

  return { token };
}
