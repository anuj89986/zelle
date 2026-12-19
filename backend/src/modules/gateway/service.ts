import { createHmac, timingSafeEqual } from "node:crypto";
import type { Env } from "../../config/env.js";
import { HttpError } from "../../lib/errors.js";
import type { Tenancy } from "../tenancy/index.js";
import type { gatewayRepo } from "./repository.js";
import type { Receipt } from "./model.js";
import { z } from "zod";
const social = z.object({
  object: z.enum(["instagram", "page"]),
  entry: z
    .array(
      z
        .object({
          id: z.string(),
          messaging: z
            .array(
              z.object({
                sender: z.object({ id: z.string() }),
                message: z.object({
                  mid: z.string(),
                  text: z.string(),
                  is_echo: z.boolean().optional(),
                }),
              }),
            )
            .optional(),
          changes: z
            .array(
              z.object({
                field: z.literal("leadgen"),
                value: z.object({ leadgen_id: z.string().regex(/^\d+$/) }),
              }),
            )
            .optional(),
        })
        .refine((x) => x.messaging?.length || x.changes?.length),
    )
    .min(1),
});
import { challenge, meta, web } from "./schema.js";
const mac = (key: string, data: string | Buffer) =>
  createHmac("sha256", key).update(data).digest("hex");
function check(actual: unknown, expected: string) {
  if (
    typeof actual !== "string" ||
    Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  )
    throw new HttpError(401, "Invalid signature or token");
}
export function gateway(
  env: Env,
  tenancy: Tenancy,
  repo: ReturnType<typeof gatewayRepo>,
) {
  return {
    verify(query: unknown) {
      const q = challenge.parse(query);
      check(q["hub.verify_token"], env.META_VERIFY_TOKEN);
      return q["hub.challenge"];
    },
    async receive(provider: "web" | "meta", raw: Buffer, signature: unknown) {
      if (provider === "meta")
        check(signature, "sha256=" + mac(env.META_APP_SECRET, raw));
      let body: unknown;
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        throw new HttpError(400, "Invalid JSON");
      }
      const groups = new Map<string, Receipt[]>();
      const channels = new Map<string, { id: string; tenant_id: string }>();
      async function resolve(key: string) {
        const channel =
          channels.get(key) ?? (await tenancy.channel(provider, key));
        if (!channel) throw new HttpError(404, "Unknown channel");
        channels.set(key, channel);
        const list = groups.get(channel.tenant_id) ?? [];
        groups.set(channel.tenant_id, list);
        return { channelId: channel.id, list };
      }
      if (provider === "web") {
        const parsed = web.parse(body);
        check(
          signature,
          "sha256=" + mac(mac(env.WEB_SIGNING_SECRET, parsed.channelId), raw),
        );
        const { channelId, list } = await resolve(parsed.channelId);
        list.push({
          channelId,
          externalId: parsed.eventId,
          payload: { provider, body: parsed },
        });
      } else if (social.safeParse(body).success) {
        const batch = social.parse(body);
        for (const entry of batch.entry) {
          const { channelId, list } = await resolve(entry.id);
          for (const item of entry.messaging ?? [])
            if (!item.message.is_echo)
              list.push({
                channelId,
                externalId: "ig:" + item.message.mid,
                payload: {
                  provider: "web",
                  body: {
                    channelId: entry.id,
                    eventId: item.message.mid,
                    data: {
                      instagram: item.sender.id,
                      message: item.message.text,
                      source: "instagram",
                    },
                  },
                },
              });
          for (const item of entry.changes ?? [])
            list.push({
              channelId,
              externalId: "ad:" + item.value.leadgen_id,
              payload: {
                provider: "web",
                body: {
                  channelId: entry.id,
                  eventId: item.value.leadgen_id,
                  data: { leadgen: item.value.leadgen_id, source: "lead_ads" },
                },
              },
            });
        }
      } else {
        for (const entry of meta.parse(body).entry)
          for (const { value } of entry.changes) {
            const { channelId, list } = await resolve(
              value.metadata.phone_number_id,
            );
            const { messages, statuses, ...rest } = value;
            const context = { ...rest, entryId: entry.id };
            for (const message of messages ?? [])
              list.push({
                channelId,
                externalId: "message:" + message.id,
                payload: {
                  provider,
                  body: { ...context, messages: [message] },
                },
              });
            for (const status of statuses ?? [])
              list.push({
                channelId,
                externalId: JSON.stringify([status.id, status.status]),
                payload: { provider, body: { ...context, statuses: [status] } },
              });
          }
      }
      for (const [tenantId, items] of groups)
        await repo.accept(tenantId, items);
      return { accepted: true };
    },
  };
}
export type Gateway = ReturnType<typeof gateway>;
