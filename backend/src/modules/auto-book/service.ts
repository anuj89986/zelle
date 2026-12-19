import { queries } from "./repository.js";
import { z } from "zod";
import type { Scope } from "../../lib/repository.js";
import { HttpError } from "../../lib/errors.js";
import { enqueue } from "../../adapters/queue/repository.js";
import { send } from "../messaging/index.js";
import { availability, reserve, type Appointment } from "./repository.js";
import type { Calendar } from "../../adapters/calendar.js";
export const slot = z.object({
  staffId: z.uuid(),
  date: z.iso.date(),
  start: z.iso.datetime(),
});
export const booking = slot.extend({ conversationId: z.uuid() });
async function changed(s: Scope, a: Appointment, event: string) {
  await reserve(s, a);
  const key = a.id + "-" + a.version;
  const data = { id: a.id, version: a.version };
  await s.track("appointment." + event, {
    ...data,
    conversationId: a.conversation_id,
  });
  await enqueue(s, "scheduled", "sync", "sync:" + key, data);
  if (a.status === "booked") {
    await s.rows(queries.markBooked, a.conversation_id);
    await enqueue(
      s,
      "scheduled",
      "remind",
      "remind:" + key,
      data,
      new Date(Math.max(Date.now(), a.starts.getTime() - 86400000)),
    );
  }
  return a;
}
export async function book(s: Scope, b: z.infer<typeof booking>, id?: string) {
  await s.require("auto_book");
  await s.one(queries.lockStaff, b.staffId);
  if (!id) await s.one(queries.validateConversation, b.conversationId);
  const time = (await availability(s, b.staffId, b.date, id)).find(
    (x) => new Date(x.starts).getTime() === Date.parse(b.start),
  );
  if (!time) throw new HttpError(409, "Slot unavailable");
  const a = id
    ? await s.one<Appointment>(
        queries.reschedule,
        b.staffId,
        time.starts,
        time.ends,
        id,
      )
    : await s.one<Appointment>(
        queries.create,
        b.staffId,
        time.starts,
        time.ends,
        b.conversationId,
      );
  return changed(s, a, id ? "rescheduled" : "booked");
}
export async function cancel(s: Scope, id: string) {
  await s.require("auto_book");
  return changed(s, await s.one<Appointment>(queries.cancel, id), "cancelled");
}
export async function calendarJob(
  s: Scope,
  kind: string,
  data: unknown,
  cal: Calendar,
) {
  if (!(await s.enabled("auto_book"))) return;
  const { id, version } = z
    .object({ id: z.uuid(), version: z.number() })
    .parse(data);
  if (kind === "busy") {
    const account = await s.one<{ secret: string }>(queries.account, id);
    const windows = await cal.busy(
      await cal.access(account.secret, s.tenantId + id),
      new Date().toISOString(),
      new Date(Date.now() + 30 * 86400000).toISOString(),
    );
    await s.rows(queries.clearBusy, id);
    for (const w of windows) await s.rows(queries.addBusy, id, w.start, w.end);
    return;
  }
  const a = (
    await s.rows<Appointment>(queries.lockAppointment, id, version)
  )[0];
  if (!a) return;
  if (kind === "remind") {
    if (a.status === "booked" && a.starts > new Date())
      await send(s, {
        key: id + "-" + version,
        appointment: id,
        version,
        sender: "reminder",
        conversationId: a.conversation_id,
        text: "Appointment reminder: " + a.starts.toISOString(),
        feature: "auto_book",
        channels: ["rcs", "whatsapp", "sms"],
        template: "appointment_reminder",
      });
    return;
  }
  const secret = (
    await s.rows<{ secret: string }>(queries.credential, a.staff_id)
  )[0]?.secret;
  if (!cal.fake && !secret) {
    await s.rows(queries.disconnected, id);
    return;
  }
  await cal.sync(await cal.access(secret ?? "", s.tenantId + a.staff_id), {
    id,
    start: a.starts.toISOString(),
    end: a.ends.toISOString(),
    cancel: a.status === "cancelled",
  });
  await s.rows(queries.synced, id, cal.fake ? "mock" : "synced");
}
