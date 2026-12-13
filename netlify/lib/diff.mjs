// Line diff computed by our code from stored content (never the model's
// words): the Agents page renders it as text, one line per element.
// Myers' O(ND) algorithm after trimming the common prefix and suffix; if the
// edit distance is very large, fall back to "all removed, all added".

const MAX_D = 4000;

export function splitLines(text) {
  if (text === null || text === undefined || text === "") return [];
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

// Edit script as [{op: " " | "-" | "+", text}].
export function diffLines(a, b) {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  const out = a.slice(0, pre).map((text) => ({ op: " ", text }));
  out.push(...myers(A, B));
  out.push(...a.slice(a.length - suf).map((text) => ({ op: " ", text })));
  return out;
}

function myers(A, B) {
  const n = A.length;
  const m = B.length;
  if (n === 0) return B.map((text) => ({ op: "+", text }));
  if (m === 0) return A.map((text) => ({ op: "-", text }));
  const max = n + m;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  for (let d = 0; d <= Math.min(max, MAX_D); d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, A, B, off);
    }
  }
  return [...A.map((text) => ({ op: "-", text })), ...B.map((text) => ({ op: "+", text }))];
}

function backtrack(trace, A, B, off) {
  const out = [];
  let x = A.length;
  let y = B.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? k + 1 : k - 1;
    const prevX = v[off + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      out.push({ op: " ", text: A[--x] });
      y--;
    }
    if (d > 0) {
      if (x === prevX) out.push({ op: "+", text: B[--y] });
      else out.push({ op: "-", text: A[--x] });
    }
  }
  return out.reverse();
}

// Groups the edit script into hunks with `context` unchanged lines around
// each change. Line numbers are 1-based. Unchanged runs collapse to a gap.
export function hunks(before, after, context = 3) {
  const script = diffLines(splitLines(before), splitLines(after));
  const changed = script.map((l, i) => (l.op !== " " ? i : -1)).filter((i) => i >= 0);
  if (changed.length === 0) return [];
  const keep = new Uint8Array(script.length);
  for (const i of changed) for (let j = Math.max(0, i - context); j <= Math.min(script.length - 1, i + context); j++) keep[j] = 1;
  const out = [];
  let cur = null;
  let oldNo = 0;
  let newNo = 0;
  script.forEach((l, i) => {
    if (l.op !== "+") oldNo++;
    if (l.op !== "-") newNo++;
    if (!keep[i]) {
      cur = null;
      return;
    }
    if (!cur) {
      cur = { oldStart: l.op === "+" ? oldNo + 1 : oldNo, newStart: l.op === "-" ? newNo + 1 : newNo, lines: [] };
      out.push(cur);
    }
    cur.lines.push({ op: l.op, text: l.text });
  });
  return out;
}
