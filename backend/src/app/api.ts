import { environment } from "../config/env.js";
import { container } from "./container.js";
import { server } from "./server.js";
const env = environment();
const app = server(env, container(env));
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => void app.close());
await app.listen({ host: env.HOST, port: env.PORT });
