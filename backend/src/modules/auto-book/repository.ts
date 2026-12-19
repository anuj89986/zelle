import { z } from "zod";
import { hours } from "../../lib/hours.js";
import type { Scope } from "../../lib/repository.js";
export const policy = hours.extend({
  duration: z.number().int().min(5).max(480).default(30),
});
export async function availability(
  s: Scope,
  staff: string,
  date: string,
  except?: string,
) {
  await s.require("auto_book");
  const config = policy.parse(
    (
      await s.one(
        "select t.settings||a.hours config from staff a join tenant_settings t on t.tenant_id=a.tenant_id where a.tenant_id=$1 and a.id=$2 and a.active",
        staff,
      )
    ).config,
  );
  if (
    config.holidays.includes(date) ||
    !config.days.includes(new Date(date).getUTCDay())
  )
    return [];
  return s.rows<{ starts: Date; ends: Date }>(
    `with slots as (
select x as starts,x+make_interval(mins=>$6::int) as ends from generate_series(
($3::date+make_interval(hours=>$4::int)) at time zone $7,
(($3::date+make_interval(hours=>$5::int)) at time zone $7) - make_interval(mins=>$6::int),make_interval(mins=>$6::int)) x)
select * from slots s where starts>now() and not exists(select from appointments a where a.tenant_id=$1 and a.staff_id=$2 and a.status='booked' and a.id is distinct from $8::uuid and a.starts<s.ends and a.ends>s.starts)
and not exists(select from calendar_busy b where b.tenant_id=$1 and b.staff_id=$2 and b.starts<s.ends and b.ends>s.starts) order by starts`,
    staff,
    date,
    config.open,
    config.close,
    config.duration,
    config.timezone,
    except,
  );
}
export type Appointment = {
  id: string;
  staff_id: string;
  conversation_id: string;
  starts: Date;
  ends: Date;
  status: string;
  version: number;
};
export async function reserve(s: Scope, a: Appointment) {
  await s.rows(
    "delete from slot_locks where tenant_id=$1 and appointment_id=$2",
    a.id,
  );
  if (a.status === "booked")
    await s.rows(
      `insert into slot_locks(tenant_id,staff_id,appointment_id,minute) select $1,$2,$3,x from generate_series($4::timestamptz,$5::timestamptz-interval '1 minute',interval '1 minute') x`,
      a.staff_id,
      a.id,
      a.starts,
      a.ends,
    );
}

export const queries = {
  firstStaff:
    "select id from staff where tenant_id=$1 and active order by id limit 1",
  offer:
    "update conversations set state=state||jsonb_build_object('slots',$3::jsonb) where tenant_id=$1 and id=$2",
  choices:
    "select state->'slots' slots from conversations where tenant_id=$1 and id=$2",
  allowed:
    "select c.id from conversations c join leads l on l.id=c.lead_id where c.tenant_id=$1 and c.id=$2 and not c.paused and not l.opted_out and c.status='open' for update of c",
  markBooked:
    "update leads set stage='BOOKED' where tenant_id=$1 and id=(select lead_id from conversations where tenant_id=$1 and id=$2) and stage!='CONVERTED'",
  lockStaff:
    "select id from staff where tenant_id=$1 and id=$2 and active for update",
  validateConversation:
    "select c.id from conversations c join leads l on c.lead_id=l.id where c.tenant_id=$1 and c.id=$2 and l.deleted_at is null",
  reschedule:
    "update appointments set staff_id=$2,starts=$3,ends=$4,version=version+1,sync='pending' where tenant_id=$1 and id=$5 and status='booked' and staff_id=$2 returning *",
  create:
    "insert into appointments(tenant_id,staff_id,starts,ends,conversation_id) values($1,$2,$3,$4,$5) returning *",
  cancel:
    "update appointments set status='cancelled',sync='pending',version=version+1 where tenant_id=$1 and id=$2 and status='booked' returning *",
  account:
    "select secret from calendar_accounts where tenant_id=$1 and staff_id=$2",
  clearBusy: "delete from calendar_busy where tenant_id=$1 and staff_id=$2",
  addBusy:
    "insert into calendar_busy(tenant_id,staff_id,starts,ends) values($1,$2,$3,$4)",
  lockAppointment:
    "select * from appointments where tenant_id=$1 and id=$2 and version=$3 for update",
  credential:
    "select secret from calendar_accounts where tenant_id=$1 and staff_id=$2",
  disconnected:
    "update appointments set sync='unconnected' where tenant_id=$1 and id=$2",
  synced: "update appointments set sync=$3 where tenant_id=$1 and id=$2",
  staff:
    "select * from staff where tenant_id=$1 order by name limit $2 offset $3",
  addStaff:
    "insert into staff(tenant_id,user_id,name,hours) values($1,$2,$3,$4) returning *",
  updateStaff:
    "update staff set name=$3,hours=$4 where tenant_id=$1 and id=$2 returning *",
  deactivate:
    "update staff set active=false where tenant_id=$1 and id=$2 returning id",
  authorize:
    "insert into calendar_accounts(tenant_id,staff_id,state,expires) values($1,$2,$3,now()+interval '10 minutes') on conflict(tenant_id,staff_id) do update set state=excluded.state,expires=excluded.expires",
  claimCode:
    "update calendar_accounts set state=null where tenant_id=$1 and staff_id=$2 and state=$3 and expires>now() returning id",
  saveToken:
    "update calendar_accounts set secret=$3 where tenant_id=$1 and staff_id=$2",
  list: "select * from appointments where tenant_id=$1 order by starts desc limit $2 offset $3",
  get: "select * from appointments where tenant_id=$1 and id=$2",
  attendance:
    "update appointments set status=$3 where tenant_id=$1 and id=$2 and status='booked' and starts<=now() returning *",
} as const;
