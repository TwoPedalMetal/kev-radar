// Background function (15 min max; the caller gets 202 at once). No user
// token reaches it: it runs only for a job that jobs-start stored and signed
// (D32, F1). Every check below runs before any write or Claude call, and any
// failure exits with no side effects:
//   POST -> production context -> env vars -> body <= 1 KB -> jobId format
//   -> strong read of the job -> HMAC-SHA256(JOB_TRIGGER_SECRET,
//   jobId + "." + createdAt) compared with timingSafeEqual.
// processJob then requires "queued" and < 5 min old, claims the job with
// onlyIfMatch (a retry of a running job is marked failed, never re-run) and
// enforces the 10-minute deadline (D36).
// No config.path: jobs-start calls /.netlify/functions/agent-job-background.
import { createHmac, timingSafeEqual } from "node:crypto";
import { jobRunReady, triggerSecret } from "../lib/env.mjs";
import { isId } from "../lib/http.mjs";
import { keys, openStore } from "../lib/store.mjs";
import { processJob, SIG_RE } from "../lib/jobs.mjs";
import { MAX_TRIGGER_BYTES } from "../lib/limits.mjs";

const done = (status) => new Response(null, { status });

export function makeHandler(deps = {}) {
  return async (req, context) => {
    if (req.method !== "POST") return done(405);
    if (context?.deploy?.context !== "production") return done(503);
    const env = deps.env ?? process.env;
    const secret = triggerSecret({ JOB_TRIGGER_SECRET: env.JOB_TRIGGER_SECRET });
    if (!secret || !jobRunReady(env)) return done(503);

    const declared = Number(req.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_TRIGGER_BYTES) return done(413);
    const text = await req.text();
    if (Buffer.byteLength(text, "utf8") > MAX_TRIGGER_BYTES) return done(413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return done(400);
    }
    const jobId = body?.jobId;
    const sig = body?.sig;
    if (!isId(jobId) || typeof sig !== "string" || !SIG_RE.test(sig)) return done(400);

    const store = await openStore(deps);
    const rec = await store.read(keys.job(jobId));
    if (!rec || typeof rec.data?.createdAt !== "string") return done(404);
    const expected = createHmac("sha256", secret).update(`${jobId}.${rec.data.createdAt}`).digest();
    if (!timingSafeEqual(expected, Buffer.from(sig, "hex"))) return done(403);

    const r = await processJob({ store, jobId, rec, env, deps });
    return done(r.status);
  };
}

export default makeHandler();
