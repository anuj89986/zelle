import type { z } from "zod";
import type { feature, settings } from "./schema.js";
export type Feature = z.infer<typeof feature>;
export type Settings = z.infer<typeof settings>;
export type Role = "owner" | "manager" | "staff";
