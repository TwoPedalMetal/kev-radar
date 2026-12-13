// POST /api/jobs: queue a long agent turn (tools, proposals) as a background
// job. Stores the request in Blobs (onlyIfNew), then triggers
// agent-job-background with only {jobId, sig} at Netlify's URL (D32, F4).
// Rate-limit rule 2 of 2 (D35): 20 requests / 60 s per IP. Counters:
// 15 jobs/day, 120 job-minutes/month (D36).
import { requireSuperAdmin } from "../lib/auth.mjs";
import { methodNotAllowed } from "../lib/http.mjs";
import { startJob } from "../lib/work.mjs";

export const config = {
  path: "/api/jobs",
  method: ["POST"],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

export function makeHandler(deps = {}) {
  return async (req, context) => {
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const g = await requireSuperAdmin(req, { context, env: deps.env, createClient: deps.createClient });
    if (!g.ok) return g.response;
    return startJob(req, context, g.user, deps);
  };
}

export default makeHandler();
