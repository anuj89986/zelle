import { z } from "zod";
export const hours = z.object({
  timezone: z
    .string()
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    })
    .default("UTC"),
  days: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
  open: z.number().int().min(0).max(23).default(9),
  close: z.number().int().min(1).max(24).default(17),
  holidays: z.array(z.iso.date()).default([]),
});
export function local(date: Date, timezone: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  const day = values.year + "-" + values.month + "-" + values.day;
  return {
    day,
    weekday: new Date(day).getUTCDay(),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}
export function open(date: Date, h: z.infer<typeof hours>) {
  const v = local(date, h.timezone);
  return (
    h.days.includes(v.weekday) &&
    !h.holidays.includes(v.day) &&
    v.hour >= h.open &&
    v.hour < h.close
  );
}
export const hourOverrides = z.object({
  timezone: hours.shape.timezone.removeDefault(),
  days: hours.shape.days.removeDefault(),
  open: hours.shape.open.removeDefault(),
  close: hours.shape.close.removeDefault(),
  holidays: hours.shape.holidays.removeDefault(),
});
