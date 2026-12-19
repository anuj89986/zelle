import { queries } from "./repository.js";
import type { Scope } from "../../lib/repository.js";
import { identify, type Contact } from "../identity/index.js";
import { HttpError } from "../../lib/errors.js";
export async function findLead(
  s: Scope,
  contact: Contact,
  name: string,
  source: string,
  incoming = false,
) {
  const identity = await identify(s, contact);
  if (identity.match && !incoming) throw new HttpError(409, "Duplicate lead");
  const { id } = identity.match
    ? await s.one<{ id: string }>(queries.touch, identity.match)
    : await s.one<{ id: string }>(queries.create, name, source);
  await identity.bind(id);
  return id;
}
export async function combine(s: Scope, target: string, source: string) {
  const locked = await s.rows(queries.lockPair, target, source);
  if (locked.length !== 2)
    throw new HttpError(409, "Two active leads required");
  await merge(s, target, source);
}
import { merge } from "./repository.js";
