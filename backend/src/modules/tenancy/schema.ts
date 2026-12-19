import { z } from "zod";
export const tenantParams = z.object({ tenantId: z.uuid() });
export const create = z.strictObject({
  name: z.string().trim().min(1).max(120),
});
export const settings = z.record(z.string(), z.json());
export const feature = z.enum(["instant_reply", "auto_book", "handoff_recall"]);
export const flagParams = tenantParams.extend({ feature });
export const toggle = z.strictObject({ enabled: z.boolean() });
