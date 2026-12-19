import { z } from "zod";
import { config } from "dotenv";
export const envSchema = z.object({
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).default("redis://127.0.0.1:6379"),
  META_VERIFY_TOKEN: z.string().min(1).max(256),
  META_APP_SECRET: z.string().min(1),
  WEB_SIGNING_SECRET: z.string().min(32),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_ANON_KEY: z.string().min(1),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  HOST: z.string().min(1).default("127.0.0.1"),
  CORS_ORIGIN: z.url().default("http://localhost:3001"),
  LOG_LEVEL: z
    .enum(["silent", "info", "debug", "warn", "error"])
    .default("info"),
});
export type Env = z.infer<typeof envSchema>;
export function environment() {
  config({ quiet: true });
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success)
    throw Error(
      "Invalid configuration for " +
        parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  return parsed.data;
}
