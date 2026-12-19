import { test, expect } from "vitest";
import { decision } from "../../src/modules/conversation/index.js";
test("reject arbitrary text, invented prices, cross tenant fields and booking claims", () => {
  for (const bad of [
    { text: "Booked for $1" },
    {
      answer: 0,
      calls: [{ name: "save_lead_fields", args: { tenantId: "foreign" } }],
    },
    {
      answer: 1,
      calls: [{ name: "update_lead_stage", args: { stage: "BOOKED" } }],
    },
  ])
    expect(decision.safeParse(bad).success).toBe(false);
});
