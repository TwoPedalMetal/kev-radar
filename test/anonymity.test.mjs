// The deployed site stays anonymous (CLAUDE.md, "Web projects"): nothing in
// public/ may name the repo owner or carry a personal email address. The
// owner's handle is read from the git remote, so it isn't written anywhere in
// the repo. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const TEXT = /\.(html|js|mjs|css|json|txt|svg|md|webmanifest|xml)$/i;
const PERSONAL_EMAIL = /[\w.+-]+@(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail)\.[a-z.]+/i;

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

function repoOwner() {
  try {
    const url = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }).trim();
    // https://github.com/OWNER/REPO, git@github.com:OWNER/REPO, or a proxy path .../git/OWNER/REPO
    return (url.match(/github\.com[/:]([^/]+)\//i) || url.match(/\/git\/([^/]+)\//) || [])[1] || "";
  } catch {
    return ""; // no git remote (e.g. a downloaded copy): only the email check runs
  }
}

test("served files name no repo owner and carry no personal email", () => {
  const owner = repoOwner().toLowerCase();
  for (const file of walk("public").filter((f) => TEXT.test(f))) {
    const text = readFileSync(file, "utf8");
    if (owner) assert.ok(!text.toLowerCase().includes(owner), `${file} contains the repo owner's GitHub handle`);
    assert.doesNotMatch(text, PERSONAL_EMAIL, `${file} contains a personal email address`);
  }
});
