import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBearer, checkAgentsAccess, guard } from "./auth-check.mjs";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const TOKEN = "aaa.bbb.ccc";
const HEADER = `Bearer ${TOKEN}`;
const google = { provider: "google" };
const email = { provider: "email" };
const userWith = (identities, id = ADMIN) => ({ id, identities, app_metadata: { provider: "google" } });
const fakeGetUser = (user) => async () => ({ data: { user }, error: null });
const run = (over = {}) =>
  guard({
    authorization: HEADER,
    getUser: fakeGetUser(userWith([google])),
    readRole: async () => "super_admin",
    superAdminUserId: ADMIN,
    ...over,
  });

test("happy path: super_admin, right id, exactly one google identity", async () => {
  assert.deepEqual(await run(), { ok: true, status: 200, userId: ADMIN });
});

test("missing env var -> 503, before anything else", async () => {
  for (const v of [undefined, ""]) {
    assert.equal((await run({ superAdminUserId: v, authorization: undefined })).status, 503);
  }
});

test("SUPER_ADMIN_USER_ID must be a lowercase UUID, else 503", async () => {
  for (const v of ["abc", "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", ` ${ADMIN}`, `${ADMIN}\n`, "11111111111111111111111111111111", 5, {}]) {
    assert.equal((await run({ superAdminUserId: v })).status, 503, String(v));
    assert.equal(checkAgentsAccess({ user: userWith([google]), role: "super_admin", superAdminUserId: v }).status, 503);
  }
});

test("missing token -> 401", async () => {
  assert.equal((await run({ authorization: undefined })).status, 401);
});

test("bad bearer shape -> 401 (and getUser is not called)", async () => {
  let called = false;
  const getUser = async () => { called = true; return { data: { user: userWith([google]) }, error: null }; };
  for (const h of ["", "Bearer", "Bearer ", "bearer aaa.bbb.ccc", "Basic aaa.bbb.ccc", `Bearer ${TOKEN} extra`,
    "Bearer abc", "Bearer a.b", "Bearer a.b.c.d", "Bearer a b.c.d", " Bearer aaa.bbb.ccc", "Bearer aaa.bbb.ccc\n"]) {
    assert.equal((await run({ authorization: h, getUser })).status, 401, JSON.stringify(h));
  }
  assert.equal(called, false);
  assert.equal(parseBearer(HEADER), TOKEN);
  assert.equal(parseBearer(42), null);
});

test("getUser returns an error -> 401 with one generic code", async () => {
  const getUser = async () => ({ data: { user: null }, error: { status: 401, message: "JWT expired" } });
  assert.deepEqual(await run({ getUser }), { ok: false, status: 401, code: "unauthenticated" });
});

test("getUser returns no user and no error -> 401", async () => {
  assert.equal((await run({ getUser: async () => ({ data: { user: null }, error: null }) })).status, 401);
  assert.equal((await run({ getUser: async () => undefined })).status, 401);
});

test("getUser error with status 0, missing, non-numeric, 408/429 or 5xx -> 503; 400/401/403/404 -> 401", async () => {
  const withErr = (error) => async () => ({ data: { user: null }, error });
  for (const error of [{ status: 0 }, {}, { message: "fetch failed" }, { status: "500" }, { status: 502 }, { status: 408 }, { status: 429 }]) {
    assert.equal((await run({ getUser: withErr(error) })).status, 503, JSON.stringify(error));
  }
  for (const status of [400, 401, 403, 404]) {
    assert.equal((await run({ getUser: withErr({ status }) })).status, 401, String(status));
  }
});

test("a role lookup that returns { error } is 503, not 'no row' 403", async () => {
  assert.equal((await run({ readRole: async () => ({ data: null, error: { message: "db down" } }) })).status, 503);
  // { data, error: null } shapes are read normally
  assert.equal((await run({ readRole: async () => ({ data: { role: "super_admin" }, error: null }) })).status, 200);
  assert.equal((await run({ readRole: async () => ({ data: null, error: null }) })).status, 403);
});

test("Supabase unreachable or 5xx -> 503, never allowed", async () => {
  assert.equal((await run({ getUser: async () => { throw new Error("ECONNRESET"); } })).status, 503);
  assert.equal((await run({ getUser: async () => ({ data: {}, error: { status: 503 } }) })).status, 503);
  assert.equal((await run({ readRole: async () => { throw new Error("db down"); } })).status, 503);
});

test("role user, missing role or odd role -> 403", async () => {
  for (const role of ["user", null, undefined, "", "admin", "SUPER_ADMIN"]) {
    assert.equal((await run({ readRole: async () => role })).status, 403, String(role));
  }
});

test("wrong user id with role super_admin -> 403", async () => {
  const other = userWith([google], "22222222-2222-4222-8222-222222222222");
  assert.equal((await run({ getUser: fakeGetUser(other) })).status, 403);
});

test("two identities (google + email) -> 403 even though app_metadata.provider is google", async () => {
  const r = await run({ getUser: fakeGetUser(userWith([google, email])) });
  assert.equal(r.status, 403);
});

test("one email identity -> 403", async () => {
  assert.equal((await run({ getUser: fakeGetUser(userWith([email])) })).status, 403);
});

test("identities missing, empty or malformed -> 403 (fail closed)", () => {
  for (const identities of [undefined, null, [], {}, "google", [{}], [null], [{ provider: "Google" }]]) {
    const r = checkAgentsAccess({ user: userWith(identities), role: "super_admin", superAdminUserId: ADMIN });
    assert.equal(r.status, 403, JSON.stringify(identities));
  }
});

test("checkAgentsAccess is pure and checks env first", () => {
  assert.equal(checkAgentsAccess({ user: userWith([google]), role: "super_admin" }).status, 503);
  assert.equal(checkAgentsAccess({ user: null, role: "super_admin", superAdminUserId: ADMIN }).status, 401);
});
