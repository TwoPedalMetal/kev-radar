# Long agent turns: background function + Blobs + polling

Sources (retrieved 2026-12-13): Background functions https://docs.netlify.com/build/functions/background-functions/;
Netlify Blobs https://docs.netlify.com/build/data-and-storage/netlify-blobs/ (cached 2026-12-12);
Functions configuration https://docs.netlify.com/build/functions/configuration/ (cached 2026-12-12). Full notes: docs/02-netlify.md.

1. Browser creates a random job id (crypto.getRandomValues, 128 bits, hex) and POSTs the request to a small start function.
2. Start function checks the super_admin, stores the request in Blobs with `set(key, value, {onlyIfNew: true})`, then calls `/.netlify/functions/agent-turn-background` with only the job id (payload cap 256 KB).
3. Background function (up to 15 min; returns 202 at once) reads the request, calls Claude, writes `{status, result}`.
   Netlify retries a failed background function after 1 and 2 minutes, so check the job state first: never call Claude twice for one job.
4. Browser polls a status function every 2–3 s. Reads use `consistency: "strong"` (default is eventual, up to 60 s).
5. Status function returns the result once and deletes it.

Validate the job id's format (`^[0-9a-f]{32}$`) before any store lookup.
`getStore()` is shared across deploy contexts, which is one more reason previews are off.
