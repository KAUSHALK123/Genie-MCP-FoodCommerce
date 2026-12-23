import {
  AppError,
  CITY_CENTROIDS,
  createAddressSchema,
  type DietType,
  ERROR_CODES,
  normalizeAllergens,
  updateAddressSchema,
  updateProfileSchema,
  type VegType,
} from "@twiggy/shared";
import { getPrisma } from "../../database/prisma.js";
import {
  invalidateActiveConfirmations,
  validateCartItemsSafety,
} from "../guardrails/guardrail.service.js";

export async function getUserProfile(userId: string) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      isEvalUser: true,
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
    },
  });

  if (!user || !user.profile) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    diet: user.profile.diet,
    allergens: user.profile.allergens,
    defaultBudgetRupees:
      user.profile.defaultBudgetPaise != null ? user.profile.defaultBudgetPaise / 100 : null,
    preferredSpiceMax: user.profile.preferredSpiceMax,
    addresses: user.addresses,
  };
}

export async function updateUserProfile(userId: string, rawInput: unknown) {
  const input = updateProfileSchema.parse(rawInput);
  const prisma = getPrisma();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.userProfile.findUnique({ where: { userId } });
    if (!existing) {
      throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
    }

    if (input.name !== undefined) {
      await tx.user.update({ where: { id: userId }, data: { name: input.name } });
    }

    const nextAllergens =
      input.allergens !== undefined ? normalizeAllergens(input.allergens) : existing.allergens;
    const nextBudgetPaise =
      input.defaultBudgetRupees === undefined
        ? existing.defaultBudgetPaise
        : input.defaultBudgetRupees === null
          ? null
          : input.defaultBudgetRupees * 100;

    const profile = await tx.userProfile.update({
      where: { userId },
      data: {
        ...(input.diet !== undefined ? { diet: input.diet } : {}),
        ...(input.allergens !== undefined ? { allergens: nextAllergens } : {}),
        ...(input.defaultBudgetRupees !== undefined ? { defaultBudgetPaise: nextBudgetPaise } : {}),
        ...(input.preferredSpiceMax !== undefined
          ? { preferredSpiceMax: input.preferredSpiceMax }
          : {}),
      },
    });

    // If safety constraints or budget changed, invalidate active confirmations & inspect cart
    const safetyChanged =
      input.diet !== undefined ||
      input.allergens !== undefined ||
      input.defaultBudgetRupees !== undefined;

    let cartValidation = null;
    if (safetyChanged) {
      await invalidateActiveConfirmations(tx, userId);

      // Update activeBudgetPaise on cart when default budget changes
      if (input.defaultBudgetRupees !== undefined) {
        await tx.cart.updateMany({
          where: { userId },
          data: { activeBudgetPaise: nextBudgetPaise },
        });
      }

      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          restaurant: true,
          items: { include: { dish: true } },
        },
      });

      if (cart && cart.items.length > 0 && cart.restaurant) {
        cartValidation = validateCartItemsSafety({
          userDiet: profile.diet as DietType,
          userAllergens: profile.allergens,
          restaurantIsOpen: cart.restaurant.isOpen,
          restaurantName: cart.restaurant.name,
          items: cart.items.map((it) => ({
            id: it.id,
            dishId: it.dishId,
            quantity: it.quantity,
            dish: {
              ...it.dish,
              vegType: it.dish.vegType as VegType,
            },
          })),
          defaultBudgetPaise: profile.defaultBudgetPaise,
          activeBudgetPaise: cart.activeBudgetPaise,
        });
      }
    }

    return { profile, cartValidation };
  });

  const fullProfile = await getUserProfile(userId);
  return {
    ...fullProfile,
    cartValidation: updated.cartValidation,
  };
}

export async function listUserAddresses(userId: string) {
  const prisma = getPrisma();
  return prisma.userAddress.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
}

export async function createUserAddress(userId: string, rawInput: unknown) {
  const input = createAddressSchema.parse(rawInput);
  const prisma = getPrisma();
  const centroid = CITY_CENTROIDS[input.city];

  return prisma.$transaction(async (tx) => {
    const count = await tx.userAddress.count({ where: { userId } });
    const makeDefault = input.isDefault === true || count === 0;

    if (makeDefault) {
      await tx.userAddress.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
      await invalidateActiveConfirmations(tx, userId);
    }

    return tx.userAddress.create({
      data: {
        userId,
        label: input.label,
        addressLine: input.addressLine,
        city: input.city,
        lat: input.lat ?? centroid.lat,
        lng: input.lng ?? centroid.lng,
        isDefault: makeDefault,
      },
    });
  });
}

export async function updateUserAddress(userId: string, addressId: string, rawInput: unknown) {
  const input = updateAddressSchema.parse(rawInput);
  const prisma = getPrisma();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.userAddress.findUnique({ where: { id: addressId } });
    if (!existing || existing.userId !== userId) {
      throw new AppError(ERROR_CODES.ADDRESS_NOT_FOUND, "Address not found.", 404);
    }

    if (input.isDefault === true) {
      await tx.userAddress.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const nextCity = input.city ?? (existing.city as keyof typeof CITY_CENTROIDS);
    const centroid = CITY_CENTROIDS[nextCity];

    const updated = await tx.userAddress.update({
      where: { id: addressId },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.addressLine !== undefined ? { addressLine: input.addressLine } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.lat !== undefined
          ? { lat: input.lat }
          : input.city !== undefined && centroid
            ? { lat: centroid.lat }
            : {}),
        ...(input.lng !== undefined
          ? { lng: input.lng }
          : input.city !== undefined && centroid
            ? { lng: centroid.lng }
            : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      },
    });

    await invalidateActiveConfirmations(tx, userId);
    return updated;
  });
}

export async function deleteUserAddress(userId: string, addressId: string) {
  const prisma = getPrisma();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.userAddress.findUnique({ where: { id: addressId } });
    if (!existing || existing.userId !== userId) {
      throw new AppError(ERROR_CODES.ADDRESS_NOT_FOUND, "Address not found.", 404);
    }

    const count = await tx.userAddress.count({ where: { userId } });
    if (count <= 1) {
      throw new AppError(
        ERROR_CODES.INVALID_INPUT,
        "Cannot delete your only saved delivery address.",
        400,
      );
    }

    await tx.userAddress.delete({ where: { id: addressId } });
    if (existing.isDefault) {
      const fallback = await tx.userAddress.findFirst({
        where: { userId },
        orderBy: { createdAt: "asc" },
      });
      if (fallback) {
        await tx.userAddress.update({
          where: { id: fallback.id },
          data: { isDefault: true },
        });
      }
    }

    await invalidateActiveConfirmations(tx, userId);
    return { ok: true };
  });
}
