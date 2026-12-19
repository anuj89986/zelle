import type { Database } from "../../adapters/db/postgres.js";
export function eventRepository(db: Database) {
  return async (tenantId: string, type: string, data: object) => {
    await db.query(
      "insert into events(tenant_id,type,data) values($1,$2,$3::jsonb)",
      [tenantId, type, JSON.stringify(data)],
    );
  };
}
