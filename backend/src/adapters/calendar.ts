import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { request } from "./providers.js";
import type { CalendarPort } from "../ports/CalendarPort.js";
import type { Env } from "../config/env.js";
export function calendar(env: Env) {
  const fake = env.PROVIDER_MODE === "mock";
  function seal(text: string, aad: string) {
    const iv = randomBytes(12);
    const c = createCipheriv(
      "aes-256-gcm",
      Buffer.from(env.CALENDAR_KEY, "hex"),
      iv,
    );
    c.setAAD(Buffer.from(aad));
    return Buffer.concat([
      iv,
      c.update(text),
      c.final(),
      c.getAuthTag(),
    ]).toString("base64");
  }
  function unseal(data: string, aad: string) {
    const b = Buffer.from(data, "base64");
    const c = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(env.CALENDAR_KEY, "hex"),
      b.subarray(0, 12),
    );
    c.setAAD(Buffer.from(aad));
    c.setAuthTag(b.subarray(-16));
    return Buffer.concat([c.update(b.subarray(12, -16)), c.final()]).toString();
  }
  async function token(params: Record<string, string>) {
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        ...params,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error("OAuth failed");
    return z
      .object({
        access_token: z.string(),
        refresh_token: z.string().optional(),
      })
      .parse(await r.json());
  }
  const base = "https://www.googleapis.com/calendar/v3/";
  const port: CalendarPort = {
    async sync(access, event) {
      if (fake) return;
      const id = event.id.replaceAll("-", "");
      const url = base + "calendars/primary/events";
      const headers = { authorization: "Bearer " + access };
      const body = {
        summary: "Appointment",
        start: { dateTime: event.start },
        end: { dateTime: event.end },
      };
      try {
        await request(
          url + "/" + id,
          headers,
          event.cancel ? undefined : body,
          event.cancel ? "DELETE" : "PUT",
        );
      } catch (e) {
        if (
          !(e instanceof Error) ||
          !["Provider HTTP 404", "Provider HTTP 410"].includes(e.message)
        )
          throw e;
        if (!event.cancel) await request(url, headers, { ...body, id });
      }
    },
    async busy(access, from, to) {
      if (fake) return [];
      const response = await request(
        base + "freeBusy",
        { authorization: "Bearer " + access },
        { timeMin: from, timeMax: to, items: [{ id: "primary" }] },
      );
      return z
        .object({
          calendars: z.object({
            primary: z.object({
              busy: z.array(z.object({ start: z.string(), end: z.string() })),
              errors: z.never().optional(),
            }),
          }),
        })
        .parse(response).calendars.primary.busy;
    },
  };
  return {
    ...port,
    fake,
    authorize(state: string) {
      return (
        "https://accounts.google.com/o/oauth2/v2/auth?" +
        new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          redirect_uri: env.GOOGLE_REDIRECT_URI,
          response_type: "code",
          scope:
            "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy",
          access_type: "offline",
          prompt: "consent",
          state,
        })
      );
    },
    async connect(code: string, aad: string) {
      if (fake) return "mock";
      return seal(
        z
          .string()
          .parse(
            (
              await token({
                code,
                grant_type: "authorization_code",
                redirect_uri: env.GOOGLE_REDIRECT_URI,
              })
            ).refresh_token,
          ),
        aad,
      );
    },
    async access(secret: string, aad: string) {
      if (fake) return "mock";
      return (
        await token({
          grant_type: "refresh_token",
          refresh_token: unseal(secret, aad),
        })
      ).access_token;
    },
  };
}
export type Calendar = ReturnType<typeof calendar>;
