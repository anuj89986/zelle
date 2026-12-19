import type { AuthProvider } from "../../modules/auth/index.js";
import { HttpError } from "../../lib/errors.js";
import type { Database } from "./postgres.js";
import { randomUUID } from "node:crypto";
// Deliberately restricted to a single seeded user on the isolated demo schema.
export function demoAuth(db: Database, password: string): AuthProvider {
  const sessions = new Set<string>();
  const email = "owner@demo.invalid";
  const user = { email, id: "11111111-1111-4111-8111-111111111111" };
  return {
    async register() {
      throw new HttpError(403, "Demo uses a fixed account");
    },
    async login(b) {
      if (b.email !== email || b.password !== password)
        throw new HttpError(401, "Invalid credentials");
      await db.query("select * from auth.demo_only");
      const access_token = randomUUID();
      sessions.add(access_token);
      return { access_token, refresh_token: "" };
    },
    async verify(token) {
      if (!sessions.has(token)) throw new HttpError(401, "Invalid session");
      return user;
    },
  };
}
