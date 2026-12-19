import type { Database } from "../adapters/db/postgres.js";
import { metrics } from "../modules/metrics/index.js";
import { HttpError } from "./errors.js";
export function scope(tenantId: string, db: Database) {
  async function rows<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(sql: string, ...args: unknown[]) {
    return (await db.query<T>(sql, [tenantId, ...args])).rows;
  }
  async function one<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(sql: string, ...args: unknown[]) {
    const row = (await rows<T>(sql, ...args))[0];
    if (!row) throw new HttpError(404, "Record not found");
    return row;
  }
  return {
    tenantId,
    db,
    rows,
    one,
    track: (type: string, data: object) =>
      metrics(db).track(tenantId, type, data),
    async enabled(feature: string) {
      return (
        (
          await rows(
            "select enabled from tenant_features where tenant_id=$1 and feature=$2",
            feature,
          )
        )[0]?.enabled === true
      );
    },
    async require(feature: string) {
      if (!(await this.enabled(feature)))
        throw new HttpError(403, "Feature disabled");
    },
  };
}
export type Scope = ReturnType<typeof scope>;
