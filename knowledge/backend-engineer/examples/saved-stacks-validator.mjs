// Mirrors the CHECK constraints on public.saved_stacks (docs/08 § 5, D44 R6):
//   check (pg_column_size(vendors) < 16384 and pg_column_size(answers) < 65536)
//   check (jsonb_typeof(vendors) = 'array' and jsonb_typeof(answers) = 'object')
// pg_column_size on jsonb is close to the JSON text length but not identical
// (jsonb is a binary format, possibly compressed), so this is an approximation
// for the browser to refuse early. The database CHECK is the real control.
export const MAX_VENDORS_BYTES = 16384;
export const MAX_ANSWERS_BYTES = 65536;

const bytes = (v) => new TextEncoder().encode(JSON.stringify(v)).length;
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Returns a list of problems; an empty list means the row would likely pass.
export function validateSavedStack({ vendors, answers }) {
  const problems = [];
  if (!Array.isArray(vendors)) problems.push("vendors must be an array");
  else if (bytes(vendors) >= MAX_VENDORS_BYTES) problems.push("vendors too large");
  if (!isPlainObject(answers)) problems.push("answers must be an object");
  else if (bytes(answers) >= MAX_ANSWERS_BYTES) problems.push("answers too large");
  return problems;
}

// Stored data is names and answer codes only: no free text (docs/08 § 5).
// Strings must be short; vendor entries are strings, answer values are strings.
export function validateShape({ vendors, answers }) {
  const problems = validateSavedStack({ vendors, answers });
  if (Array.isArray(vendors) && vendors.some((v) => typeof v !== "string" || v.length > 100)) {
    problems.push("vendors must be short strings");
  }
  if (isPlainObject(answers) && Object.values(answers).some((v) => typeof v !== "string" || v.length > 40)) {
    problems.push("answers must be short codes");
  }
  return problems;
}
