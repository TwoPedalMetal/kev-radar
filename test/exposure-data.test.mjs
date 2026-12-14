// Checks the published Tier 2 exposure question files
// (public/data/exposure/tier2/*.json, docs/08 § 3, D56) with the same
// validator and loader rules the browser uses (kev.mjs parseTier2,
// exposure.mjs vendorSlug), plus the authoring rules from the skill
// vulnerability-exposure-analysis.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseTier2 } from "../public/js/kev.mjs";
import { vendorSlug, MAX_TIER2_BYTES, MAX_MANIFEST_BYTES } from "../public/js/exposure.mjs";

const dir = new URL("../public/data/exposure/tier2/", import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json").sort();
const read = (f) => fs.readFileSync(new URL(f, dir), "utf8");

// saved_stacks stores answers keyed by question id (P17 CHECK constraint).
const ANSWER_KEY_RE = /^[a-z0-9_-]{1,64}$/;
const BANNED = ["not affected", "you are safe", "no risk", "is safe", "are safe", "not vulnerable", "unaffected"];

test("there are Tier 2 files", () => {
  assert.ok(files.length > 0);
});

test("manifest lists exactly the vendor files", () => {
  const text = read("index.json");
  assert.ok(text.length <= MAX_MANIFEST_BYTES);
  const manifest = JSON.parse(text);
  assert.deepEqual(Object.keys(manifest), ["slugs"]);
  assert.deepEqual([...manifest.slugs].sort(), files.map((f) => f.replace(/\.json$/, "")));
  assert.equal(new Set(manifest.slugs).size, manifest.slugs.length, "no duplicate slugs");
});

const allIds = new Set();
for (const f of files) {
  test(`${f} passes parseTier2 with nothing dropped`, () => {
    const text = read(f);
    assert.ok(text.length <= MAX_TIER2_BYTES, "under the loader's size cap");
    const raw = JSON.parse(text);
    const parsed = parseTier2(raw);
    assert.deepEqual(parsed.errors, []);
    assert.equal(parsed.questions.length, raw.questions.length);
    assert.ok(parsed.questions.length > 0);
    assert.match(parsed.reviewed ?? "", /^\d{4}-\d{2}-\d{2}$/, "reviewed date");
    assert.equal(vendorSlug(parsed.vendor), f.replace(/\.json$/, ""), "vendor slugs to file name");
    for (const q of raw.questions) {
      assert.equal(parsed.questions.find((p) => p.id === q.id).sources.length, q.sources.length,
        `${q.id}: every source survives the https filter`);
    }
  });

  test(`${f} follows the authoring rules`, () => {
    const raw = JSON.parse(read(f));
    for (const q of raw.questions) {
      assert.match(q.id, ANSWER_KEY_RE, `${q.id}: id fits saved_stacks answer keys`);
      assert.ok(!allIds.has(q.id), `${q.id}: id unique across files`);
      allIds.add(q.id);
      assert.ok(q.id.startsWith(`${vendorSlug(raw.vendor)}-`), `${q.id}: prefixed with vendor slug`);
      assert.ok(q.text.endsWith("?"), `${q.id}: a yes/no question`);
      assert.ok(q.text.length <= 200, `${q.id}: text short enough for a phone`);
      assert.ok(typeof q.help === "string" && q.help.length > 0 && q.help.length <= 300, `${q.id}: help present and short`);
      assert.equal(new Set(q.setsAsideWhenNo).size, q.setsAsideWhenNo.length, `${q.id}: no duplicate CVEs`);
      for (const s of q.sources) assert.equal(new URL(s).protocol, "https:");
    }
    const lower = JSON.stringify(raw).toLowerCase();
    for (const b of BANNED) assert.ok(!lower.includes(b), `${f}: banned safety wording "${b}"`);
  });
}

// CVE-2026-142748 (.NET Framework RCE): MSRC's Security Update Guide (read via
// api.msrc.microsoft.com on 2026-12-13) lists every supported .NET Framework
// 3.5-4.8.1 install on Windows and says the impact is NOT limited to ASP.NET
// applications (any app using the ASP.NET runtime compilation pipeline). No
// yes/no question a small business can answer reliably narrows that, so no
// Tier 2 question may set this CVE aside; Tier 1 (runs Windows) covers it.
test("no Tier 2 question sets aside CVE-2026-142748", () => {
  const ms = JSON.parse(read("microsoft.json"));
  for (const q of ms.questions) {
    assert.ok(!q.setsAsideWhenNo.includes("CVE-2026-142748"), `${q.id} must not set aside CVE-2026-142748`);
  }
});
