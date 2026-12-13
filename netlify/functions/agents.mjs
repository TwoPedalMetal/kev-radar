// GET /api/agents: the agent team (name, model, role, personality, skills,
// knowledge files) read from the bundled .claude/agents and knowledge/.
// No rate-limit rule (D35): the guard and the 503/401/403 order protect it.
import { requireSuperAdmin } from "../lib/auth.mjs";
import { methodNotAllowed } from "../lib/http.mjs";
import { listAgents } from "../lib/work.mjs";

export const config = { path: "/api/agents", method: ["GET"] };

export function makeHandler(deps = {}) {
  return async (req, context) => {
    if (req.method !== "GET") return methodNotAllowed(["GET"]);
    const g = await requireSuperAdmin(req, { context, env: deps.env, createClient: deps.createClient });
    if (!g.ok) return g.response;
    return listAgents(req, context, deps);
  };
}

export default makeHandler();
