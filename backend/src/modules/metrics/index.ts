import { eventRepository } from "./repository.js";
import type { Database } from "../../adapters/db/postgres.js";
export function metrics(db: Database) {
  return { track: eventRepository(db) };
}
export * from "./routes.js";
export * from "./service.js";
