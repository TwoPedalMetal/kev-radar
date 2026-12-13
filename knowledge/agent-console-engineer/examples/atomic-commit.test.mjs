import { test } from "node:test";
import assert from "node:assert/strict";
import { atomicCommit } from "./atomic-commit.mjs";

function fakeGitHub({ head = "c1", failRef = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const path = url.replace("https://api.github.com/repos/o/r", "");
    calls.push({ method: init.method, path, body: init.body && JSON.parse(init.body), headers: init.headers });
    const reply = (status, json) => ({ ok: status < 300, status, json: async () => json });
    if (init.method === "GET" && path === "/git/ref/heads/main") return reply(200, { object: { sha: head } });
    if (init.method === "GET" && path === `/git/commits/${head}`) return reply(200, { tree: { sha: "t1" } });
    if (init.method === "POST" && path === "/git/trees") return reply(201, { sha: "t2" });
    if (init.method === "POST" && path === "/git/commits") return reply(201, { sha: "c2" });
    if (init.method === "PATCH" && path === "/git/refs/heads/main") return failRef ? reply(422, {}) : reply(200, {});
    return reply(404, {});
  };
  return { calls, fetchImpl };
}

const args = { owner: "o", repo: "r", token: "test-token", baseSha: "c1", message: "Approve proposal p1",
  files: [{ path: "public/a.html", content: "<p>a</p>" }, { path: "docs/old.md", delete: true }] };

test("makes the five calls in order and returns the new commit", async () => {
  const gh = fakeGitHub();
  assert.equal(await atomicCommit({ ...args, fetchImpl: gh.fetchImpl }), "c2");
  assert.deepEqual(gh.calls.map((c) => `${c.method} ${c.path}`), [
    "GET /git/ref/heads/main", "GET /git/commits/c1", "POST /git/trees", "POST /git/commits", "PATCH /git/refs/heads/main"]);
  assert.equal(gh.calls[2].body.base_tree, "t1");
  assert.equal(gh.calls[2].body.tree[1].sha, null, "delete uses sha null");
  assert.deepEqual(gh.calls[3].body.parents, ["c1"]);
  assert.equal(gh.calls[4].body.force, false);
  assert.equal(gh.calls[0].headers["X-GitHub-Api-Version"], "2026-03-10");
});

test("stops before writing anything if main moved", async () => {
  const gh = fakeGitHub({ head: "c9" });
  await assert.rejects(atomicCommit({ ...args, fetchImpl: gh.fetchImpl }), /main moved/);
  assert.equal(gh.calls.length, 1);
});

test("a rejected ref update surfaces as an error", async () => {
  const gh = fakeGitHub({ failRef: true });
  await assert.rejects(atomicCommit({ ...args, fetchImpl: gh.fetchImpl }), /PATCH .* 422/);
});
