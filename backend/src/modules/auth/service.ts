import type { AuthProvider, Credentials, User } from "./model.js";
import type { profiles } from "./repository.js";
export function authentication(
  provider: AuthProvider,
  save: ReturnType<typeof profiles>,
) {
  return {
    register: async (input: Credentials) => ({
      confirmationRequired: await provider.register(input),
    }),
    login: async (input: Credentials) => {
      const session = await provider.login(input);
      await save(await provider.verify(session.access_token));
      return session;
    },
    verify: (token: string) => provider.verify(token),
    profile: (user: User) => save(user),
  };
}
export type Auth = ReturnType<typeof authentication>;
