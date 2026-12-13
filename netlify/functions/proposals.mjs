// GET /api/proposals/:id: a stored proposal with its server-computed diff
// and the Approve counter. DELETE: reject it (nothing is changed).
import { requireSuperAdmin } from "../lib/auth.mjs";
import { methodNotAllowed } from "../lib/http.mjs";
import { proposal } from "../lib/work.mjs";

export const config = { path: "/api/proposals/:id", method: ["GET", "DELETE"] };

export function makeHandler(deps = {}) {
  return async (req, context) => {
    const t0 = Date.now(); // the time budget starts before the guard
    if (req.method !== "GET" && req.method !== "DELETE") return methodNotAllowed(["GET", "DELETE"]);
    const g = await requireSuperAdmin(req, { context, env: deps.env, createClient: deps.createClient });
    if (!g.ok) return g.response;
    return proposal(req, context, deps, t0);
  };
}

export default makeHandler();
