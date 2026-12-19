import { test, expect, beforeAll, afterAll } from "vitest";
import { fixture, owner, other } from "../fixture.js";
let f: Awaited<ReturnType<typeof fixture>>, url: string;
const headers = { authorization: "Bearer " + owner };
const second = { authorization: "Bearer " + other };
beforeAll(async () => {
  f = await fixture();
  const res = await f.app.inject({
    method: "POST",
    url: "/api/v1/tenants",
    headers,
    payload: { name: "A" },
  });
  expect(res.statusCode).toBe(200);
  url = "/api/v1/tenants/" + res.json().id;
}, 30000);
afterAll(async () => f?.app.close());
test("register, login, verify and get profile", async () => {
  const payload = { email: "a@example.com", password: "test1234" };
  for (const route of ["register", "login"])
    expect(
      (
        await f.app.inject({
          method: "POST",
          url: "/api/v1/auth/" + route,
          payload,
        })
      ).statusCode,
    ).toBe(200);
  const me = "/api/v1/auth/me";
  expect((await f.app.inject({ url: me, headers })).json().id).toBe(owner);
  expect(
    (await f.app.inject({ url: me, headers: { authorization: "Bearer bad" } }))
      .statusCode,
  ).toBe(401);
  expect((await f.app.inject(me)).statusCode).toBe(401);
});
test("unrelated user cannot read or mutate tenant through API or RLS", async () => {
  expect((await f.app.inject({ url, headers: second })).statusCode).toBe(403);
  expect(
    (
      await f.app.inject({
        method: "PATCH",
        url: url + "/settings",
        payload: { x: 1 },
        headers: second,
      })
    ).statusCode,
  ).toBe(403);
  await f.db.exec("set role authenticated");
  try {
    expect((await f.db.query("select * from tenants")).rows).toEqual([]);
  } finally {
    await f.db.exec("reset role");
  }
});
test("flags default off, owner toggles, staff cannot change settings or flags", async () => {
  const flag = url + "/features/auto_book";
  const read = async () =>
    (await f.app.inject({ url, headers })).json().features.auto_book;
  expect(await read()).toBe(false);
  for (const enabled of [true, false]) {
    await f.app.inject({
      url: flag,
      method: "PUT",
      headers,
      payload: { enabled },
    });
    expect(await read()).toBe(enabled);
  }
  await f.auth.profile({ id: other, email: null });
  await f.db.query(
    "insert into tenant_members(tenant_id,user_id,role) select id,$1,'staff' from tenants",
    [other],
  );
  expect(
    (
      await f.app.inject({
        url: flag,
        method: "PUT",
        headers: second,
        payload: { enabled: true },
      })
    ).statusCode,
  ).toBe(403);
  const patch = {
    method: "PATCH" as const,
    url: url + "/settings",
    headers: second,
    payload: { timezone: "UTC" },
  };
  expect((await f.app.inject(patch)).statusCode).toBe(403);
  await f.db.query(
    "update tenant_members set role='manager' where user_id=$1",
    [other],
  );
  expect((await f.app.inject(patch)).json().settings.timezone).toBe("UTC");
});
