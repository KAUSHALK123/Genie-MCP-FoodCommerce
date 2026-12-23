import type { Order, OrderStatus, PrismaClient } from "@prisma/client";
import { getEnv } from "../../config/env.js";

const STATUS_RANK: Record<OrderStatus, number> = {
  PLACED: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
  CANCELLED: 99,
};

const MILESTONE_NOTES: Record<Exclude<OrderStatus, "PLACED" | "CANCELLED">, string> = {
  ACCEPTED: "Restaurant accepted your order.",
  PREPARING: "Kitchen started preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order.",
  DELIVERED: "Order delivered. Enjoy your meal!",
};

export interface LifecycleTargets {
  acceptedAtTarget: Date;
  preparingAtTarget: Date;
  outForDeliveryAtTarget: Date;
  deliveredAtTarget: Date;
}

export function computeLifecycleTargets(
  placedAt: Date,
  prepMinutes: number,
  estimatedMinutes: number,
  simTimeScale = getEnv().SIM_TIME_SCALE,
): LifecycleTargets {
  const scale = simTimeScale > 0 ? simTimeScale : 1;
  const minMs = (mins: number) => Math.round((mins * 60 * 1000) / scale);

  const acceptedMs = minMs(1);
  const preparingMs = minMs(3);
  const outMs = minMs(Math.max(4, prepMinutes));
  const deliveredMs = minMs(Math.max(6, estimatedMinutes));

  return {
    acceptedAtTarget: new Date(placedAt.getTime() + acceptedMs),
    preparingAtTarget: new Date(placedAt.getTime() + preparingMs),
    outForDeliveryAtTarget: new Date(placedAt.getTime() + outMs),
    deliveredAtTarget: new Date(placedAt.getTime() + deliveredMs),
  };
}

export async function syncOrderLifecycle(
  prisma: PrismaClient,
  order: Order,
  now: Date = new Date(),
): Promise<Order> {
  if (order.status === "DELIVERED" || order.status === "CANCELLED") {
    return order;
  }

  const milestones: Array<{
    status: Exclude<OrderStatus, "PLACED" | "CANCELLED">;
    at: Date;
    note: string;
  }> = [
    { status: "ACCEPTED", at: order.acceptedAtTarget, note: MILESTONE_NOTES.ACCEPTED },
    { status: "PREPARING", at: order.preparingAtTarget, note: MILESTONE_NOTES.PREPARING },
    {
      status: "OUT_FOR_DELIVERY",
      at: order.outForDeliveryAtTarget,
      note: MILESTONE_NOTES.OUT_FOR_DELIVERY,
    },
    { status: "DELIVERED", at: order.deliveredAtTarget, note: MILESTONE_NOTES.DELIVERED },
  ];

  const reached = milestones.filter(
    (m) => m.at.getTime() <= now.getTime() && STATUS_RANK[m.status] > STATUS_RANK[order.status],
  );

  if (reached.length === 0) {
    return order;
  }

  const nextStatus = reached[reached.length - 1]!.status;

  return prisma.$transaction(async (tx) => {
    const fresh = await tx.order.findUnique({ where: { id: order.id } });
    if (!fresh || fresh.status === "DELIVERED" || fresh.status === "CANCELLED") {
      return fresh ?? order;
    }

    const validToInsert = reached.filter((m) => STATUS_RANK[m.status] > STATUS_RANK[fresh.status]);
    if (validToInsert.length === 0) {
      return fresh;
    }

    await tx.orderStatusEvent.createMany({
      data: validToInsert.map((m) => ({
        orderId: fresh.id,
        status: m.status,
        note: m.note,
        occurredAt: m.at,
      })),
      skipDuplicates: true,
    });

    const targetStatus = validToInsert[validToInsert.length - 1]!.status;
    if (STATUS_RANK[targetStatus] <= STATUS_RANK[fresh.status]) {
      return fresh;
    }

    return tx.order.update({
      where: { id: fresh.id },
      data: { status: targetStatus },
    });
  });
}
