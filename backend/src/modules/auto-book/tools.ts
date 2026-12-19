import type { Scope } from "../../lib/repository.js";
import { queries, availability } from "./repository.js";
import { book, slot } from "./service.js";
import { z } from "zod";
import { send } from "../messaging/index.js";
type Input = { text: string; conversationId: string; messageId: string };
export function bookingTools(s: Scope, b: Input) {
  const tools: Record<string, () => Promise<string>> = {};
  const offer = async () => {
    const staff = (await s.rows<{ id: string }>(queries.firstStaff))[0];
    if (!staff) return "Please contact staff for availability.";
    const date =
      b.text.match(/\d{4}-\d\d-\d\d/)?.[0] ??
      new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    if (!z.iso.date().safeParse(date).success)
      return "Please provide a valid date.";
    const times = (await availability(s, staff.id, date)).slice(0, 3);
    const choices = times.map((x) => ({
      staffId: staff.id,
      date,
      start: x.starts.toISOString(),
    }));
    await s.rows(queries.offer, b.conversationId, JSON.stringify(choices));
    return choices.length
      ? "Reply BOOK followed by the exact timestamp: " +
          choices.map((x) => x.start).join(", ")
      : "No slots available on that day.";
  };
  tools.check_availability = offer;
  tools.offer_slots = offer;
  const confirmed = /^BOOK (\S+)$/i.exec(b.text)?.[1];
  if (confirmed)
    tools.book_appointment = async () => {
      const state = await s.one(queries.choices, b.conversationId);
      const choice = z
        .array(slot)
        .catch([])
        .parse(state.slots)
        .find((x) => x.start === confirmed);
      if (!choice) return "Please request current availability.";
      try {
        await book(s, { ...choice, conversationId: b.conversationId });
      } catch (e) {
        if (e instanceof Error && e.message === "Slot unavailable")
          return "That slot is no longer available. Please request new slots.";
        throw e;
      }
      await s.rows(queries.offer, b.conversationId, "[]");
      return "Appointment booked for " + confirmed;
    };
  return tools;
}
export async function standalone(s: Scope, b: Input) {
  if (!(await s.enabled("auto_book")) || (await s.enabled("instant_reply")))
    return;
  if (!(await s.rows(queries.allowed, b.conversationId)).length) return;
  const tools = bookingTools(s, b);
  const action =
    tools.book_appointment ??
    (/slots|availability|available|book/i.test(b.text)
      ? tools.offer_slots
      : undefined);
  if (action)
    await send(s, {
      sender: "booking",
      key: b.messageId,
      guard: b.messageId,
      feature: "auto_book",
      conversationId: b.conversationId,
      text: await action(),
    });
}
