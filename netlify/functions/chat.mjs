// POST /api/chat: one streamed reply from the chosen agent, with its own
// prompt, skills, knowledge and model; our own 25 s deadline (D5).
// Rate-limit rule 1 of 2 (D35): 20 requests / 60 s per IP. Counter: 50/day.
import { requireSuperAdmin } from "../lib/auth.mjs";
import { methodNotAllowed } from "../lib/http.mjs";
import { chat } from "../lib/work.mjs";

export const config = {
  path: "/api/chat",
  method: ["POST"],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

export function makeHandler(deps = {}) {
  return async (req, context) => {
    const t0 = Date.now(); // the time budget starts before the guard
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const g = await requireSuperAdmin(req, { context, env: deps.env, createClient: deps.createClient });
    if (!g.ok) return g.response;
    return chat(req, context, deps, t0);
  };
}

export default makeHandler();
