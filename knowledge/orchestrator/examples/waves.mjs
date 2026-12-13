// Worked example: turn a task list with dependencies into waves.
// Everything in one wave can run in parallel; a wave starts when all its inputs are done.
export function planWaves(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) for (const d of t.needs) if (!byId.has(d)) throw new Error(`${t.id} needs unknown ${d}`);
  const done = new Set();
  const waves = [];
  while (done.size < tasks.length) {
    const ready = tasks.filter((t) => !done.has(t.id) && t.needs.every((d) => done.has(d)));
    if (ready.length === 0) throw new Error("dependency cycle");
    waves.push(ready.map((t) => t.id));
    ready.forEach((t) => done.add(t.id));
  }
  return waves;
}
