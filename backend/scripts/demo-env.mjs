import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
const secret = () => randomBytes(32).toString("hex");
await writeFile(
  ".env.demo",
  [
    "PROVIDER_MODE=mock",
    "AUTH_MODE=demo",
    "DEMO_PASSWORD=" + secret(),
    "META_APP_SECRET=" + secret(),
    "META_VERIFY_TOKEN=" + secret(),
    "WEB_SIGNING_SECRET=" + secret(),
    "SUPABASE_URL=http://localhost:54321",
    "SUPABASE_ANON_KEY=unused",
    "HOST=0.0.0.0",
    "REDIS_URL=redis://demo-redis:6379",
    "POSTGRES_PASSWORD=" + secret(),
  ].join("\n") + "\n",
  { flag: "wx", mode: 0o600 },
);
