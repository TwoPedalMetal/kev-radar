import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSavedStack, validateShape, MAX_VENDORS_BYTES, MAX_ANSWERS_BYTES } from "./saved-stacks-validator.mjs";

test("defaults from the table (empty array and object) pass", () => {
  assert.deepEqual(validateSavedStack({ vendors: [], answers: {} }), []);
});

test("typical small row passes", () => {
  assert.deepEqual(
    validateShape({ vendors: ["fortinet", "microsoft"], answers: { q1: "yes", q2: "not-sure" } }),
    [],
  );
});

test("vendors must be an array, answers an object (jsonb_typeof checks)", () => {
  for (const vendors of [{}, "x", 1, null, undefined]) {
    assert.deepEqual(validateSavedStack({ vendors, answers: {} }), ["vendors must be an array"]);
  }
  for (const answers of [[], "x", 1, null, undefined]) {
    assert.deepEqual(validateSavedStack({ vendors: [], answers }), ["answers must be an object"]);
  }
});

test("size caps are strict less-than, like the CHECKs", () => {
  // JSON.stringify(["aaa..."]) = chars + 4 quotes/brackets
  const fits = ["a".repeat(MAX_VENDORS_BYTES - 5)]; // 16384 - 1 bytes
  const exact = ["a".repeat(MAX_VENDORS_BYTES - 4)]; // exactly 16384 bytes: refused
  assert.deepEqual(validateSavedStack({ vendors: fits, answers: {} }), []);
  assert.deepEqual(validateSavedStack({ vendors: exact, answers: {} }), ["vendors too large"]);
  const big = { k: "a".repeat(MAX_ANSWERS_BYTES) };
  assert.deepEqual(validateSavedStack({ vendors: [], answers: big }), ["answers too large"]);
});

test("size is counted in bytes, not characters", () => {
  const multi = ["é".repeat(MAX_VENDORS_BYTES / 2)]; // 2 bytes each in UTF-8, over the cap
  assert.deepEqual(validateSavedStack({ vendors: multi, answers: {} }), ["vendors too large"]);
});

test("shape check refuses free text and non-strings", () => {
  assert.deepEqual(validateShape({ vendors: [1], answers: {} }), ["vendors must be short strings"]);
  assert.deepEqual(validateShape({ vendors: ["x".repeat(101)], answers: {} }), ["vendors must be short strings"]);
  assert.deepEqual(validateShape({ vendors: [], answers: { q: { nested: 1 } } }), ["answers must be short codes"]);
  assert.deepEqual(validateShape({ vendors: [], answers: { q: "free text ".repeat(10) } }), ["answers must be short codes"]);
});

test("both problems are reported together", () => {
  assert.equal(validateSavedStack({ vendors: null, answers: null }).length, 2);
});
