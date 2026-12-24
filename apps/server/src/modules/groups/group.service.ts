import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  allergensArraySchema,
  AppError,
  calculateOrderEta,
  CITY_CENTROIDS,
  citySchema,
  DELIVERY_FEE_PAISE,
  dietSchema,
  type DietType,
  ERROR_CODES,
  evaluateDishSafety,
  HIGH_VALUE_THRESHOLD_PAISE,
  MAX_CART_ITEM_QUANTITY,
  normalizeAllergens,
  requiresHighValueConfirmation,
  type VegType,
} from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import { getPrisma } from "../../database/prisma.js";
import { issueJwtForUser } from "../../middleware/auth.js";
import { logger } from "../../utils/logger.js";
import { computeLifecycleTargets } from "../orders/simulator.js";
import { emitGroupUpdate } from "./groupEvents.js";

export const createGroupSessionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  city: citySchema,
  addressId: z.string().uuid().optional(),
  totalBudgetRupees: z.coerce.number().positive().max(200_000),
  memberLimitRupees: z.coerce.number().positive().max(100_000).nullable().optional(),
  restaurantId: z
    .string()
    .trim()
    .regex(/^R\d{3}$/, "restaurantId must match R001..R120")
    .optional(),
});

export const joinGroupAuthSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  diet: dietSchema.optional(),
  allergens: allergensArraySchema.optional(),
});

export const joinGroupGuestSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  diet: dietSchema.default("veg"),
  allergens: allergensArraySchema,
});

export const updateGroupMemberSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  isReady: z.boolean().optional(),
});

export const updateGroupBudgetSchema = z.object({
  totalBudgetRupees: z.coerce.number().positive().max(200_000),
  memberLimitRupees: z.coerce.number().positive().max(100_000).nullable().optional(),
});

export const addGroupItemSchema = z.object({
  dish_id: z
    .string()
    .trim()
    .regex(/^D\d{4}$/, "dish_id must match D0001..D3000"),
  quantity: z.coerce.number().int().min(1).max(MAX_CART_ITEM_QUANTITY).default(1),
  is_shared: z.boolean().default(false),
});

export const updateGroupItemSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  is_shared: z.boolean().optional(),
});

export const placeGroupOrderSchema = z.object({
  confirmation_id: z.string().trim().min(10).max(128),
  high_value_confirmed: z.boolean().default(false),
});

function generateOrderId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `ORD-${datePart}-${randPart}`;
}

function generateInviteToken(): string {
  return `grp_${crypto.randomBytes(24).toString("base64url")}`;
}

function computeGroupSnapshotHash(params: {
  groupId: string;
  restaurantId: string;
  totalPaise: number;
  totalBudgetPaise: number;
  items: Array<{
    memberId: string;
    dishId: string;
    quantity: number;
    isShared: boolean;
    unitPricePaise: number;
  }>;
  members: Array<{ id: string; diet: string; allergens: string[] }>;
}): string {
  const canonical = JSON.stringify({
    groupId: params.groupId,
    restaurantId: params.restaurantId,
    totalPaise: params.totalPaise,
    totalBudgetPaise: params.totalBudgetPaise,
    members: [...params.members]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((m) => ({ id: m.id, diet: m.diet, allergens: [...m.allergens].sort() })),
    items: [...params.items]
      .sort((a, b) => `${a.memberId}:${a.dishId}`.localeCompare(`${b.memberId}:${b.dishId}`))
      .map((i) => ({
        memberId: i.memberId,
        dishId: i.dishId,
        quantity: i.quantity,
        isShared: i.isShared,
        unitPricePaise: i.unitPricePaise,
      })),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

async function invalidateGroupConfirmations(
  tx: Prisma.TransactionClient,
  groupId: string,
): Promise<void> {
  await tx.groupConfirmation.updateMany({
    where: { groupId, status: "ACTIVE" },
    data: { status: "INVALIDATED" },
  });
}

function validateItemAgainstGroupSafety(params: {
  dish: {
    id: string;
    name: string;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    restaurantId: string;
  };
  restaurant: { isOpen: boolean; name: string; city: string };
  targetMember: { id: string; displayName: string; diet: string; allergens: string[] };
  allMembers: Array<{ id: string; displayName: string; diet: string; allergens: string[] }>;
  isShared: boolean;
}) {
  const checksToRun = params.isShared ? params.allMembers : [params.targetMember];
  const issues: Array<{ memberName: string; code: string; message: string }> = [];

  for (const m of checksToRun) {
    const res = evaluateDishSafety({
      userDiet: m.diet as DietType,
      userAllergens: m.allergens,
      restaurantIsOpen: params.restaurant.isOpen,
      restaurantName: params.restaurant.name,
      dishVegType: params.dish.vegType as VegType,
      dishJainFriendly: params.dish.jainFriendly,
      dishAllergens: params.dish.allergens,
      dishName: params.dish.name,
    });
    if (!res.isSafe) {
      for (const reason of res.reasons) {
        const msg = reason.message ?? "Dish violates member safety restrictions.";
        issues.push({
          memberName: m.displayName,
          code: reason.code ?? ERROR_CODES.INVALID_INPUT,
          message: params.isShared
            ? `Shared dish conflict for ${m.displayName} (${m.diet}${m.allergens.length ? `, avoids ${m.allergens.join(",")}` : ""}): ${msg}`
            : msg,
        });
      }
    }
  }

  return issues;
}

export async function listMyGroupSessions(userId: string) {
  const prisma = getPrisma();
  const memberships = await prisma.groupMember.findMany({
    where: { userId },
    orderBy: { group: { updatedAt: "desc" } },
    include: {
      group: {
        include: {
          restaurant: { select: { id: true, name: true, city: true, cuisine: true, isOpen: true } },
          _count: { select: { members: true, items: true } },
          items: { include: { dish: { select: { pricePaise: true } } } },
        },
      },
    },
  });

  return memberships.map((m) => {
    const subtotalPaise = m.group.items.reduce(
      (sum, it) => sum + it.dish.pricePaise * it.quantity,
      0,
    );
    return {
      id: m.group.id,
      name: m.group.name,
      city: m.group.city,
      role: m.role,
      status: m.group.status,
      restaurant: m.group.restaurant,
      memberCount: m.group._count.members,
      itemCount: m.group.items.reduce((s, it) => s + it.quantity, 0),
      subtotalRupees: subtotalPaise / 100,
      totalBudgetRupees: m.group.totalBudgetPaise / 100,
      placedOrderId: m.group.placedOrderId,
      updatedAt: m.group.updatedAt.toISOString(),
    };
  });
}

export async function createGroupSession(hostUserId: string, rawInput: unknown) {
  const input = createGroupSessionSchema.parse(rawInput);
  const prisma = getPrisma();

  const hostUser = await prisma.user.findUnique({
    where: { id: hostUserId },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
    },
  });
  if (!hostUser || !hostUser.profile) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "Host user profile not found.", 404);
  }

  let deliveryLabel = `${input.city} Hub`;
  let deliveryAddressLine = `${input.city} Group Delivery Zone`;
  let deliveryLat = CITY_CENTROIDS[input.city].lat;
  let deliveryLng = CITY_CENTROIDS[input.city].lng;

  if (input.addressId) {
    const addr = hostUser.addresses.find((a) => a.id === input.addressId);
    if (!addr) {
      throw new AppError(ERROR_CODES.ADDRESS_NOT_FOUND, "Selected address not found.", 404);
    }
    if (addr.city !== input.city) {
      throw new AppError(
        ERROR_CODES.INVALID_INPUT,
        `Selected address city (${addr.city}) does not match group city (${input.city}).`,
        400,
      );
    }
    deliveryLabel = addr.label;
    deliveryAddressLine = addr.addressLine;
    deliveryLat = addr.lat;
    deliveryLng = addr.lng;
  } else {
    const matchingAddr = hostUser.addresses.find((a) => a.city === input.city);
    if (matchingAddr) {
      deliveryLabel = matchingAddr.label;
      deliveryAddressLine = matchingAddr.addressLine;
      deliveryLat = matchingAddr.lat;
      deliveryLng = matchingAddr.lng;
    }
  }

  if (input.restaurantId) {
    const rest = await prisma.restaurant.findUnique({ where: { id: input.restaurantId } });
    if (!rest) {
      throw new AppError(
        ERROR_CODES.RESTAURANT_NOT_FOUND,
        `Restaurant '${input.restaurantId}' not found.`,
        404,
      );
    }
    if (rest.city !== input.city) {
      throw new AppError(
        ERROR_CODES.INVALID_INPUT,
        `${rest.name} operates in ${rest.city}, not ${input.city}.`,
        400,
      );
    }
    if (!rest.isOpen) {
      throw new AppError(
        ERROR_CODES.RESTAURANT_CLOSED,
        `${rest.name} is currently closed and cannot host a group order.`,
        409,
      );
    }
  }

  const totalBudgetPaise = Math.round(input.totalBudgetRupees * 100);
  const memberLimitPaise =
    input.memberLimitRupees != null ? Math.round(input.memberLimitRupees * 100) : null;
  const inviteToken = generateInviteToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const created = await prisma.$transaction(async (tx) => {
    const group = await tx.groupOrderSession.create({
      data: {
        name: input.name,
        hostUserId,
        city: input.city,
        deliveryLabel,
        deliveryAddressLine,
        deliveryLat,
        deliveryLng,
        restaurantId: input.restaurantId ?? null,
        totalBudgetPaise,
        memberLimitPaise,
      },
    });

    await tx.groupMember.create({
      data: {
        groupId: group.id,
        userId: hostUserId,
        role: "HOST",
        displayName: hostUser.name,
        diet: hostUser.profile!.diet,
        allergens: hostUser.profile!.allergens,
        spendingLimitPaise: memberLimitPaise,
      },
    });

    const invitation = await tx.groupInvitation.create({
      data: {
        groupId: group.id,
        token: inviteToken,
        createdByUserId: hostUserId,
        expiresAt,
      },
    });

    return { group, invitation };
  });

  const details = await getGroupDetails(hostUserId, created.group.id);
  return {
    group: details,
    inviteToken: created.invitation.token,
  };
}

async function resolveValidInvitation(token: string) {
  const prisma = getPrisma();
  const inv = await prisma.groupInvitation.findUnique({
    where: { token },
    include: {
      group: {
        include: {
          restaurant: { select: { id: true, name: true, city: true, cuisine: true, isOpen: true } },
          _count: { select: { members: true } },
        },
      },
    },
  });

  if (!inv) {
    throw new AppError(ERROR_CODES.INVITATION_INVALID, "Group invitation link is invalid.", 404);
  }
  if (inv.revokedAt !== null) {
    throw new AppError(
      ERROR_CODES.INVITATION_INVALID,
      "This group invitation link was revoked by the host.",
      410,
    );
  }
  if (inv.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.INVITATION_EXPIRED,
      "This group invitation link has expired.",
      410,
    );
  }
  return inv;
}

export async function getInvitePreview(token: string) {
  const inv = await resolveValidInvitation(token);
  return {
    groupId: inv.group.id,
    name: inv.group.name,
    city: inv.group.city,
    status: inv.group.status,
    restaurant: inv.group.restaurant,
    totalBudgetRupees: inv.group.totalBudgetPaise / 100,
    memberLimitRupees: inv.group.memberLimitPaise != null ? inv.group.memberLimitPaise / 100 : null,
    memberCount: inv.group._count.members,
    expiresAt: inv.expiresAt.toISOString(),
  };
}

export async function joinGroupAuthenticated(
  userId: string,
  token: string,
  rawInput: unknown = {},
) {
  const input = joinGroupAuthSchema.parse(rawInput ?? {});
  const inv = await resolveValidInvitation(token);
  if (inv.group.status !== "ACTIVE") {
    throw new AppError(
      ERROR_CODES.INVALID_INPUT,
      `Group order is already ${inv.group.status} and no longer accepting members.`,
      409,
    );
  }

  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });
  if (!user || !user.profile) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
  }

  const existingMember = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: inv.groupId, userId } },
  });

  if (!existingMember) {
    await prisma.groupMember.create({
      data: {
        groupId: inv.groupId,
        userId,
        role: inv.group.hostUserId === userId ? "HOST" : "PARTICIPANT",
        displayName: input.displayName ?? user.name,
        diet: input.diet ?? user.profile.diet,
        allergens:
          input.allergens !== undefined
            ? normalizeAllergens(input.allergens)
            : user.profile.allergens,
        spendingLimitPaise: inv.group.memberLimitPaise,
      },
    });
  }

  emitGroupUpdate({
    type: "group_sync",
    groupId: inv.groupId,
    updatedAt: new Date().toISOString(),
  });

  return getGroupDetails(userId, inv.groupId);
}

export async function joinGroupAsIsolatedGuest(token: string, rawInput: unknown) {
  const input = joinGroupGuestSchema.parse(rawInput);
  const inv = await resolveValidInvitation(token);
  if (inv.group.status !== "ACTIVE") {
    throw new AppError(
      ERROR_CODES.INVALID_INPUT,
      `Group order is already ${inv.group.status} and no longer accepting participants.`,
      409,
    );
  }

  const prisma = getPrisma();
  const city = inv.group.city as keyof typeof CITY_CENTROIDS;
  const centroid = CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru;
  const uniqueSuffix = crypto.randomBytes(8).toString("hex");
  const normalizedAllergens = normalizeAllergens(input.allergens);
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const createdUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: `group-guest-${uniqueSuffix}@eval.twiggy.local`,
        name: input.displayName,
        isEvalUser: true,
        expiresAt,
      },
    });

    await tx.userProfile.create({
      data: {
        userId: user.id,
        diet: input.diet,
        allergens: normalizedAllergens,
        defaultBudgetPaise: inv.group.memberLimitPaise ?? inv.group.totalBudgetPaise,
      },
    });

    await tx.userAddress.create({
      data: {
        userId: user.id,
        label: "Group Delivery",
        addressLine: `${inv.group.city} Group Guest`,
        city: inv.group.city,
        lat: centroid.lat,
        lng: centroid.lng,
        isDefault: true,
      },
    });

    await tx.groupMember.create({
      data: {
        groupId: inv.groupId,
        userId: user.id,
        role: "PARTICIPANT",
        displayName: input.displayName,
        diet: input.diet,
        allergens: normalizedAllergens,
        spendingLimitPaise: inv.group.memberLimitPaise,
      },
    });

    return user;
  });

  const { token: sessionToken } = await issueJwtForUser({
    userId: createdUser.id,
    tokenKind: "eval",
    isEvalUser: true,
    ttlSeconds: 48 * 3600,
  });

  emitGroupUpdate({
    type: "group_sync",
    groupId: inv.groupId,
    updatedAt: new Date().toISOString(),
  });

  const group = await getGroupDetails(createdUser.id, inv.groupId);
  return {
    token: sessionToken,
    group,
  };
}

export async function getGroupDetails(userId: string, groupId: string) {
  const prisma = getPrisma();
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });
  if (!membership) {
    throw new AppError(
      ERROR_CODES.GROUP_NOT_FOUND,
      "Group order session not found or you are not a member.",
      404,
    );
  }

  const group = await prisma.groupOrderSession.findUnique({
    where: { id: groupId },
    include: {
      restaurant: true,
      members: { orderBy: [{ role: "asc" }, { joinedAt: "asc" }] },
      items: {
        include: { dish: true, member: true },
        orderBy: { createdAt: "asc" },
      },
      invitations: {
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      },
      confirmations: {
        where: { status: "ACTIVE", usedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!group) {
    throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group order session not found.", 404);
  }

  const isHost = membership.role === "HOST";
  const memberSubtotalMap = new Map<string, number>();
  let subtotalPaise = 0;

  const formattedItems = group.items.map((it) => {
    const linePaise = it.dish.pricePaise * it.quantity;
    subtotalPaise += linePaise;
    memberSubtotalMap.set(it.memberId, (memberSubtotalMap.get(it.memberId) ?? 0) + linePaise);

    const issues = group.restaurant
      ? validateItemAgainstGroupSafety({
          dish: it.dish,
          restaurant: group.restaurant,
          targetMember: it.member,
          allMembers: group.members,
          isShared: it.isShared,
        })
      : [];

    return {
      id: it.id,
      memberId: it.memberId,
      memberName: it.member.displayName,
      isMine: it.memberId === membership.id,
      isShared: it.isShared,
      dishId: it.dishId,
      dishName: it.dish.name,
      vegType: it.dish.vegType,
      jainFriendly: it.dish.jainFriendly,
      spiceLevel: it.dish.spiceLevel,
      allergens: it.dish.allergens,
      unitPriceRupees: it.dish.pricePaise / 100,
      quantity: it.quantity,
      lineTotalRupees: linePaise / 100,
      safe: issues.length === 0,
      safetyIssues: issues.map((x) => x.message),
    };
  });

  const eta =
    group.restaurant && group.items.length > 0
      ? calculateOrderEta({
          restaurantLat: group.restaurant.lat,
          restaurantLng: group.restaurant.lng,
          userLat: group.deliveryLat,
          userLng: group.deliveryLng,
          prepMinutesList: group.items.map((i) => i.dish.prepMinutes),
        })
      : null;

  const deliveryFeePaise = group.items.length > 0 ? DELIVERY_FEE_PAISE : 0;
  const finalPayablePaise = subtotalPaise + deliveryFeePaise;
  const remainingBudgetPaise = group.totalBudgetPaise - finalPayablePaise;

  const activeConfirmation = isHost ? (group.confirmations[0] ?? null) : null;

  return {
    id: group.id,
    name: group.name,
    city: group.city,
    deliveryLabel: group.deliveryLabel,
    deliveryAddressLine: isHost ? group.deliveryAddressLine : "Shared group drop location",
    status: group.status,
    version: group.version,
    placedOrderId: group.placedOrderId,
    isHost,
    myMemberId: membership.id,
    restaurant: group.restaurant
      ? {
          id: group.restaurant.id,
          name: group.restaurant.name,
          city: group.restaurant.city,
          cuisine: group.restaurant.cuisine,
          isOpen: group.restaurant.isOpen,
          rating: group.restaurant.rating,
        }
      : null,
    totalBudgetRupees: group.totalBudgetPaise / 100,
    memberLimitRupees: group.memberLimitPaise != null ? group.memberLimitPaise / 100 : null,
    subtotalRupees: subtotalPaise / 100,
    deliveryFeeRupees: deliveryFeePaise / 100,
    finalPayableRupees: finalPayablePaise / 100,
    remainingBudgetRupees: remainingBudgetPaise / 100,
    withinBudget: remainingBudgetPaise >= 0,
    estimatedEtaMinutes: eta?.estimatedEtaMinutes ?? null,
    members: group.members.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      role: m.role,
      diet: m.diet,
      allergens: m.allergens,
      spendingLimitRupees: m.spendingLimitPaise != null ? m.spendingLimitPaise / 100 : null,
      isReady: m.isReady,
      subtotalRupees: (memberSubtotalMap.get(m.id) ?? 0) / 100,
      isMe: m.id === membership.id,
    })),
    items: formattedItems,
    invitations: isHost
      ? group.invitations.map((inv) => ({
          id: inv.id,
          token: inv.token,
          expiresAt: inv.expiresAt.toISOString(),
        }))
      : [],
    activeConfirmation: activeConfirmation
      ? {
          confirmation_id: activeConfirmation.confirmationToken,
          expires_at: activeConfirmation.expiresAt.toISOString(),
          requires_high_value_confirmation: activeConfirmation.requiresHighValueConfirm,
          human_approved: activeConfirmation.humanApprovedAt !== null,
          high_value_approved: activeConfirmation.highValueApprovedAt !== null,
          total_rupees: activeConfirmation.totalPaise / 100,
        }
      : null,
  };
}

export async function updateMyGroupMember(userId: string, groupId: string, rawInput: unknown) {
  const input = updateGroupMemberSchema.parse(rawInput);
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const member = await tx.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      include: { group: true },
    });
    if (!member) {
      throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group membership not found.", 404);
    }
    if (member.group.status !== "ACTIVE") {
      throw new AppError(ERROR_CODES.INVALID_INPUT, "Group session is no longer active.", 409);
    }

    const nextAllergens =
      input.allergens !== undefined ? normalizeAllergens(input.allergens) : undefined;

    await tx.groupMember.update({
      where: { id: member.id },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.diet !== undefined ? { diet: input.diet } : {}),
        ...(nextAllergens !== undefined ? { allergens: nextAllergens } : {}),
        ...(input.isReady !== undefined ? { isReady: input.isReady } : {}),
      },
    });

    if (input.diet !== undefined || nextAllergens !== undefined) {
      await tx.groupOrderSession.update({
        where: { id: groupId },
        data: { version: { increment: 1 } },
      });
      await invalidateGroupConfirmations(tx, groupId);
    }
  });

  emitGroupUpdate({
    type: "group_sync",
    groupId,
    updatedAt: new Date().toISOString(),
  });

  return getGroupDetails(userId, groupId);
}

export async function updateGroupBudgetHost(userId: string, groupId: string, rawInput: unknown) {
  const input = updateGroupBudgetSchema.parse(rawInput);
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const group = await tx.groupOrderSession.findUnique({
      where: { id: groupId },
      include: { items: { include: { dish: true } } },
    });
    if (!group) {
      throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group session not found.", 404);
    }
    if (group.hostUserId !== userId) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        "Only the group host may change the group budget.",
        403,
      );
    }
    if (group.status !== "ACTIVE") {
      throw new AppError(ERROR_CODES.INVALID_INPUT, "Group session is no longer active.", 409);
    }

    const newBudgetPaise = Math.round(input.totalBudgetRupees * 100);
    const currentSubtotal = group.items.reduce((s, it) => s + it.dish.pricePaise * it.quantity, 0);
    if (newBudgetPaise < currentSubtotal) {
      throw new AppError(
        ERROR_CODES.BUDGET_EXCEEDED,
        `Cannot lower group budget to ₹${input.totalBudgetRupees} because current items total ₹${currentSubtotal / 100}.`,
        422,
      );
    }

    await tx.groupOrderSession.update({
      where: { id: groupId },
      data: {
        totalBudgetPaise: newBudgetPaise,
        ...(input.memberLimitRupees !== undefined
          ? {
              memberLimitPaise:
                input.memberLimitRupees !== null ? Math.round(input.memberLimitRupees * 100) : null,
            }
          : {}),
        version: { increment: 1 },
      },
    });
    await invalidateGroupConfirmations(tx, groupId);
  });

  emitGroupUpdate({ type: "group_sync", groupId, updatedAt: new Date().toISOString() });
  return getGroupDetails(userId, groupId);
}

export async function rotateGroupInviteHost(userId: string, groupId: string) {
  const prisma = getPrisma();
  const group = await prisma.groupOrderSession.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group session not found.", 404);
  }
  if (group.hostUserId !== userId) {
    throw new AppError(ERROR_CODES.FORBIDDEN, "Only the group host can manage invitations.", 403);
  }

  const nextToken = generateInviteToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.groupInvitation.updateMany({
      where: { groupId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.groupInvitation.create({
      data: {
        groupId,
        token: nextToken,
        createdByUserId: userId,
        expiresAt,
      },
    });
  });

  return {
    token: nextToken,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function revokeGroupInviteHost(userId: string, groupId: string, inviteId: string) {
  const prisma = getPrisma();
  const group = await prisma.groupOrderSession.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group session not found.", 404);
  }
  if (group.hostUserId !== userId) {
    throw new AppError(ERROR_CODES.FORBIDDEN, "Only the group host can revoke invitations.", 403);
  }

  const updated = await prisma.groupInvitation.updateMany({
    where: { id: inviteId, groupId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (updated.count === 0) {
    throw new AppError(ERROR_CODES.INVITATION_INVALID, "Active invitation not found.", 404);
  }
  return { revoked: true };
}

export async function addGroupItem(userId: string, groupId: string, rawInput: unknown) {
  const input = addGroupItemSchema.parse(rawInput);
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const group = await tx.groupOrderSession.findUnique({
      where: { id: groupId },
      include: {
        members: true,
        items: { include: { dish: true } },
      },
    });
    if (!group) {
      throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group order session not found.", 404);
    }
    const member = group.members.find((m) => m.userId === userId);
    if (!member) {
      throw new AppError(ERROR_CODES.FORBIDDEN, "You are not a member of this group order.", 403);
    }
    if (group.status !== "ACTIVE") {
      throw new AppError(
        ERROR_CODES.INVALID_INPUT,
        `Group order is ${group.status} and cannot be modified.`,
        409,
      );
    }

    const dish = await tx.dish.findUnique({
      where: { id: input.dish_id },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new AppError(ERROR_CODES.DISH_NOT_FOUND, `Dish '${input.dish_id}' not found.`, 404);
    }
    if (!dish.restaurant.isOpen) {
      throw new AppError(
        ERROR_CODES.RESTAURANT_CLOSED,
        `${dish.restaurant.name} is currently closed.`,
        409,
      );
    }
    if (dish.restaurant.city !== group.city) {
      throw new AppError(
        ERROR_CODES.INVALID_INPUT,
        `${dish.restaurant.name} is in ${dish.restaurant.city}, outside group city ${group.city}.`,
        400,
      );
    }
    if (group.restaurantId && group.restaurantId !== dish.restaurantId) {
      throw new AppError(
        ERROR_CODES.DIFFERENT_RESTAURANT_IN_CART,
        `This group order is locked to restaurant '${group.restaurantId}'. All group items must come from the same restaurant.`,
        409,
      );
    }

    const existing = group.items.find((it) => it.memberId === member.id && it.dishId === dish.id);
    const nextQty = (existing?.quantity ?? 0) + input.quantity;
    if (nextQty > MAX_CART_ITEM_QUANTITY) {
      throw new AppError(
        ERROR_CODES.INVALID_QUANTITY,
        `Quantity per dish cannot exceed ${MAX_CART_ITEM_QUANTITY}.`,
        400,
      );
    }

    const nextShared = Boolean(existing?.isShared || input.is_shared);
    const safetyIssues = validateItemAgainstGroupSafety({
      dish,
      restaurant: dish.restaurant,
      targetMember: member,
      allMembers: group.members,
      isShared: nextShared,
    });
    if (safetyIssues.length > 0) {
      const first = safetyIssues[0]!;
      throw new AppError(
        first.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
        first.message,
        422,
        { issues: safetyIssues },
      );
    }

    const memberExistingPaise = group.items
      .filter((it) => it.memberId === member.id && it.id !== existing?.id)
      .reduce((s, it) => s + it.dish.pricePaise * it.quantity, 0);
    const memberNextTotal = memberExistingPaise + dish.pricePaise * nextQty;
    const memberCap = member.spendingLimitPaise ?? group.memberLimitPaise;
    if (memberCap !== null && memberNextTotal > memberCap) {
      throw new AppError(
        ERROR_CODES.GROUP_MEMBER_LIMIT_EXCEEDED,
        `Adding ${dish.name} brings ${member.displayName}'s share to ₹${memberNextTotal / 100}, exceeding per-member limit of ₹${memberCap / 100}.`,
        422,
      );
    }

    const groupExistingPaise = group.items
      .filter((it) => it.id !== existing?.id)
      .reduce((s, it) => s + it.dish.pricePaise * it.quantity, 0);
    const groupNextTotal = groupExistingPaise + dish.pricePaise * nextQty;
    if (groupNextTotal > group.totalBudgetPaise) {
      throw new AppError(
        ERROR_CODES.BUDGET_EXCEEDED,
        `Adding ${dish.name} raises group total to ₹${groupNextTotal / 100}, exceeding group budget ₹${group.totalBudgetPaise / 100}.`,
        422,
      );
    }

    if (existing) {
      await tx.groupCartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQty, isShared: nextShared },
      });
    } else {
      await tx.groupCartItem.create({
        data: {
          groupId,
          memberId: member.id,
          dishId: dish.id,
          quantity: nextQty,
          isShared: nextShared,
        },
      });
    }

    await tx.groupOrderSession.update({
      where: { id: groupId },
      data: {
        restaurantId: group.restaurantId ?? dish.restaurantId,
        version: { increment: 1 },
      },
    });
    await invalidateGroupConfirmations(tx, groupId);
  });

  emitGroupUpdate({ type: "group_sync", groupId, updatedAt: new Date().toISOString() });
  return getGroupDetails(userId, groupId);
}

export async function updateGroupItem(
  userId: string,
  groupId: string,
  itemId: string,
  rawInput: unknown,
) {
  const input = updateGroupItemSchema.parse(rawInput);
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const group = await tx.groupOrderSession.findUnique({
      where: { id: groupId },
      include: {
        members: true,
        items: { include: { dish: { include: { restaurant: true } }, member: true } },
      },
    });
    if (!group) {
      throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group session not found.", 404);
    }
    if (group.status !== "ACTIVE") {
      throw new AppError(ERROR_CODES.INVALID_INPUT, "Group session is no longer active.", 409);
    }

    const targetItem = group.items.find((it) => it.id === itemId);
    if (!targetItem) {
      throw new AppError(ERROR_CODES.CART_ITEM_NOT_FOUND, "Group cart item not found.", 404);
    }
    if (targetItem.member.userId !== userId) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        "Participants can only modify their own dishes in a group cart.",
        403,
      );
    }

    const nextShared = input.is_shared ?? targetItem.isShared;
    const safetyIssues = validateItemAgainstGroupSafety({
      dish: targetItem.dish,
      restaurant: targetItem.dish.restaurant,
      targetMember: targetItem.member,
      allMembers: group.members,
      isShared: nextShared,
    });
    if (safetyIssues.length > 0) {
      const first = safetyIssues[0]!;
      throw new AppError(
        first.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
        first.message,
        422,
      );
    }

    const memberNextTotal =
      group.items
        .filter((it) => it.memberId === targetItem.memberId && it.id !== targetItem.id)
        .reduce((s, it) => s + it.dish.pricePaise * it.quantity, 0) +
      targetItem.dish.pricePaise * input.quantity;
    const memberCap = targetItem.member.spendingLimitPaise ?? group.memberLimitPaise;
    if (memberCap !== null && memberNextTotal > memberCap) {
      throw new AppError(
        ERROR_CODES.GROUP_MEMBER_LIMIT_EXCEEDED,
        `Updated quantity exceeds member spending limit (₹${memberCap / 100}).`,
        422,
      );
    }

    const groupNextTotal =
      group.items
        .filter((it) => it.id !== targetItem.id)
        .reduce((s, it) => s + it.dish.pricePaise * it.quantity, 0) +
      targetItem.dish.pricePaise * input.quantity;
    if (groupNextTotal > group.totalBudgetPaise) {
      throw new AppError(
        ERROR_CODES.BUDGET_EXCEEDED,
        `Updated quantity exceeds group budget (₹${group.totalBudgetPaise / 100}).`,
        422,
      );
    }

    await tx.groupCartItem.update({
      where: { id: targetItem.id },
      data: { quantity: input.quantity, isShared: nextShared },
    });
    await tx.groupOrderSession.update({
      where: { id: groupId },
      data: { version: { increment: 1 } },
    });
    await invalidateGroupConfirmations(tx, groupId);
  });

  emitGroupUpdate({ type: "group_sync", groupId, updatedAt: new Date().toISOString() });
  return getGroupDetails(userId, groupId);
}

export async function removeGroupItem(userId: string, groupId: string, itemId: string) {
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const item = await tx.groupCartItem.findUnique({
      where: { id: itemId },
      include: { member: true, group: true },
    });
    if (!item || item.groupId !== groupId) {
      throw new AppError(ERROR_CODES.CART_ITEM_NOT_FOUND, "Group cart item not found.", 404);
    }
    if (item.group.status !== "ACTIVE") {
      throw new AppError(ERROR_CODES.INVALID_INPUT, "Group session is no longer active.", 409);
    }
    if (item.member.userId !== userId) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        "Participants can only remove their own dishes in a group cart.",
        403,
      );
    }

    await tx.groupCartItem.delete({ where: { id: item.id } });
    const remaining = await tx.groupCartItem.count({ where: { groupId } });
    await tx.groupOrderSession.update({
      where: { id: groupId },
      data: {
        ...(remaining === 0 ? { restaurantId: null } : {}),
        version: { increment: 1 },
      },
    });
    await invalidateGroupConfirmations(tx, groupId);
  });

  emitGroupUpdate({ type: "group_sync", groupId, updatedAt: new Date().toISOString() });
  return getGroupDetails(userId, groupId);
}

export async function previewGroupOrderHost(userId: string, groupId: string) {
  const prisma = getPrisma();
  const env = getEnv();

  const group = await prisma.groupOrderSession.findUnique({
    where: { id: groupId },
    include: {
      restaurant: true,
      members: true,
      items: { include: { dish: true, member: true } },
    },
  });
  if (!group) {
    throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group order session not found.", 404);
  }
  if (group.hostUserId !== userId) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "Only the group host may preview and initiate final group checkout.",
      403,
    );
  }
  if (group.status !== "ACTIVE") {
    throw new AppError(ERROR_CODES.INVALID_INPUT, "Group order is already checked out.", 409);
  }
  if (!group.restaurant || group.items.length === 0) {
    throw new AppError(ERROR_CODES.EMPTY_CART, "Cannot preview an empty group cart.", 400);
  }
  if (!group.restaurant.isOpen) {
    throw new AppError(
      ERROR_CODES.RESTAURANT_CLOSED,
      `${group.restaurant.name} is currently closed.`,
      409,
    );
  }

  let subtotalPaise = 0;
  const memberTotals = new Map<string, number>();

  for (const it of group.items) {
    const issues = validateItemAgainstGroupSafety({
      dish: it.dish,
      restaurant: group.restaurant,
      targetMember: it.member,
      allMembers: group.members,
      isShared: it.isShared,
    });
    if (issues.length > 0) {
      const first = issues[0]!;
      throw new AppError(
        first.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
        first.message,
        422,
        { issues },
      );
    }
    const linePaise = it.dish.pricePaise * it.quantity;
    subtotalPaise += linePaise;
    memberTotals.set(it.memberId, (memberTotals.get(it.memberId) ?? 0) + linePaise);
  }

  for (const m of group.members) {
    const cap = m.spendingLimitPaise ?? group.memberLimitPaise;
    const spent = memberTotals.get(m.id) ?? 0;
    if (cap !== null && spent > cap) {
      throw new AppError(
        ERROR_CODES.GROUP_MEMBER_LIMIT_EXCEEDED,
        `${m.displayName}'s share (₹${spent / 100}) exceeds member cap (₹${cap / 100}).`,
        422,
      );
    }
  }

  if (subtotalPaise > group.totalBudgetPaise) {
    throw new AppError(
      ERROR_CODES.BUDGET_EXCEEDED,
      `Group subtotal ₹${subtotalPaise / 100} exceeds group budget ₹${group.totalBudgetPaise / 100}.`,
      422,
    );
  }

  const eta = calculateOrderEta({
    restaurantLat: group.restaurant.lat,
    restaurantLng: group.restaurant.lng,
    userLat: group.deliveryLat,
    userLng: group.deliveryLng,
    prepMinutesList: group.items.map((i) => i.dish.prepMinutes),
  });

  const totalPaise = subtotalPaise + DELIVERY_FEE_PAISE;
  const highValueThreshold = env.HIGH_VALUE_THRESHOLD_PAISE || HIGH_VALUE_THRESHOLD_PAISE;
  const requiresHighValueConfirm = requiresHighValueConfirmation(totalPaise, highValueThreshold);
  const confirmationToken = `gconf_${crypto.randomBytes(24).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_SECONDS * 1000);

  const snapshotHash = computeGroupSnapshotHash({
    groupId: group.id,
    restaurantId: group.restaurant.id,
    totalPaise,
    totalBudgetPaise: group.totalBudgetPaise,
    items: group.items.map((i) => ({
      memberId: i.memberId,
      dishId: i.dishId,
      quantity: i.quantity,
      isShared: i.isShared,
      unitPricePaise: i.dish.pricePaise,
    })),
    members: group.members.map((m) => ({
      id: m.id,
      diet: m.diet,
      allergens: m.allergens,
    })),
  });

  await prisma.$transaction(async (tx) => {
    await invalidateGroupConfirmations(tx, group.id);
    await tx.groupConfirmation.create({
      data: {
        confirmationToken,
        groupId: group.id,
        hostUserId: userId,
        restaurantId: group.restaurant!.id,
        status: "ACTIVE",
        groupVersion: group.version,
        snapshotHash,
        totalPaise,
        estimatedMinutes: eta.estimatedEtaMinutes,
        requiresHighValueConfirm,
        expiresAt,
      },
    });
  });

  return {
    confirmation_id: confirmationToken,
    expires_at: expiresAt.toISOString(),
    requires_high_value_confirmation: requiresHighValueConfirm,
    high_value_threshold_rupees: highValueThreshold / 100,
    total_rupees: totalPaise / 100,
    estimated_eta_minutes: eta.estimatedEtaMinutes,
    member_shares: group.members.map((m) => ({
      memberId: m.id,
      displayName: m.displayName,
      subtotalRupees: (memberTotals.get(m.id) ?? 0) / 100,
    })),
  };
}

export async function placeGroupOrderHost(userId: string, groupId: string, rawInput: unknown) {
  const input = placeGroupOrderSchema.parse(rawInput);
  const prisma = getPrisma();
  const env = getEnv();

  const existingGroup = await prisma.groupOrderSession.findUnique({ where: { id: groupId } });
  if (!existingGroup) {
    throw new AppError(ERROR_CODES.GROUP_NOT_FOUND, "Group session not found.", 404);
  }
  if (existingGroup.hostUserId !== userId) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "Only the group host may place the final group order.",
      403,
    );
  }

  // Enforce 2-stage confirmation server-side for > ₹2,000 BEFORE consuming token
  const preCheck = await prisma.groupConfirmation.findUnique({
    where: { confirmationToken: input.confirmation_id },
  });
  if (!preCheck || preCheck.groupId !== groupId || preCheck.hostUserId !== userId) {
    throw new AppError(ERROR_CODES.CONFIRMATION_INVALID, "Invalid group confirmation ID.", 400);
  }
  if (preCheck.usedAt !== null || preCheck.status === "CONSUMED") {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_ALREADY_USED,
      "This group confirmation ID has already been consumed.",
      409,
    );
  }
  if (preCheck.status !== "ACTIVE") {
    throw new AppError(
      ERROR_CODES.CART_CHANGED,
      "Group cart or member constraints changed after preview. Preview again.",
      409,
    );
  }
  if (preCheck.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_EXPIRED,
      "Group confirmation has expired. Preview again.",
      409,
    );
  }

  if (preCheck.requiresHighValueConfirm && preCheck.humanApprovedAt === null) {
    await prisma.groupConfirmation.update({
      where: { id: preCheck.id },
      data: { humanApprovedAt: new Date() },
    });
    return {
      status: "awaiting_high_value_confirmation" as const,
      confirmation_id: preCheck.confirmationToken,
      requires_high_value_confirmation: true,
      total_rupees: preCheck.totalPaise / 100,
      message:
        "Initial host approval recorded. Because group total exceeds ₹2,000, a second explicit confirmation is required.",
    };
  }

  if (preCheck.requiresHighValueConfirm && !input.high_value_confirmed) {
    return {
      status: "awaiting_high_value_confirmation" as const,
      confirmation_id: preCheck.confirmationToken,
      requires_high_value_confirmation: true,
      total_rupees: preCheck.totalPaise / 100,
      message: "Please confirm high_value_confirmed=true for orders above ₹2,000.",
    };
  }

  const order = await prisma.$transaction(async (tx) => {
    const claimed = await tx.$executeRaw(
      Prisma.sql`
        UPDATE group_confirmations
        SET status = 'CONSUMED',
            used_at = NOW(),
            human_approved_at = COALESCE(human_approved_at, NOW()),
            high_value_approved_at = CASE WHEN requires_high_value_confirm THEN NOW() ELSE high_value_approved_at END
        WHERE confirmation_token = ${input.confirmation_id}
          AND group_id = ${groupId}::uuid
          AND host_user_id = ${userId}::uuid
          AND status = 'ACTIVE'
          AND used_at IS NULL
          AND expires_at > NOW()
      `,
    );

    const conf = await tx.groupConfirmation.findUnique({
      where: { confirmationToken: input.confirmation_id },
    });

    if (claimed === 0 || !conf) {
      if (conf?.usedAt !== null || conf?.status === "CONSUMED") {
        throw new AppError(
          ERROR_CODES.CONFIRMATION_ALREADY_USED,
          "Group confirmation ID has already been consumed.",
          409,
        );
      }
      throw new AppError(
        ERROR_CODES.CONFIRMATION_INVALID,
        "Group confirmation could not be claimed.",
        409,
      );
    }

    const group = await tx.groupOrderSession.findUnique({
      where: { id: groupId },
      include: {
        restaurant: true,
        members: true,
        items: { include: { dish: true, member: true }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!group || !group.restaurant || group.items.length === 0) {
      throw new AppError(ERROR_CODES.EMPTY_CART, "Group cart is empty.", 400);
    }
    if (group.version !== conf.groupVersion || group.restaurant.id !== conf.restaurantId) {
      throw new AppError(
        ERROR_CODES.CART_CHANGED,
        "Group cart changed since preview. Please generate a fresh preview.",
        409,
      );
    }
    if (!group.restaurant.isOpen) {
      throw new AppError(
        ERROR_CODES.RESTAURANT_CLOSED,
        `${group.restaurant.name} is currently closed.`,
        409,
      );
    }

    let subtotalPaise = 0;
    for (const it of group.items) {
      const issues = validateItemAgainstGroupSafety({
        dish: it.dish,
        restaurant: group.restaurant,
        targetMember: it.member,
        allMembers: group.members,
        isShared: it.isShared,
      });
      if (issues.length > 0) {
        const first = issues[0]!;
        throw new AppError(
          first.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
          first.message,
          422,
        );
      }
      subtotalPaise += it.dish.pricePaise * it.quantity;
    }

    const totalPaise = subtotalPaise + DELIVERY_FEE_PAISE;
    if (subtotalPaise > group.totalBudgetPaise) {
      throw new AppError(ERROR_CODES.BUDGET_EXCEEDED, "Group budget exceeded.", 422);
    }

    const currentHash = computeGroupSnapshotHash({
      groupId: group.id,
      restaurantId: group.restaurant.id,
      totalPaise,
      totalBudgetPaise: group.totalBudgetPaise,
      items: group.items.map((i) => ({
        memberId: i.memberId,
        dishId: i.dishId,
        quantity: i.quantity,
        isShared: i.isShared,
        unitPricePaise: i.dish.pricePaise,
      })),
      members: group.members.map((m) => ({
        id: m.id,
        diet: m.diet,
        allergens: m.allergens,
      })),
    });

    if (currentHash !== conf.snapshotHash || totalPaise !== conf.totalPaise) {
      throw new AppError(
        ERROR_CODES.CART_CHANGED,
        "Group order details changed after preview.",
        409,
      );
    }

    const highValueThreshold = env.HIGH_VALUE_THRESHOLD_PAISE || HIGH_VALUE_THRESHOLD_PAISE;
    if (
      requiresHighValueConfirmation(totalPaise, highValueThreshold) &&
      !input.high_value_confirmed
    ) {
      throw new AppError(
        ERROR_CODES.HIGH_VALUE_CONFIRMATION_REQUIRED,
        "Orders above ₹2,000 require explicit high_value_confirmed=true.",
        409,
      );
    }

    const eta = calculateOrderEta({
      restaurantLat: group.restaurant.lat,
      restaurantLng: group.restaurant.lng,
      userLat: group.deliveryLat,
      userLng: group.deliveryLng,
      prepMinutesList: group.items.map((i) => i.dish.prepMinutes),
    });

    const placedAt = new Date();
    const targets = computeLifecycleTargets(placedAt, eta.prepMinutes, eta.estimatedEtaMinutes);
    const orderId = generateOrderId();

    const createdOrder = await tx.order.create({
      data: {
        id: orderId,
        userId,
        restaurantId: group.restaurant.id,
        groupConfirmationId: conf.id,
        deliveryAddressSnapshot: {
          label: `${group.deliveryLabel} (Group: ${group.name})`,
          addressLine: group.deliveryAddressLine,
          city: group.city,
          lat: group.deliveryLat,
          lng: group.deliveryLng,
        },
        status: "PLACED",
        subtotalPaise,
        deliveryFeePaise: DELIVERY_FEE_PAISE,
        totalPaise,
        prepMinutes: eta.prepMinutes,
        travelMinutes: eta.travelMinutes,
        estimatedMinutes: eta.estimatedEtaMinutes,
        placedAt,
        ...targets,
      },
    });

    await tx.orderItem.createMany({
      data: group.items.map((it) => ({
        orderId: createdOrder.id,
        dishId: it.dishId,
        dishNameSnapshot: `${it.dish.name} (${it.member.displayName}${it.isShared ? " · Shared" : ""})`,
        vegTypeSnapshot: it.dish.vegType,
        unitPricePaise: it.dish.pricePaise,
        quantity: it.quantity,
        lineTotalPaise: it.dish.pricePaise * it.quantity,
      })),
    });

    await tx.orderStatusEvent.create({
      data: {
        orderId: createdOrder.id,
        status: "PLACED",
        note: `Group order placed by host for ${group.members.length} participant(s).`,
        occurredAt: placedAt,
      },
    });

    await tx.groupOrderSession.update({
      where: { id: groupId },
      data: {
        status: "CHECKED_OUT",
        placedOrderId: createdOrder.id,
      },
    });

    return {
      order_id: createdOrder.id,
      status: createdOrder.status,
      restaurant_id: group.restaurant.id,
      restaurant_name: group.restaurant.name,
      total_rupees: totalPaise / 100,
      estimated_eta_minutes: eta.estimatedEtaMinutes,
      placed_at: placedAt.toISOString(),
    };
  });

  logger.info({ userId, groupId, orderId: order.order_id, event: "group_order_placed" });
  emitGroupUpdate({
    type: "order_placed",
    groupId,
    updatedAt: new Date().toISOString(),
    placedOrderId: order.order_id,
  });

  return {
    status: "placed" as const,
    order,
  };
}
