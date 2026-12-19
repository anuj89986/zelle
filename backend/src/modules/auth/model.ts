import type { z } from "zod";
import type { credentials } from "./schema.js";
export type Credentials = z.infer<typeof credentials>;
export type User = { id: string; email: string | null };
export interface AuthProvider {
  register(input: Credentials): Promise<boolean>;
  login(
    input: Credentials,
  ): Promise<{ access_token: string; refresh_token: string }>;
  verify(token: string): Promise<User>;
}
