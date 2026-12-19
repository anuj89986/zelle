import { HttpError } from "../../lib/errors.js";
import type { Scope } from "../../lib/repository.js";
import type { Contact } from "./service.js";
export async function identify(s: Scope, contact: Contact) {
  const keys = Object.entries(contact)
    .filter(([, v]) => v)
    .sort();
  const matches = new Set<string>();
  for (const [kind, value] of keys) {
    await s.rows(
      "select pg_advisory_xact_lock(hashtextextended($1||$2||$3,0))",
      kind,
      value,
    );
    const row = (
      await s.rows<{ lead_id: string }>(
        "select lead_id from lead_identities where tenant_id=$1 and kind=$2 and value=$3",
        kind,
        value,
      )
    )[0];
    if (row) matches.add(row.lead_id);
  }
  if (matches.size > 1)
    throw new HttpError(409, "Conflicting identities require manual review");
  return {
    match: [...matches][0],
    async bind(id: string) {
      for (const [kind, value] of keys)
        await s.rows(
          "insert into lead_identities(tenant_id,lead_id,kind,value) values($1,$2,$3,$4) on conflict do nothing",
          id,
          kind,
          value,
        );
    },
  };
}
