import { test, expect } from "vitest";
import { score } from "../../src/modules/instant-reply/index.js";
import { hours, open } from "../../src/lib/hours.js";
test("qualification and tenant local hours", () => {
  expect(score("book", 2, 2)).toBe(100);
  expect(
    open(
      new Date("2026-01-05T04:30Z"),
      hours.parse({ timezone: "Asia/Kolkata" }),
    ),
  ).toBe(true);
});
