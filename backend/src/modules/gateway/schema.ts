import { z } from "zod";
const id = z.string().min(1).max(256);
export const challenge = z.object({
  "hub.mode": z.literal("subscribe"),
  "hub.verify_token": id,
  "hub.challenge": id,
});
export const web = z.strictObject({
  channelId: id,
  eventId: id,
  data: z.record(z.string(), z.json()).refine((o) => Object.keys(o).length > 0),
});
const message = z.looseObject({ id });
const metadata = z.looseObject({ phone_number_id: id });
export const meta = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z
    .array(
      z.object({
        id: id.optional(),
        changes: z
          .array(
            z.object({
              field: z.literal("messages"),
              value: z
                .looseObject({
                  metadata,
                  messages: z.array(message).min(1).optional(),
                  statuses: z
                    .array(message.extend({ status: id }))
                    .min(1)
                    .optional(),
                })
                .refine((v) => v.messages || v.statuses),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});
export const job = z.strictObject({ tenantId: z.uuid(), rawEventId: z.uuid() });
export const stored = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("web"), body: web }),
  z.object({
    provider: z.literal("meta"),
    body: z
      .looseObject({
        metadata: z.object({ phone_number_id: id }),
        messages: z.tuple([message]).optional(),
        statuses: z.tuple([message.extend({ status: id })]).optional(),
      })
      .refine((v) => v.messages || v.statuses),
  }),
]);
