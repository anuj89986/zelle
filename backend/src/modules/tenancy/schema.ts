import { z } from "zod";
export const tenantParams = z.object({ tenantId: z.uuid() });
export const create = z.strictObject({
  name: z.string().trim().min(1).max(120),
});
import { hourOverrides } from "../../lib/hours.js";
export const settings = hourOverrides
  .extend({
    duration: z.number().int().min(5).max(480),
    prompt: z.string().max(4000),
    afterHours: z.string().max(1000),
    questions: z.array(z.string().max(500)).max(20),
    fallback: z.array(z.enum(["whatsapp", "instagram", "sms", "rcs"])),
    templates: z.array(z.string()),
    sequence: z
      .array(
        z.object({
          minutes: z.number().int().positive().max(525600),
          text: z.string().min(1).max(4000),
        }),
      )
      .max(10),
    escalationMinutes: z.number().int().positive().max(1440),
  })
  .partial()
  .catchall(z.json());
export const feature = z.enum(["instant_reply", "auto_book", "handoff_recall"]);
export const flagParams = tenantParams.extend({ feature });
export const toggle = z.strictObject({ enabled: z.boolean() });
