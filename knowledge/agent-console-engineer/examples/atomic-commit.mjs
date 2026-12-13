// Worked example: commit several files to main in one atomic commit.
// `fetchImpl` is injected so tests can use a fake; production passes globalThis.fetch.

export async function atomicCommit({ owner, repo, token, baseSha, files, message, fetchImpl = fetch }) {
  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2026-03-10",
    "Content-Type": "application/json",
  };
  async function call(method, path, body) {
    const res = await fetchImpl(api + path, { method, headers, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`GitHub ${method} ${path} failed: ${res.status}`);
    return res.json();
  }

  const ref = await call("GET", "/git/ref/heads/main");
  const head = ref.object.sha;
  if (head !== baseSha) throw new Error("main moved since the diff was shown; refresh the proposal");
  const commit = await call("GET", `/git/commits/${head}`);
  const tree = await call("POST", "/git/trees", {
    base_tree: commit.tree.sha,
    tree: files.map((f) => f.delete
      ? { path: f.path, mode: "100644", type: "blob", sha: null }
      : { path: f.path, mode: "100644", type: "blob", content: f.content }),
  });
  const created = await call("POST", "/git/commits", { message, tree: tree.sha, parents: [head] });
  await call("PATCH", "/git/refs/heads/main", { sha: created.sha, force: false });
  return created.sha;
}
