// GitHub REST calls for the Agents page (docs/04): read files at a fixed
// commit for the agents' tools, and the Approve commit with the Git Database
// API (one atomic commit, force: false). `fetchImpl` is injected in tests.
import { GITHUB_TIMEOUT_MS } from "./limits.mjs";

const REPO_RE = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/;
// Fine-grained PATs only (D37: this repo, Contents only, expiring). A
// classic token (ghp_...) can't be scoped that way, so it fails closed.
const TOKEN_RE = /^github_pat_[A-Za-z0-9_]{20,255}$/;
export const SHA_RE = /^[0-9a-f]{40}$/;

// GITHUB_REPO is "owner/name" (D44); the owner never appears in code.
export function readGitHubConfig(env) {
  const m = REPO_RE.exec(env?.GITHUB_REPO ?? "");
  const token = env?.GITHUB_TOKEN;
  if (!m || m[2] === "." || m[2] === ".." || typeof token !== "string" || !TOKEN_RE.test(token)) return null;
  return { owner: m[1], repo: m[2], token };
}

export class GitHubError extends Error {
  constructor(status, where) {
    super(`GitHub ${where} failed: ${status}`);
    this.name = "GitHubError";
    this.status = status;
  }
}

// Commit message from stored proposal text: one line of summary, no control
// characters, and no tokens that would skip CI or the Netlify deploy
// ([skip ci], [ci skip], [skip netlify], [no ci], skip-checks: true ...).
const SKIP_RE = /\[\s*(?:skip|no)[\s_-]*(?:ci|netlify|actions|checks)\s*\]|\[\s*(?:ci|netlify|actions)[\s_-]*skip\s*\]|skip-checks\s*:\s*\w+/gi;
export function cleanCommitText(text, max) {
  let s = String(text ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ");
  let prev;
  do {
    prev = s;
    s = s.replace(SKIP_RE, "");
  } while (s !== prev);
  return s.replace(/\s+/g, " ").trim().slice(0, max);
}

// `deadline` (epoch ms) is one budget shared by every call of a client:
// Approve passes request start + ~20 s, so it ends inside the function limit.
export function makeGitHub({ owner, repo, token }, { fetchImpl = fetch, timeoutMs = GITHUB_TIMEOUT_MS, deadline = Infinity, now = Date.now } = {}) {
  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2026-03-10",
    "Content-Type": "application/json",
    "User-Agent": "kev-radar-agents",
  };
  async function call(method, path, body, { allow404 = false } = {}) {
    const where = `${method} ${path.split("?")[0]}`;
    const left = Math.min(timeoutMs, deadline - now());
    if (left <= 0) throw new GitHubError(0, `${where} (deadline)`);
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), left);
    let res;
    try {
      res = await fetchImpl(api + path, { method, headers, body: body && JSON.stringify(body), signal: ac.signal });
    } catch {
      throw new GitHubError(0, where);
    } finally {
      clearTimeout(t);
    }
    if (allow404 && res.status === 404) return null;
    if (!res.ok) throw new GitHubError(res.status, where);
    return res.json();
  }
  const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

  const gh = {
    async headSha() {
      const ref = await call("GET", "/git/ref/heads/main");
      const sha = ref?.object?.sha;
      if (!SHA_RE.test(sha ?? "")) throw new GitHubError(502, "ref");
      return sha;
    },
    // Text content of one file at a commit, or null if it doesn't exist.
    // { tooLarge: true } past maxBytes; { binary: true } for non-UTF-8 data.
    async readFile(path, sha, maxBytes) {
      const r = await call("GET", `/contents/${enc(path)}?ref=${sha}`, undefined, { allow404: true });
      if (r === null) return null;
      if (Array.isArray(r) || r.type !== "file") return { notFile: true };
      if (typeof r.size === "number" && r.size > maxBytes) return { tooLarge: true, size: r.size };
      if (r.encoding !== "base64" || typeof r.content !== "string") return { tooLarge: true, size: r.size };
      const buf = Buffer.from(r.content, "base64");
      if (buf.length > maxBytes) return { tooLarge: true, size: buf.length };
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
      } catch {
        return { binary: true };
      }
      if (text.includes("\u0000")) return { binary: true };
      return { text };
    },
    // Every blob path at a commit (recursive tree).
    async listAll(sha) {
      const commit = await call("GET", `/git/commits/${sha}`);
      const tree = await call("GET", `/git/trees/${commit.tree.sha}?recursive=1`);
      return (tree.tree ?? []).filter((e) => e.type === "blob").map((e) => e.path);
    },
    // Approve: one atomic commit on top of baseSha. Throws { status: 409 }
    // if main moved (before writing anything, or at the ref update).
    // onCreated(sha) runs after the commit object exists and before the ref
    // update, so an interrupted Approve can be recovered later.
    async commit({ baseSha, files, message, onCreated = async () => {} }) {
      const head = await gh.headSha();
      if (head !== baseSha) throw new GitHubError(409, "base moved");
      const commit = await call("GET", `/git/commits/${head}`);
      const tree = await call("POST", "/git/trees", {
        base_tree: commit.tree.sha,
        tree: files.map((f) =>
          f.action === "delete"
            ? { path: f.path, mode: "100644", type: "blob", sha: null }
            : { path: f.path, mode: "100644", type: "blob", content: f.content },
        ),
      });
      const created = await call("POST", "/git/commits", { message, tree: tree.sha, parents: [head] });
      if (!SHA_RE.test(created?.sha ?? "")) throw new GitHubError(502, "commit");
      const url = typeof created.html_url === "string" ? created.html_url : null;
      await onCreated(created.sha);
      try {
        await call("PATCH", "/git/refs/heads/main", { sha: created.sha, force: false });
      } catch (e) {
        // 422: not a fast-forward, i.e. main moved after we read it.
        if (e.status === 422 || e.status === 409) throw new GitHubError(409, "base moved");
        // Timeout or 5xx: the update may still have happened. Look once.
        let now;
        try {
          now = await gh.headSha();
        } catch {
          throw e;
        }
        if (now === created.sha) return { sha: created.sha, url };
        // Still at the base: the update certainly didn't happen.
        if (now === baseSha) e.notApplied = true;
        throw e;
      }
      return { sha: created.sha, url };
    },
  };
  return gh;
}
