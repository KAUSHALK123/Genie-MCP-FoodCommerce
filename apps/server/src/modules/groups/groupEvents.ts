import { EventEmitter } from "node:events";

class GroupEventBus extends EventEmitter {}

const bus = new GroupEventBus();
bus.setMaxListeners(200);

export interface GroupStreamEvent {
  type: "group_sync" | "order_placed";
  groupId: string;
  updatedAt: string;
  placedOrderId?: string;
}

export function emitGroupUpdate(event: GroupStreamEvent): void {
  bus.emit(`group:${event.groupId}`, event);
}

export function subscribeGroupUpdates(
  groupId: string,
  handler: (event: GroupStreamEvent) => void,
): () => void {
  const channel = `group:${groupId}`;
  bus.on(channel, handler);
  return () => {
    bus.off(channel, handler);
  };
}
