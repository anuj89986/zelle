import { Pool } from "pg";
export interface Database {
  query<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}
export type Transaction = (
  work: (db: Database) => Promise<void>,
) => Promise<void>;
export function postgres(connectionString: string) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
  pool.on("error", () => console.error("Idle database connection failed"));
  const transaction: Transaction = async (work) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await work(client);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  };
  return {
    db: pool as Database,
    transaction,
    ready: async () => {
      await pool.query("select 1");
    },
    close: () => pool.end(),
  };
}
