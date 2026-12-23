import argon2 from "argon2";
import { TokenKind } from "@prisma/client";
import {
  AppError,
  CITY_CENTROIDS,
  ERROR_CODES,
  loginSchema,
  normalizeAllergens,
  signupSchema,
} from "@twiggy/shared";
import { getPrisma } from "../../database/prisma.js";
import { issueJwtForUser } from "../../middleware/auth.js";

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
    raw: false,
  });
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return argon2.verify(hash, plain);
}

export async function signupUser(rawInput: unknown) {
  const input = signupSchema.parse(rawInput);
  const prisma = getPrisma();

  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(
      ERROR_CODES.EMAIL_ALREADY_EXISTS,
      "An account with this email already exists.",
      409,
    );
  }

  const passwordHash = await hashPassword(input.password);
  const centroid = CITY_CENTROIDS[input.city];
  const lat = input.lat ?? centroid.lat;
  const lng = input.lng ?? centroid.lng;
  const normalizedAllergens = normalizeAllergens(input.allergens);
  const defaultBudgetPaise =
    input.defaultBudgetRupees != null ? input.defaultBudgetRupees * 100 : null;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        name: input.name,
        isEvalUser: false,
      },
    });

    const profile = await tx.userProfile.create({
      data: {
        userId: user.id,
        diet: input.diet,
        allergens: normalizedAllergens,
        defaultBudgetPaise,
      },
    });

    const address = await tx.userAddress.create({
      data: {
        userId: user.id,
        label: "Default",
        addressLine: input.addressLine ?? `${input.city} City Center`,
        city: input.city,
        lat,
        lng,
        isDefault: true,
      },
    });

    await tx.cart.create({
      data: { userId: user.id },
    });

    return { user, profile, address };
  });

  const { token, expiresAt } = await issueJwtForUser({
    userId: created.user.id,
    tokenKind: TokenKind.web,
    isEvalUser: false,
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
    user: {
      id: created.user.id,
      email: created.user.email,
      name: created.user.name,
      isEvalUser: created.user.isEvalUser,
    },
    profile: {
      diet: created.profile.diet,
      allergens: created.profile.allergens,
      defaultBudgetRupees:
        created.profile.defaultBudgetPaise != null
          ? created.profile.defaultBudgetPaise / 100
          : null,
    },
    addresses: [created.address],
  };
}

export async function loginUser(rawInput: unknown) {
  const input = loginSchema.parse(rawInput);
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
    },
  });

  if (!user || !user.passwordHash) {
    throw new AppError(ERROR_CODES.INVALID_CREDENTIALS, "Invalid email or password.", 401);
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new AppError(ERROR_CODES.INVALID_CREDENTIALS, "Invalid email or password.", 401);
  }

  const { token, expiresAt } = await issueJwtForUser({
    userId: user.id,
    tokenKind: TokenKind.web,
    isEvalUser: user.isEvalUser,
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      isEvalUser: user.isEvalUser,
    },
    profile: user.profile
      ? {
          diet: user.profile.diet,
          allergens: user.profile.allergens,
          defaultBudgetRupees:
            user.profile.defaultBudgetPaise != null ? user.profile.defaultBudgetPaise / 100 : null,
        }
      : null,
    addresses: user.addresses,
  };
}

export async function logoutSession(jti: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.authSession.updateMany({
    where: { jti, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getAuthenticatedMe(userId: string) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      isEvalUser: true,
      createdAt: true,
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
    },
  });

  if (!user) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User not found.", 404);
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      isEvalUser: user.isEvalUser,
      createdAt: user.createdAt.toISOString(),
    },
    profile: user.profile
      ? {
          diet: user.profile.diet,
          allergens: user.profile.allergens,
          defaultBudgetRupees:
            user.profile.defaultBudgetPaise != null ? user.profile.defaultBudgetPaise / 100 : null,
          preferredSpiceMax: user.profile.preferredSpiceMax,
        }
      : null,
    addresses: user.addresses,
  };
}
