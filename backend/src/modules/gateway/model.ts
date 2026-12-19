import type { z } from "zod";
import type { stored } from "./schema.js";
export type Payload = z.infer<typeof stored>;
export type Receipt = {
  channelId: string;
  externalId: string;
  payload: Payload;
};
