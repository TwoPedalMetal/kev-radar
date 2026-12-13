# 08 — Exposure checklist and saved vendor lists (feature design)

Decided 2026-12-13 (D15). A design note, not research; it builds on docs
01, 02 and 05. **[UNVERIFIED]** marks assumptions to confirm in step 8 or
when building.

## 1. What it does

A user picks vendors, then KEV Radar walks them through short yes/no
questions about their environment. A "No" sets aside every KEV entry that
needs that technology or setting, so the review list shrinks to what may
really apply. Signed-in users get their vendor list and answers saved.

Example: a Fortinet customer answers "Do you use FortiOS SSL-VPN?" → No.
Every Fortinet KEV entry whose exploitation needs SSL-VPN moves to "Set aside
by your answers", with the question that set it aside.

## 2. The rule that keeps cost flat

**Visitors never cause Claude API calls, Netlify function runs or
deploys.** The checklist runs entirely in the browser from static data;
saved lists go from the browser straight to Supabase. Only the admin spends
tokens and deploy credits, and only when publishing new questions.

| Who | Action | Claude tokens | Netlify credits |
|---|---|---|---|
| Any visitor | Pick vendors, answer questions, see results | 0 | Bandwidth only |
| Signed-in user | Save/load vendor list and answers | 0 | 0 (browser ↔ Supabase) |
| Admin (super_admin) | Ask the vulnerability analyst to write questions for a batch of CVEs | Yes (workspace limit applies) | 0 |
| Admin | Approve a batch of question files | 0 | 15 per batch (one deploy) |

## 3. Two tiers of questions

**Tier 1: product questions (free, full coverage).** Generated in the
browser from the feed itself: for each picked vendor, "Do you use
<product>?" for each of its KEV products (with aliases, e.g. the Chromium
products under one "Google Chrome or other Chromium browsers" question). A
"No" sets aside every entry for that product. This covers all 1,826
entries with no authoring at all.

**Tier 2: condition questions (authored, partial coverage).** Static files
`public/data/exposure/<vendor>.json` written by the vulnerability analyst
(skill `vulnerability-exposure-analysis`), reviewed by the security
engineer, and published through Approve in batches. Proposed format:

```json
{
  "vendor": "Fortinet",
  "reviewed": "2026-12-20",
  "questions": [
    {
      "id": "fortinet-fortios-sslvpn",
      "text": "Is the SSL-VPN (web or tunnel mode) enabled on any FortiGate?",
      "help": "Check System > Feature Visibility or the VPN > SSL-VPN settings page.",
      "setsAsideWhenNo": ["CVE-YYYY-NNNNN"],
      "sources": ["https://… vendor advisory", "https://nvd.nist.gov/vuln/detail/CVE-…"]
    }
  ]
}
```

(`CVE-YYYY-NNNNN` is a placeholder.) Coverage order: CVEs with known
ransomware use, then those added in the last 12 months, then the vendors you
pick (D56). One batch = one vendor or a handful, one Approve, one deploy.

## 4. Answer rules (safety)

- Answers are **Yes / No / Not sure**. Only **No** sets an entry aside;
  **Not sure** and unanswered keep it on the list.
- Set-aside entries stay visible in a collapsed section with the answer that
  set them aside. Nothing is deleted, and nothing is called "not affected" or
  "safe" (vulnerability-exposure-analysis rule).
- New KEV entries for a product you answered **Yes** or **Not sure** to
  appear as "new since your last review".
- Tier 2 files are validated in the browser (schema, CVE id format, ids
  unique); text is rendered with `textContent`; `sources` are `https:` only.

## 5. Saved vendor lists (Supabase)

- **Anonymous visitors:** `localStorage` only, as before.
- **Signed-in users:** one row per user in a new table, written by the
  browser with the publishable key and protected by RLS (doc 05):

```sql
create table public.saved_stacks (
  user_id uuid primary key references auth.users on delete cascade,  -- per-user row cap: one row per user (D44)
  vendors jsonb not null default '[]',
  answers jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  check (pg_column_size(vendors) < 16384 and pg_column_size(answers) < 65536),  -- size caps (D44)
  check (jsonb_typeof(vendors) = 'array' and jsonb_typeof(answers) = 'object')
);
alter table public.saved_stacks enable row level security;
create policy "own row: select" on public.saved_stacks for select to authenticated using ((select auth.uid()) = user_id);
create policy "own row: insert" on public.saved_stacks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own row: update" on public.saved_stacks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own row: delete" on public.saved_stacks for delete to authenticated using ((select auth.uid()) = user_id);
```

  No policy lets the admin read other users' rows. This was the sketch; the
  real table is `supabase/migrations/20261213000300_saved_stacks.sql`
  (step 11), which also revokes all privileges from `anon`, grants
  `authenticated` only the four commands, sets `updated_at` in the database,
  and adds a **content CHECK** (P17): at most 200 vendor strings of 1–120
  characters, answers keyed by question id (`^[a-z0-9_-]{1,64}$`) with values
  `yes`, `no` or `unsure` only. Tested in PGlite
  (`knowledge/backend-engineer/examples/sql-harness.mjs`).
- Store only vendor/product names and answer codes keyed by question id; no
  free text, no company names.
- "Delete my saved data" button (deletes the row, RLS delete policy).
  **Account deletion** can't be done from the browser with the publishable
  key: deleting an `auth.users` row needs the secret key (never used, D44) or
  the dashboard. Proposal P16: no in-app account deletion; accounts are
  deleted by hand in the dashboard and all of them at teardown (D45); the
  privacy note says so without publishing a contact address (Q15,
  anonymity).

**Why this is sensitive:** a saved vendor list plus "Yes / Not sure"
answers is a map of a business's attack surface. Hence: owner-only RLS, no
admin read access, minimal fields, a plain privacy note on the site, and
saving is opt-in (D55).

## 6. Consequences for earlier decisions

- **Q18 (sign-up)** → resolved: public sign-up is **on** (email/password and
  Google) once the admin setup is done; off until then (D18). New accounts get role `user`; only `super_admin` reaches the
  Agents page. Needs email confirmation and abuse limits on sign-up; Supabase's
  built-in email sender is meant for testing, so a custom SMTP provider is
  likely needed at launch **[UNVERIFIED]**; check in step 8/11.
- **Q20 (exposure notes)** → resolved: option (b), reviewed static files,
  published in batches; never generated per visitor.
- **D14 trigger met** (a second table): a **backend-engineer** agent joins
  in step 11 alongside supabase-auth-engineer. It owns the `saved_stacks`
  schema, migrations, RLS tests and data-deletion paths; supabase-auth-engineer
  keeps sign-in, `profiles` and the role check.
- **Netlify:** no new functions; CSP `connect-src` already needs the Supabase
  host.

## 7. Decided

- **Q21 → D55:** saving for signed-in users is opt-in ("Save my list to my
  account"), and saved lists never delay the feed.
- **Q22 → D56:** Tier 2 questions go first to ransomware-known CVEs, then the
  last 12 months, then your vendors; Tier 2 files load lazily, only for
  picked vendors, after the feed renders.
