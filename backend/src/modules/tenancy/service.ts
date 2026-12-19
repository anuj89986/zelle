import { randomUUID } from "node:crypto";
import type { tenants } from "./repository.js";
import type { Auth, User } from "../auth/index.js";
import { HttpError } from "../../lib/errors.js";
export function tenancy(repo: ReturnType<typeof tenants>, auth: Auth) {
  return {
    ...repo,
    async create(user: User, name: string) {
      await auth.profile(user);
      const id = randomUUID();
      await repo.create(id, user.id, name);
      return repo.get(id);
    },
    async membership(id: string, userId: string) {
      const role = await repo.role(id, userId);
      if (!role) throw new HttpError(403, "Membership required");
      return role;
    },
  };
}
export type Tenancy = ReturnType<typeof tenancy>;
