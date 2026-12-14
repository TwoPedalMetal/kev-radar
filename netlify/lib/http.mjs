// Small response and request helpers shared by the Agents-page functions.

const BASE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...extra } });
}

// One fixed message per error code; never echo input back.
export const err = (status, code, message) => json(status, { error: message, code });

export const methodNotAllowed = (allowed) =>
  json(405, { error: "Method not allowed.", code: "method" }, { allow: allowed.join(", ") });
export const notFound = () => err(404, "not_found", "Not found.");
export const badRequest = (msg = "Bad request.") => err(400, "bad_request", msg);
export const unavailable = (code = "unavailable", msg = "Service unavailable.") => err(503, code, msg);

export class InputError extends Error {}

// Reads a JSON object body with a byte cap. Throws InputError on anything else.
export async function readJsonBody(req, maxBytes) {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new InputError("too large");
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) throw new InputError("content type");
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new InputError("too large");
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new InputError("not json");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InputError("not an object");
  return value;
}

export const ID_RE = /^[0-9a-f]{32}$/; // 128-bit random ids (jobs, proposals)
export const isId = (v) => typeof v === "string" && ID_RE.test(v);
