import type { Database } from "../../adapters/db/postgres.js";
import type { Role, Feature, Settings } from "./model.js";
export function tenants(db: Database) {
  return {
    async create(tenantId: string, userId: string, name: string) {
      await db.query(
        `with t as (insert into tenants(id,name) values($1,$2) returning id),
m as (insert into tenant_members(tenant_id,user_id,role) select id,$3,'owner' from t),
s as (insert into tenant_settings(tenant_id) select id from t)
insert into tenant_features(tenant_id,feature) select id,f from t cross join unnest(array['instant_reply','auto_book','handoff_recall']) f`,
        [tenantId, name, userId],
      );
    },
    async role(tenantId: string, userId: string) {
      return (
        await db.query<{ role: Role }>(
          "select role from tenant_members where tenant_id=$1 and user_id=$2",
          [tenantId, userId],
        )
      ).rows[0]?.role;
    },
    async get(tenantId: string) {
      return (
        await db.query(
          `select t.id,t.name,s.settings,
(select jsonb_object_agg(feature,enabled) from tenant_features where tenant_id=t.id) features
from tenants t join tenant_settings s on s.tenant_id=t.id where t.id=$1`,
          [tenantId],
        )
      ).rows[0];
    },
    async update(tenantId: string, value: Settings) {
      return (
        await db.query(
          "update tenant_settings set settings=settings || $2::jsonb,updated_at=now() where tenant_id=$1 returning settings",
          [tenantId, JSON.stringify(value)],
        )
      ).rows[0];
    },
    async toggle(tenantId: string, key: Feature, enabled: boolean) {
      return (
        await db.query(
          "update tenant_features set enabled=$3,updated_at=now() where tenant_id=$1 and feature=$2 returning feature,enabled",
          [tenantId, key, enabled],
        )
      ).rows[0];
    },
    async channel(provider: string, externalId: string) {
      return (
        await db.query<{ id: string; tenant_id: string }>(
          "select id,tenant_id from tenant_channels where provider=$1 and external_id=$2",
          [provider, externalId],
        )
      ).rows[0];
    },
  };
}
