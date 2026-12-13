// Worked example: the guard every KEV Radar function runs first.
// Production only, required secrets present, otherwise a clear error and no work done.
// `getEnv` is injected so tests don't need the Netlify runtime; production passes
// (name) => Netlify.env.get(name).

export const REQUIRED = ["ANTHROPIC_API_KEY", "SUPABASE_URL"];

export function makeHandler({ getEnv, work }) {
  return async function handler(req, context) {
    if (context?.deploy?.context !== "production") {
      return Response.json({ error: "Disabled outside production" }, { status: 403 });
    }
    const missing = REQUIRED.filter((n) => !getEnv(n));
    if (missing.length) {
      // Name the variables in the log, not in the response.
      console.error(`missing env: ${missing.join(", ")}`);
      return Response.json({ error: "Server not configured" }, { status: 503 });
    }
    if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    return work(req, context);
  };
}
