import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { services } from "../src/app/container.js";
import { server } from "../src/app/server.js";
import { envSchema } from "../src/config/env.js";
import { HttpError } from "../src/lib/errors.js";
export const testEnv = {
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgres://localhost/test",
  SUPABASE_URL: "http://localhost",
  SUPABASE_ANON_KEY: "fake",
  META_APP_SECRET: "meta",
  META_VERIFY_TOKEN: "verify",
  WEB_SIGNING_SECRET: "x".repeat(32),
};
export const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
export async function fixture() {
  const db = new PGlite();
  await db.exec(`create role authenticated;create role anon;create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values('${owner}'),('${other}');
create function auth.uid() returns uuid language sql as $$select '${other}'::uuid$$;`);
  for (const file of (await readdir("supabase/migrations")).sort())
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  const deps = services(
    db,
    {
      register: async () => true,
      login: async () => ({ access_token: owner, refresh_token: "fake" }),
      verify: async (token) => {
        if (token !== owner && token !== other)
          throw new HttpError(401, "Invalid token");
        return { id: token, email: null };
      },
    },
    envSchema.parse(testEnv),
    (fn) => db.transaction((tx) => fn(tx)),
  );
  const app = server(envSchema.parse(testEnv), {
    ...deps,
    ready: async () => {},
    close: () => db.close(),
  });
  return { app, db, ...deps };
}
