import { createClient } from "@supabase/supabase-js";
import type { AuthProvider } from "../modules/auth/index.js";
import { HttpError } from "../lib/errors.js";
export function supabase(url: string, key: string): AuthProvider {
  // Session state must never be shared between requests.
  const auth = () =>
    createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }).auth;
  return {
    async register(input) {
      const { data, error } = await auth().signUp(input);
      if (error) throw new HttpError(400, "Registration failed");
      return !data.session;
    },
    async login(input) {
      const { data, error } = await auth().signInWithPassword(input);
      if (error || !data.session)
        throw new HttpError(401, "Invalid credentials");
      const { access_token, refresh_token } = data.session;
      return { access_token, refresh_token };
    },
    async verify(token) {
      const { data, error } = await auth().getUser(token);
      if (error || !data.user) throw new HttpError(401, "Invalid token");
      return { id: data.user.id, email: data.user.email ?? null };
    },
  };
}
