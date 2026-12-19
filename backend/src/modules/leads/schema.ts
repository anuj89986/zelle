import { z } from "zod";
import { contact } from "../identity/index.js";
export const stage = z.enum([
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "BOOKED",
  "CONVERTED",
  "LOST",
  "INACTIVE",
]);
export const name = z.string().trim().min(1).max(150);
export const channel = z.enum([
  "whatsapp",
  "instagram",
  "sms",
  "rcs",
  "web",
  "lead_ads",
]);
export const create = z.strictObject({
  ...contact,
  name,
  source: name.default("manual"),
});
export const update = z.strictObject({
  ...contact,
  name: name.optional(),
  stage: stage.optional(),
  assignedTo: z.uuid().nullable().optional(),
  consent: z.array(channel).optional(),
  optedOut: z.boolean().optional(),
});
