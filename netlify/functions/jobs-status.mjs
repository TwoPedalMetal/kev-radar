// GET /api/jobs/:id: poll a background job (strong read). A finished
// result is returned once and then deleted. No rate-limit rule (D35).
import { requireSuperAdmin } from "../lib/auth.mjs";
import { methodNotAllowed } from "../lib/http.mjs";
import { jobStatus } from "../lib/work.mjs";

export const config = { path: "/api/jobs/:id", method: ["GET"] };

export function makeHandler(deps = {}) {
  return async (req, context) => {
    if (req.method !== "GET") return methodNotAllowed(["GET"]);
    const g = await requireSuperAdmin(req, { context, env: deps.env, createClient: deps.createClient });
    if (!g.ok) return g.response;
    return jobStatus(req, context, deps);
  };
}

export default makeHandler();
