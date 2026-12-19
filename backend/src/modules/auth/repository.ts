import type { Database } from "../../adapters/db/postgres.js";
import type { User } from "./model.js";
export function profiles(db: Database) {
  return async (user: User) => {
    const result = await db.query<User>(
      `insert into profiles(id,email) values($1,$2)
on conflict(id) do update set email=excluded.email,updated_at=now() returning id,email`,
      [user.id, user.email],
    );
    return result.rows[0]!;
  };
}
