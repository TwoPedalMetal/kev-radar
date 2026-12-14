# KEV Radar UX spec (step 12)

Owner: Zelda. Build from this; the look is Aloy's (class names below are
the contract). Data wording lives in `public/js/kev.mjs`: **import those
constants and functions, never retype them**. Rules: docs/08 § 4, docs/09 § 5,
skills `kev-catalog`, `accessibility-wcag22`, `responsive-layout`.

**Voice.** Calm, direct, plain. Sentence case. No "we", "oops", "click", "tap";
use "select" or "choose". Buttons are verbs, at most 4 words. Never "overdue",
"your deadline", "not affected", "safe", "no risk". Every string is set with
`textContent`. Counts: handle plural ("1 vulnerability", "2 vulnerabilities").

**Component names** (Aloy styles these): `card`, `badge` (Aloy's classes: `badge--ransomware-known`,
`badge--overdue` for "past the federal due date" (class name only; visible text never says overdue), `badge--triage`, `badge--new`), `chip` (removable), `button--primary`,
`button--secondary`, `button--danger`, `details`, `status` (polite live region),
`alert` (errors, `role="alert"`), `field` (label + input + hint + error), `list-grid`.
Primary controls 44 px high; focus ring always visible.

## 1. Radar (`/`)

### 1.1 Shell, same on every page
Header: site name "KEV Radar" (link to `/`), then nav in this order:
**Radar**, **How it works**, **Resources**, **Account**. Current page has
`aria-current="page"`. Static on phones, sticky from 48rem (`scroll-padding-top`).
Footer: "Data: CISA Known Exploited Vulnerabilities catalog." with link
"CISA KEV catalog". **No link to `/agents/` anywhere for visitors.** The
signed-in admin finds Agents on the Account page only (§ 2.4).
Skip link: "Skip to main content".

### 1.2 First visit (nothing picked)
- `h1`: **Which known exploited vulnerabilities affect the products you use?**
- Lead (one line): "Pick the vendors you use. KEV Radar lists the vulnerabilities CISA says attackers are already using."
- One-line explainer, `details` "What is KEV?": "KEV is CISA's catalog of security flaws (CVEs) that attackers are already using. CVE is just the flaw's ID number."
- Loading (static in HTML, `status`): **Loading the CISA catalog…**
- When loaded, `status`: "Catalog loaded: {n} entries, released {date}." (catalogVersion in smaller text.) Dropped malformed entries: "{k} entries could not be read and were skipped." (only when k > 0).
- Picker is usable only after load; before that the search field is disabled with hint "Waiting for the catalog."
- Empty state (no picks): **Choose the vendors you use to see their known exploited vulnerabilities.** Below it the picker (D51).

### 1.3 Picker (D51)
- `field` label **Search vendors** (hint "For example Fortinet, Microsoft, Chrome"). Search-first.
- Empty query: group **Most common** (top vendors by entry count, ~10 buttons, `chip`-sized toggles) and, optional, group **10 newest** ("Recently added by CISA": the vendors of the 10 newest entries, deduped). Labels: "Most common", "Recently added".
- With a query: at most 30 matches as a list of buttons "Fortinet (95)" (count of entries). Beyond 30: line "{N} more. Keep typing to narrow the list." Alias match (Chrome): "Google Chrome (Chromium browsers) (n)". No nested scroll box.
- No match: "No vendor matches "{query}". Try a shorter name, or check the spelling." (query via textContent.)
- Picked vendors: `chip` list under the heading **Your vendors ({n})**. Each chip is a button, label "Fortinet", accessible name "Remove Fortinet", with an x glyph (aria-hidden). Removing moves focus to the next chip, else to the search field. `status`: "Removed Fortinet." / "Added Fortinet."
- Button **Clear all** (secondary, shown at 2 or more chips): `status` "Cleared your vendors."
- Picks persist in localStorage only after the visitor chooses to save (§ 1.9); until then they live in the page.

### 1.4 Results
Heading (`h2`, also the `status` text): **"{n} vulnerabilities for {v} vendors"** (singular forms for 1). If any set aside: append " ({s} set aside by your answers)".
Controls above the list: **Sort** select ("Newest added", "CISA federal due date, latest first"; D28 default newest), filter checkbox **Ransomware use confirmed only**, select **Added** ("Any time", "Last 30 days", "Last 90 days"). A filter change resets the cap to 25 and announces the new count.
One line under the heading, always shown: `DUE_DATE_EXPLANATION` from kev.mjs, with a link "How it works". `PRIORITISE_TEXT` lives on How it works, not here.

**Card order** (`ul > li > article.card`, one column on phones; from 48rem a grid row with a header row: CVE, Product, Added, CISA federal due date, Flags):
1. `h3`: CVE id as a link to `cveLink()` (label is the id, `rel="noopener noreferrer"`, opens in a new tab with visually hidden text " (opens in a new tab)").
2. Vendor and product: "Fortinet FortiOS".
3. Vulnerability name (`vulnerabilityName`).
4. "Added {dateAdded}".
5. Due line from `dueDateText()`. When `past` is true also show `badge--past` with text **Past the CISA federal due date**. The date is never shown as a countdown.
6. Ransomware: `ransomwareText()`. Known: `badge--ransomware` "Used in ransomware campaigns (CISA confirmed)". Unknown: quiet text `RANSOMWARE_UNKNOWN_TEXT` (no badge).
7. Forensic triage `Yes`: `badge--triage` with `forensicTriageText()` plus, under it, `FORENSIC_TRIAGE_HINT` in a `details` titled "What should I check?".
8. `details` with `summary` **Required action**: CISA's `requiredAction` text; if `requiredActionNote()` is non-null, show it under the text. Also the short description and the `MAY_AFFECT_TEXT` line, then vendor links from `safeLinks(notes)` under the label "Vendor and CISA links".
9. If new since last review (§ 1.8): `badge--new` "New since your last review" (first in the card, before the CVE).
Badges always carry text; colour is never the only signal.

### 1.5 Render cap (D50)
- First 25 cards. Below the list: text "Showing 25 of {N}" (`status`, updated on each press) and button **Show 25 more** (secondary, 44 px). The last page shows "Showing {N} of {N}" and the button is removed.
- Focus rule: after Show more, move focus to the first newly added card's CVE link; if that fails, keep it on the button. If the button was removed (last page), focus the "Showing N of N" text (`tabindex="-1"`). `status` announces "Showing 50 of 130."
- Filter, sort or pick change: reset to 25, focus stays on the control the person used.
- No infinite scroll, no virtualisation.

### 1.6 States and errors (D54)
| State | Text | Notes |
|---|---|---|
| Loading | "Loading the CISA catalog…" | static `status` in HTML |
| Load failed | "Unable to load the CISA catalog. Check your connection, then select Retry." | `alert`, button **Retry** (44 px); on Retry show Loading again and move focus to the status |
| Timed out / too large / bad data | same text as Load failed | detail line (optional, small): "The catalog took too long to answer." / "The catalog file was not in the expected format." |
| Picked, no entries | "No known exploited vulnerabilities for these vendors. CISA adds entries most weekdays, so check back." | add "That doesn't mean these products have no flaws." |
| Filters hide everything | "No results with these filters." + button **Clear filters** | |
| All set aside | list empty, "Every result is set aside by your answers. Open "Set aside by your answers" to review them." | never "you're safe" |

### 1.7 Exposure checklist (docs/08; D56)
- Entry: under the results heading, a `card` "Narrow this list" with text "Answer a few short questions about what you run. Entries that need something you don't use can be set aside." and **Start checklist** (primary). Nothing is sent anywhere.
- Questions: Tier 1 from `tier1Questions()` ("Do you use Fortinet FortiOS?") for each picked vendor, then Tier 2 questions for the vendor, loaded after the feed renders (D56). While Tier 2 loads: `status` "Loading more questions for {vendor}…". If a Tier 2 file is missing or invalid: skip it silently in the flow and show once "More detailed questions for {vendor} aren't available yet." Product-only vendors (no Tier 2): go straight through Tier 1.
- Screen: `fieldset` + `legend` = question text. Progress "Question 2 of 7" (above legend). Radios, same order everywhere: **Yes**, **No**, **Not sure**. Help text under the legend is the question's `help`, plus "Source: {advisory label}" links (https only, new tab).
- Instruction visible at top (WCAG 3.3.2): "Choose an answer, or select Next to skip. Only No sets entries aside."
- Buttons: **Back** (secondary), **Next** (primary). Next with no answer counts as unanswered and moves on (decision, review in wave 3). Last question: Next reads **Done**. **Skip checklist** is not needed; **Done** is always reachable via a link "Finish now" ("Finish now" ends the flow keeping answers so far).
- Phones: one question per screen. From 48rem: one screen with the list of questions in a `fieldset` each.
- Prefill (3.3.7): saved or earlier answers are preselected; never ask twice.
- Live messages (`status`): after a **No**: "{k} {vulnerability/vulnerabilities} set aside. {r} remain." **Yes** or **Not sure**: nothing set aside, no message. On Done: "Checklist done. {r} remain, {s} set aside."
- After Done, results show the remaining cards, then a collapsed `details` **Set aside by your answers ({s})**. Each item shows the CVE card and the reason `Set aside because you answered No to: {question}` and a **Change answer** button (secondary; reopens that question, focus returns to the item after).
- Lead-in sentence inside the set-aside `details`: "These entries still exist in the CISA catalog. They are set aside only because of your answers, and you can review them any time."
- Safety wording (docs/08 § 4): only **No** sets aside; unanswered and **Not sure** stay. Never call anything "not affected", "safe" or "ignored". When anything is set aside, show once under the results heading: "Set aside doesn't mean fixed. If your answers change, change them here." A **Yes** answer adds nothing but is saved.
- Heading hint for each remaining card after a **Yes**: none; the `MAY_AFFECT_TEXT` line already covers "may affect you if you run this product".

### 1.8 New since your last review
With saved answers, entries from `newSince()` for products answered Yes or Not sure get `badge--new` "New since your last review", and the results `status` adds "{k} new since your last review." "Last review" = the date the checklist was last finished; shown as "Last reviewed {date}".

### 1.9 Saved lists (D55, P16, P17)
Opt-in, never delays loading, never blocks the feed.
- Visitor (not signed in), after picking: button **Save list** (secondary). First use opens a `details`/dialog-free inline panel: "Save this list in this browser? It stays on this device. Nothing is sent to a server." Buttons **Save list** (primary) and **Not now**. Saved: `status` "List saved in this browser."
- Saved visitor state shows "Saved in this browser" next to the chips and a link-style button **Delete my saved data** (danger): confirm inline "Delete your saved vendors and answers from this browser?" **Delete** / **Keep**; then `status` "Saved data deleted from this browser."
- Signed in: panel shows a checkbox **Save my list to my account** (hint: "Off by default. Saves your vendor names and your Yes, No and Not sure answers, nothing else. Only you can read them.") Turning it on saves at once: `status` "List saved to your account." Turning it off: "Saving to your account is off. Your saved list stays until you delete it." Button **Delete my saved data** deletes the account copy (and browser copy): confirm "Delete your saved list from your account and this browser? Your account stays." `status` "Saved data deleted."
- Sign-in suggestion for visitors (quiet link under the panel): "Sign in to keep your list on all your devices." Link "Account".
- Errors (messages come from `saved-lists.mjs` `error.message`; Isaac/Faith show them in an `alert` beside the control):
  - Size cap (P17, F4), agreed: "This list is too big to save. Remove some vendors, then save again." Answers also count toward the cap, but the page can't clear answers and the answers cap is unreachable with the real question set, so the text points at vendors only. `MESSAGES.size` in `saved-lists.mjs` must use this text.
  - Too many vendors: "You can save up to 200 vendors. Remove some, then save again." (replaces `MESSAGES.vendors` for this case.)
  - Offline or server error: "Unable to save right now. Your list is still on this page. Try again in a moment."
  - Not signed in any more: "You are signed out. Sign in to save to your account, or save in this browser instead."
  - Storage blocked (browser): "This browser is blocking saved lists, so the list can't be saved here."
- Privacy note, one line under the controls: "Saved lists hold vendor names and answer codes only. No account deletion button exists yet: your account is removed by hand when the project ends." (P16; no contact address.)

## 2. Account (`/account/`)

One page, one form shown at a time, all labelled `field`s; password fields allow paste and autofill (`autocomplete="current-password"` / `"new-password"`, `username` = email field). Headings in order: `h1` "Account".

### 2.1 Signed out
- `h2` **Sign in**. Fields: **Email**, **Password**. Buttons: **Sign in** (primary), **Continue with Google** (secondary, with text; no logo needed). Links (buttons styled as links): **Create an account**, **Forgot your password?**.
- **Create an account** view: `h2` "Create an account". Fields **Email**, **Password** (hint "At least 8 characters."; confirm field not required, a show-password toggle **Show password** instead). Button **Create account**; link **I already have an account**. Under the button: "You don't need an account to use KEV Radar. An account only lets you save your list across devices."
- After sign-up (`status`, replaces the form): **Check your inbox.** "Open the confirmation link in the email to finish. It may take a few minutes. Check spam if you don't see it." Button **Back to sign in**.
- Forgot view: `h2` "Reset your password", field **Email**, button **Send reset link**, link **Back to sign in**. Sent: "If an account exists for that address, a reset link is on its way. Check your inbox and spam." (same text whether or not the account exists.)
- Set new password (reached via the callback page, § 3): lives under `public/agents/callback/` (docs/09 § 5.7); the Account page only links there through the email.

### 2.2 Signed in
`h2` "You're signed in". Line: "Signed in as {email}" (textContent). Buttons: **Sign out** (secondary). Link **Back to the Radar**. Text: "Your saved list settings are on the Radar page, under your vendors." If the profile role is `super_admin` (own `profiles` row, read-only) and the session passes the same Google identity: link **Open Agents** to `/agents/`. Anyone else never sees it. Sign-out: `status` "Signed out." and show § 2.1.

### 2.3 Not configured (placeholders in `config.mjs`, `getSupabase()` is `null`)
Instead of forms: `h2` "Sign-in isn't turned on yet", text "KEV Radar works without an account. Sign-in and saved lists across devices will appear here once they're set up." Link **Back to the Radar**. No error styling, no crash, saved lists stay local only.

### 2.4 Sign-ups closed (D16, D18)
When Supabase answers sign-up with "signups not allowed" (status 422 or message containing "signups"): show above the create form: "New accounts aren't open yet. You can still use KEV Radar without one." and disable **Create account**. Same text if the server says sign-up is disabled. **Continue with Google** for a new Google account that is refused returns to the callback with an error (§ 3): "This account can't sign in yet."

### 2.5 Error messages (map for `error.status` / `error.code`; shown in `alert` under the form, focus moves to it)
| Cause | Message |
|---|---|
| Empty or bad email | "Enter an email address like name@example.com." (field error) |
| Password under 8 characters / weak (422, `weak_password`) | "Choose a password with at least 8 characters." |
| Wrong email or password (400 `invalid_credentials`) | "That email and password don't match. Check them, or reset your password." |
| Email not confirmed (400 `email_not_confirmed`) | "Confirm your email first. Open the link in the confirmation email." (No resend button.) |
| Already registered (422 `user_already_exists`) | "An account may already exist for that email. Try signing in or resetting your password." |
| Sign-ups closed (422 `signup_disabled`) | text from § 2.4 |
| Rate limited (429 `over_request_rate_limit`, `over_email_send_rate_limit`) | "Too many attempts. Wait a few minutes, then try again." |
| 401/403 | "That didn't work. Sign in again." |
| Network error, status 0, or 5xx / 503 | "Unable to reach sign-in. Check your connection, then try again." |
| Anything else | "Something went wrong. Try again in a moment." (never show raw server text) |
Buttons show **Working…** and are disabled while a call runs (`status` "Working…"); never disabled without text.

## 3. Callback (`/agents/callback/`; docs/09 § 5)
- The page is fixed text plus `status`. `h1` "Signing you in". While exchanging the code: `status` **Finishing sign-in…** (spinner optional, reduced-motion safe).
- Success: `status` "Signed in. Taking you on…" then go to a fixed target: `/agents/` for the super_admin, `/` otherwise (never from the URL). Show the link too in case redirects fail: "Continue".
- Password reset arrivals (event `PASSWORD_RECOVERY`): `h1` "Set a new password", `field` **New password** (hint "At least 8 characters.") and **Show password**, button **Save new password**. Success: "Password updated. You're signed in." + link **Continue**. Error: weak password message from § 2.5; expired link: "This reset link has expired or was already used." + link **Request a new reset link** (to `/account/`).
- Errors (fixed strings, never URL text; URL cleaned first):
  - Code exchange failed: "Your email may be confirmed. Please sign in again on this device." + link **Go to sign in**.
  - `error` in the URL (denied, refused account): "This account can't sign in yet." + link **Go to sign in** / **Back to the Radar**.
  - Sign-in not configured: same text as § 2.3.
  - Missing code: "There is nothing to finish here. Go to sign in." 
  All errors in an `alert`, focus on the heading.

## 4. Static pages

### 4.1 How it works (`/how-it-works/`)
`h1` **How KEV Radar works**. Sections (`h2`), plain text:
1. **What this is.** "KEV Radar helps a small business see which security flaws attackers are already using, for the products it runs. You pick vendors and read the results."
2. **Where the data comes from.** "The list is the Known Exploited Vulnerabilities (KEV) catalog from CISA, the US cybersecurity agency. Your browser downloads it directly from CISA's public GitHub data. KEV Radar adds nothing to it. A CVE is a flaw's ID number, like CVE-2024-12345." (Use a placeholder id format only.)
3. **What the due dates mean.** `DUE_DATE_EXPLANATION` verbatim, then "Dates marked 'past' are past CISA's federal due date. Most entries are, because CISA added them some time ago. That doesn't make them old news: a flaw that is still unpatched can still be used against you." Then `PRIORITISE_TEXT`. Add: "BOD 26-04 replaced the earlier directive BOD 22-01 on 2026-06-10. Some CISA action text still names BOD 22-01; the action is unchanged."
4. **What "may affect you" means.** `MAY_AFFECT_TEXT` extended: "The catalog names vendors and products, not versions or settings. An entry may affect you if you run the product. Your vendor's advisory says which versions and settings are affected." and "The checklist helps you narrow the list by what you run. Only 'No' answers set an entry aside, and set-aside entries stay visible. If none of the conditions apply, risk is lower, but fixing is still advised."
5. **The ransomware and forensic flags.** "Ransomware use 'confirmed' means CISA has seen ransomware groups use the flaw. 'Not confirmed' doesn't mean it isn't used. 'Check for signs of compromise' means CISA asks federal agencies to look for an attacker who may already be inside, as well as updating. It doesn't mean you've been attacked."
6. **What is stored, and where.** Bulleted: "Visiting and browsing: nothing is stored or sent to a server by KEV Radar. The catalog is downloaded once per visit and not kept." / "Saved list in this browser: only if you choose Save list. Your vendor names and answers stay on this device." / "Saved list in an account: only if you sign in and turn it on. Vendor names and Yes, No and Not sure answers are stored in the account database, and only you can read them. You can delete them any time with Delete my saved data." / "Accounts: sign-in is by email and password or Google. Accounts can't be deleted from the site yet." / "No tracking, no ads."
7. **Limits.** "KEV is not a complete list of risks, and KEV Radar is not security advice or a scan of your systems. It can't tell what you run. If you're unsure, ask your IT provider or the vendor."
8. **The agent team behind it.** One paragraph, no names: "KEV Radar is built and maintained by a small team of AI assistants, each with one job: research, design, accessibility, security, testing and so on. A human reviews and approves every change before it goes live." No link to the Agents page.
Also on this page: Final `h2` "Glossary" (`dl`): KEV, CVE, BOD 26-04, ransomware use, forensic triage. One sentence each (above wording).

### 4.2 Resources (`/resources/`)
`h1` **Resources**. Intro: "The sources KEV Radar relies on." Lists of links (text describes target; external links open in a new tab with `rel="noopener noreferrer"`):
- **Data and credit.** "The vulnerability data is published by CISA, the Cybersecurity and Infrastructure Security Agency." Links: "CISA Known Exploited Vulnerabilities catalog" (https://www.cisa.gov/known-exploited-vulnerabilities-catalog), "CISA KEV data on GitHub" (https://github.com/cisagov/kev-data), "CISA Binding Operational Directive 26-04" (cisa.gov directives page; Faith: use the URL recorded in docs/sources.md, else the directives index https://www.cisa.gov/directives), "CVE program" (https://www.cve.org). "KEV Radar is not affiliated with or endorsed by CISA."
- **Documentation used.** Links recorded in docs/sources.md, one line each: Netlify Functions and Blobs, Supabase Auth, Claude API docs, GitHub REST API, Apple Human Interface Guidelines, WCAG 2.2. Faith picks the exact URLs from docs/sources.md; none is invented.
- **Source code.** "KEV Radar is open to review on GitHub." Link text "KEV Radar on GitHub" with href `#` marked `data-placeholder` until the owner fills in the repository URL. While the href is a placeholder, render it as plain text "Repository link coming soon." instead of a dead link.
- No email addresses, no names, no contact form. Line at the end: "Found a problem with the data? Report it to CISA through the KEV catalog page." (link to the same KEV page).

## 5. Agents page (`/agents/`, built in PR B; admin only)
Own copies of styles via the D29 set. One `h1` "Agents". Copy:
- **Not signed in:** "Sign in to use the Agents page." + link **Go to sign in** (`/account/`). No agent names visible.
- **Not authorised** (403, any reason; one message, never say which check failed): `h1` "No access", "This page is only for the site owner." + link **Back to the Radar**. Not deployed (503 production gate): "Agents are only available on the live site." Config missing (503): "Agents aren't set up yet." Expired session (401): "Your session ended. Sign in again."
- **Agent list** (`ul`, each `card`): name, model, one-line role, "Knowledge: {n} files"; button **Chat with {name}** (primary). Heading "Choose an agent". Loading "Loading agents…"; failure "Unable to load the agent list. Select Retry." + **Retry**.
- **Chat** (`h2` "{name}"): message log (`role="log"`, `aria-live="polite"`), `field` **Message** (multi-line, hint "Enter adds a line. Select Send to send."), **Send** (primary). While waiting: "{name} is thinking…" and Send disabled; streamed text appended as it arrives with `status` "Reply received." only at the end. **New conversation** (secondary). Long turns: "This one will take a while. It runs in the background; you can keep this page open." then job states below.
- **Run in background** (added in PR B, accepted): secondary button beside Send. Send is a quick chat with no file access (25 s limit); Run in background lets the agent read the repository and propose a change, and uses one of 15 daily jobs. Hint under Message says so. Label is "Run in background", not "Run as task".
- **Background job states** (`status`, one line each): Queued: "Waiting to start…" · Running: "Working on it… (about {s} s)" · Done: "Finished." with the reply · Failed: "That job didn't finish. {safe reason}. Select Try again." (**Try again**) · Cancelled/expired: "This job has expired. Start it again." Polling errors: "Unable to check the job. Retrying…" (auto, then **Retry** after 3 fails).
- **Caps reached (429)**, plain with the number: chat "You've used today's 50 chat turns. Try again tomorrow." · jobs "You've used today's 15 background jobs. Try again tomorrow." · rate limit "Too many requests. Wait a minute, then try again." · Approve "All 12 approvals are used. No more changes can be published from this page." (D46)
- **Proposal review.** When an agent proposes a change, a `card` "Proposed change" shows: summary (textContent), then the file list (`ul`) "{n} files: path, added/changed/new". Each file has a `details` (closed for >5 files) with the **diff** in a `pre` (monospace, the only place horizontal scroll is allowed; added lines prefixed "+", removed "-", with text labels "Added"/"Removed" for screen readers, not colour only). Diff comes from the server, never from the model's words. Refused path: `alert` "This change touches a protected file ({path}), so it can't be approved." and no Approve button.
- **Approve** (explicit, exact): section "Review and approve" repeats: "Approving will: commit {n} files to {branch}; start a live deploy of the site (uses 15 of 300 monthly Netlify credits). {used} of 12 approvals used." Checkbox **I have read the diff** (must be checked); button **Approve and publish** (`button--primary`, disabled until checked) and **Reject** (secondary). Reject: `status` "Proposal rejected. Nothing was changed." Confirm Approve step: the button's own press is the confirmation (no second dialog), but the button text changes to "Publishing…" and is disabled.
- **Approve results:** Success: "Published. Commit {short sha}. A deploy is starting; the live site updates in a few minutes." (link to the commit). Failed (conflict, base changed): "The site changed since this proposal was made. Nothing was published. Ask the agent to propose it again." Failed (other/503): "Unable to publish. Nothing was changed. Try again, or check the repository." Approve never retries on its own; cap-hit message above.
- Sign out button **Sign out** in the page header; no link to the public pages other than the shell nav.

## 6. Round 2: account in the header, KEV blurb, saved filters, team mode

Owner-approved. **This section supersedes** § 1.1 (nav list), § 1.2 ("What is KEV?" details), § 1.9 (what a saved list holds), § 5 (agent list, buttons, job states) where they differ. Builders: Faith (items 6.1 to 6.3 on the site), Alyx (6.4 on the Agents page). Aloy styles the new class names. All strings are set with `textContent`; no name, email or username appears in any served file (the email shown in 6.1 comes from the visitor's own browser at run time).

### 6.1 Account slot in the header (every page)

**Decision: replace the "Account" nav item with a slot at the top right.** One link to one place, not two. Nav is now **Radar**, **How it works**, **Resources** (How it works stays in the same place, WCAG 3.2.6). Current-page marking: on `/account/` the slot link gets `aria-current="page"`.

Markup contract: `<a class="account-slot" href="/account/">` after the nav in the DOM (brand, nav, slot). Visually: brand left, slot right on the first row; on phones the three nav links wrap to a second row, so nothing overflows at 320 px. One element, one `href`, in both states. Signed in and signed out both go to `/account/`, so swapping the text never moves or loses keyboard focus.

| State | Visible text | Accessible name |
|---|---|---|
| Signed out (no stored session) | **Sign in** | Sign in |
| Signed in | the email, e.g. `name@example.com` | "Account: name@example.com" (visually hidden "Account: " before the email, so the visible text stays inside the name, WCAG 2.5.3) |
| Signed in, email unknown (some providers) | **Account** | Account |
| Not configured (placeholders in `config.mjs`) | **Sign in** | Sign in (the page explains it isn't on yet, § 2.3) |

**Truncation.** Put the whole email in the DOM; shorten it with CSS only (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap`), never by cutting the string. Max width 9rem under 48rem (fits next to the brand at 320 px at default text size; at 200% text the slot may take its own row, no horizontal scroll), 20rem from 48rem. The local part comes first, so the recognisable bit survives. Height 44 px, at least 24 px wide target. Full address is always shown on `/account/` ("Signed in as {email}"). No `title` tooltip (not reachable by touch or keyboard).

**No flash, no supabase-js on the Radar.** Rules, in order:
1. No `sb-<ref>-auth-token` key in localStorage (or storage blocked, or sign-in not configured): static HTML says "Sign in". No script needed. This is every anonymous visitor.
2. Key present: **never paint "Sign in" first.** Read the stored JSON with a tiny script (no supabase-js, no network) and take `user.email` from it. To avoid a flash, set a flag on `<html>` from a small blocking external script in `<head>` (CSP allows self scripts, no inline), so CSS hides the slot text (`visibility: hidden`, width reserved) until the module fills it. Fallback if that script fails: show "Account". Fill target: first paint. Never wait on the network.
3. The email shown in step 2 is optimistic. On the Radar, `loadAccount()` already verifies after the feed renders; if it finds no user ("stored session expired", refresh token rejected), change the same link's text to **Sign in** quietly. No alert, no live announcement (chrome, not content), no deleting the key by hand (supabase-js cleans it). Sit-and-wait pages (How it works, Resources) don't verify: they keep the stored email until the visitor opens `/account/`, which does verify and shows the sign-in form. Acceptable: the link goes to the same place either way.
4. Account page: it knows the truth. After sign-in the slot becomes the email; after **Sign out** it becomes **Sign in** at once (same `status` as § 2.2).
5. Malformed stored value (not JSON, no email): treat as "Account".

**Agents page** (own layout and CSS copies, D29): header is brand, nav (Radar, How it works, Resources; drop the Account item), the same slot (it already holds a verified session, so no optimism needed: signed in shows the email, signed out shows "Sign in"), then **Sign out** (secondary) when signed in. The slot is a link to `/account/`.
**Callback** (`/agents/callback/`): transition page. Show the brand only: no nav, no slot (the page is mid-sign-in and the state would be wrong). The existing "Continue" and "Go to sign in" links stay the way out.

### 6.2 "What is KEV?" as an always-visible blurb (Radar)

Remove the `details`. Directly under the lead, before the loading status, one short paragraph, not a heading (one more heading adds noise between the `h1` and the picker):

> **What is KEV?** CISA's Known Exploited Vulnerabilities catalog: a list of security flaws that attackers are already using. Each flaw has a CVE number, which is just its ID.

Markup: `<p class="kev-blurb"><strong>What is KEV?</strong> …</p>`. Quiet type, normal body size (not smaller than 1rem), same width as the lead. The question is bold text so it reads as the label; no "?" button, nothing to open. Lead stays: "Pick the vendors you use. KEV Radar lists the vulnerabilities CISA says attackers are already using." (The blurb defines the name; the lead says what to do.) Update the tests and microcopy list that mention the old `details`.

### 6.3 Saved filters (low lift, no new filter types)

Filters follow the existing save triggers, including the autosave when vendors change: that save stores the current filters too. Changing a filter on its own never saves.

**What is saved** with a list (local and "Saved to my account"), next to vendors and answers:
`filters: { ransomwareOnly: boolean, addedDays: 0 | 30 | 90, sort: "newest" | "dueDate" }`.
Always all three, even at defaults, so a restore is exact. Values are allow-listed codes, never free text. Storage: the account row gets a `filters jsonb` column (migration `20261214000100_saved_stacks_filters.sql`, same shape as above); until it is applied the site saves without filters, so the account line of the summary is shown only when the account copy has them. Filters can't ride inside `answers` (values must be yes/no/unsure). Size caps are unaffected.

**When filters restore.** Whenever a saved list is applied (on a visit that restores the list, or when the visitor picks a list): vendors, answers and filters are applied together, replacing the current filter state, and the results cap resets to 25. Rules:
- List without `filters` (older saves), or any value not in the allow-list: use defaults (Any time, Newest added, checkbox off) for that field. Silent; no error.
- Changing a filter afterwards never saves by itself. Filters follow the same save triggers as vendors and answers today (the **Save list** button, or the account copy when "Save my list to my account" is on). No new triggers or buttons.
- If restored filters hide everything, the existing § 1.6 text "No results with these filters." and **Clear filters** apply. No new state.

**Summary line** in the saved panel (`.saved-panel__filters`, plain text, below "Saved in this browser" or the account checkbox hint; also reachable by a screen reader in reading order):
- Built from parts, joined with ", ": [ "ransomware use confirmed only" if on ] [ "added in the last 30 days" / "added in the last 90 days" if not any time ] then always the sort ["sorted by newest added" / "sorted by CISA federal due date, latest first"].
- Format: **"Saved with: ransomware use confirmed only, added in the last 30 days, sorted by newest added."**
- Defaults only: **"Saved with: no filters, sorted by newest added."**
It describes what is saved, not what is on screen now (that's why it says "Saved with"). It does not change when the visitor edits a filter.

**Status on restore** (`announce`, polite): "Saved list loaded: {n} vendors. {summary without 'Saved with:'}" e.g. "Saved list loaded: 3 vendors. Ransomware use confirmed only, added in the last 30 days, sorted by newest added." (Handle "1 vendor".)

**Changed copy.**
- Account checkbox hint: "Off by default. Saves your vendor names, your Yes, No and Not sure answers and your filter choices, nothing else. Other users can't read them."
- Privacy line: "Saved lists hold vendor names, answer codes and filter choices only. No account deletion button exists yet: your account is removed by hand when the project ends."
- How it works § 6 bullets: replace "vendor names and answers" with "vendor names, answers and filter choices" in both saved-list bullets.
- `MESSAGES` in `saved-lists.mjs`: no new error text needed, because the values come from fixed controls and are allow-listed on load. Keep `size` and `generic` as they are.

### 6.4 Agents page: team mode (Alyx)

**Default selection.** The page opens straight into the Orchestrator chat (no list first, one step fewer). The heading is the agent's name. The button **All agents** (secondary) becomes **Other agents** and opens the existing "Choose an agent" list; choosing a card opens that chat as today, with today's buttons. Loading before the list arrives: `status` "Loading agents…" (existing). If the list can't load: existing error + **Retry**; no chat opens.

**Buttons in the Orchestrator chat** (row order): **Run with the team** (primary, only here), **Send** (secondary), **New conversation** (secondary). **Run in background is not shown for the Orchestrator**: running the orchestrator alone in the background is the same as a team run where it consults nobody, so one choice is enough. Other agents keep **Send** (primary), **Run in background**, **New conversation**, unchanged.

**Hint under Message (Orchestrator only):** "Run with the team: the Orchestrator asks the experts it needs, then gives you one proposed change to review. It runs in the background and can take a few minutes. It uses one of your {limit} daily background jobs. Send is a quick chat and can't read files." ({limit} comes from the server, not typed in HTML.) Empty message on **Run with the team**: field error "Describe what you want the team to do." and focus to the field.

**How the three actions differ**

| | Send | Run in background (other agents) | Run with the team (Orchestrator) |
|---|---|---|---|
| Who works | one agent | one agent | Orchestrator plus experts it asks |
| Files | no | reads the repository | reads the repository |
| Time | about 25 s | background | background, longest |
| Result | chat reply | reply, maybe a proposal | progress list, then one proposal |
| Counts against | 50 daily chat turns | one daily job | one daily job, plus a per-job limit on expert consultations |

**Progress list.** When the job starts, the chat shows a block "Team progress" (`h3`) containing an `ol` (steps in the order they happened; no future steps, since the plan isn't known). Under it one line `job-status`: "Working on it… (about {s} s)". Step text (names come from the server's agent list, via `textContent`; never typed in HTML):
- Start: "Starting the team…"
- Active: "Asking {name}…" / "Asking {name} to review…" / "Putting the proposal together…"
- Done (replaces the active text on the same item): "{name} answered." / "{name} reviewed it." / "Proposal ready."
- Failed expert: "{name} didn't answer." (the run continues).
Each item starts with a text state word hidden from sight only if an icon is used (icon is `aria-hidden`; the words carry the state, never colour or icon alone). The active item has `aria-current="step"`.

**Live-region behaviour.** The list itself is not a live region (it would re-read the whole list on every change). Use the existing polite `job-status` region and write only the *current step text* into it, once per change: "Asking Zelda…", then "Asking Snake to review…". No announcement for the elapsed-seconds counter, and none when a poll returns the same step. If steps change within one second, announce only the latest. Finish: `job-status` "The team has finished. Review the proposed change below." and move focus to the "Proposed change" heading (existing focus rule). Failure: the message goes in the `alert` and focus moves to it. If nothing new happens for 90 s: "Still working. Large requests can take several minutes. Keep this page open." (announced once.)

**After the run.** The usual single "Proposed change" card, diff and **Approve and publish** (§ 5, unchanged: read-the-diff checkbox, exact list of what will change, protected-path refusal). Differences: the progress list collapses into a closed `details` "Team steps ({n})" above the card; an optional line "Reviewed by: {names}" in the card when the server sends it. Experts' words are never shown as the diff; the diff is the server's.

**Error and limit states** (all in the `alert`, plain, with the number from the server):
| Case | Text | Action |
|---|---|---|
| Daily job cap (429) | "You've used today's {limit} background jobs. Try again tomorrow." | Alert only; the buttons stay visible with this text explaining |
| Consult cap reached, proposal exists | `status` + note at the top of the Proposed change card: "The team stopped at its limit of {n} expert consultations, so some experts didn't review this. Read the diff with extra care." | Normal Approve flow |
| Consult cap reached, no proposal | "The team reached its limit of {n} expert consultations before it finished. Nothing was changed. Try a smaller request, or ask one agent directly." | **Try again**, and a link-style **Other agents** |
| An expert failed | step "{name} didn't answer."; at the end, note: "{names} didn't answer, so they didn't review this." | continues |
| Orchestrator or job failed | "That job didn't finish. {safe reason}. Select Try again." (existing) | **Try again** keeps the message text in the field |
| Rate limit | "Too many requests. Wait a minute, then try again." (existing) | |
| Job expired | "This job has expired. Start it again." (existing) | |
| Polling failed | "Unable to check the job. Retrying…", then **Retry** after 3 fails (existing) | |
While a team job runs, **Run with the team** and **Send** are disabled and say so in the hint ("A team job is running. You can start another when it finishes."), so there is never a disabled button without a reason.

## Open questions
1. Is "Finish now" in the checklist worth the extra control, or does Next-skips cover it? (default: keep.)
2. Resources page: owner fills the GitHub repository URL; until then it shows "Repository link coming soon."
3. Admin finds Agents via the Account page only; confirm this is acceptable (no link for visitors).
