import { z } from "zod";
import { config } from "dotenv";
export const envSchema = z.object({
  AUTH_MODE: z.enum(["supabase", "demo"]).default("supabase"),
  DEMO_PASSWORD: z.string().default(""),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  GOOGLE_REDIRECT_URI: z.string().default(""),
  CALENDAR_KEY: z.string().default(""),
  PROVIDER_MODE: z.enum(["mock", "live"]).default("mock"),
  PROVIDER_CONFIG: z.string().default("{}"),
  ANTHROPIC_API_KEY: z.string().default(""),
  CLAUDE_MODEL: z.string().default("claude-haiku-4-5"),
  INPUT_PER_MILLION: z.coerce.number().nonnegative().default(1),
  OUTPUT_PER_MILLION: z.coerce.number().nonnegative().default(5),
  META_VERSION: z.string().default("v23.0"),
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
  const env = parsed.data;
  if (
    env.AUTH_MODE === "demo" &&
    (env.PROVIDER_MODE !== "mock" ||
      env.DEMO_PASSWORD.length < 12 ||
      !["127.0.0.1", "localhost", "demo-db"].includes(
        new URL(env.DATABASE_URL).hostname,
      ))
  )
    throw Error("Demo requires local DB, mock providers and strong password");
  if (
    env.PROVIDER_MODE === "live" &&
    (env.GOOGLE_CLIENT_ID ||
      env.GOOGLE_CLIENT_SECRET ||
      env.CALENDAR_KEY ||
      env.GOOGLE_REDIRECT_URI) &&
    (!/^[0-9a-f]{64}$/i.test(env.CALENDAR_KEY) ||
      !env.GOOGLE_CLIENT_ID ||
      !env.GOOGLE_CLIENT_SECRET ||
      !env.GOOGLE_REDIRECT_URI)
  )
    throw Error(
      "Live mode requires calendar encryption and OAuth configuration",
    );
  return env;
}
