import { z } from "zod";
export const phone = z
  .string()
  .trim()
  .transform((s) =>
    s
      .replace(/[ ().-]/g, "")
      .replace(/^00/, "+")
      .replace(/^(\d{8,15})$/, "+$1"),
  )
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));
export const contact = {
  phone: phone.optional(),
  email: z.email().toLowerCase().optional(),
  instagram: z.string().min(1).optional(),
};
export type Contact = Partial<Record<keyof typeof contact, string | undefined>>;
