// POST /api/approve {proposalId}: commit a stored proposal to main as one
// atomic Git Database API commit (force: false, stored base SHA), after the
// guard's fresh getUser + role check, the path policy and the Approve cap
// (12 in total, D46). The browser sends only the id, never content.
import { requireSuperAdmin } from "../lib/auth.mjs";
import { methodNotAllowed } from "../lib/http.mjs";
import { approve } from "../lib/work.mjs";

export const config = { path: "/api/approve", method: ["POST"] };

export function makeHandler(deps = {}) {
  return async (req, context) => {
    const t0 = Date.now(); // the time budget starts before the guard
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const g = await requireSuperAdmin(req, { context, env: deps.env, createClient: deps.createClient });
    if (!g.ok) return g.response;
    return approve(req, context, deps, t0);
  };
}

export default makeHandler();
