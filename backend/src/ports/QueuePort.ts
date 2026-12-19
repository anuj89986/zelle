export const queues = [
  "inbound",
  "ai",
  "outbound",
  "scheduled",
  "broadcast",
  "metrics",
] as const;
export type QueueName = (typeof queues)[number];
export type Inbound = { tenantId: string; rawEventId: string };
export interface QueuePort {
  add(
    queue: QueueName,
    data: Inbound,
    delay?: number,
  ): Promise<"queued" | "failed">;
}
