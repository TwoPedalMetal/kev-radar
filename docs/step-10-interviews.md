# Step 10: interview prompts (copy and paste)

Prep for [assignment step 10](assignment-steps.md#step-10-talk-to-your-agents-before-you-build).
Run these in a **new** Claude Code session on this repo, so the agents load.
Paste one prompt at a time in the same chat, and wait for each answer.

## Before you start

1. Type `@agent-` and check the list shows the names in
   [agent-brains.md](agent-brains.md): Gordon, Lara, Snake, Faith, Samus.
2. Screenshots for the hand-in: capture **your question and the whole
   answer** for each interview. Long answers need several screenshots;
   number them (`10-1-gordon-a.png`, `10-1-gordon-b.png`, …) and keep them
   in one folder outside the repo.
3. Check every screenshot before saving it: no email address, API key,
   account name or browser tab that identifies you (CLAUDE.md, anonymity).
   Every prompt below says "Don't change any files", so there's nothing to
   review or merge afterwards.

## 1. Gordon (software architect)

```
@agent-software-architect Gordon, before we build anything: draw a text diagram of the whole KEV Radar system (browser, CISA KEV feed, Supabase Auth with profiles and saved_stacks, Netlify Functions and Blobs, Claude API, GitHub, Netlify redeploy). List the folders and files we will create; note that public/js/kev.mjs already exists (D20). Then name the three biggest risks and how to reduce each. End with the decisions you need from me. Don't change any files.
```

## 2. Lara (KEV data integrator)

```
@agent-kev-data-integrator Lara, fetch the live CISA KEV feed. Show the URL, the response headers that matter, and three sample entries. Explain how vendor picking and aliases work in public/js/kev.mjs, and how we word due dates and ransomware use for a small business. If the live feed differs from our fixture or schema notes, say so. End with the decisions you need from me. Don't change any files.
```

If the session can't reach the feed, Lara should say so and use
`knowledge/kev-data-integrator/examples/fixtures/kev-sample.json`. Screenshot
that too: it is an honest answer.

## 3. Snake (security engineer)

```
@agent-security-engineer Snake, how do we stop strangers from changing the app or spending API credits, given that sign-ups open to everyone later (D16, D18)? Give the rules in order of importance, every environment variable and where it is set, and the things only I can do by hand. End with the decisions you need from me. Don't change any files.
```

## 4. Faith (responsive web engineer)

```
@agent-responsive-web-engineer Faith, give me the checklist for KEV Radar on a small phone (320 px) and on a desktop, loading a 1.9 MB feed. What is the most common mistake, and how will we test for it? End with the decisions you need from me. Don't change any files.
```

## 5. Samus (vulnerability analyst, optional)

```
@agent-vulnerability-analyst Samus, pick one real KEV entry with known ransomware use and write the exposure questions for it, with sources and a confidence level for each. Then tell me what you would need (web access, Q20) to cover a whole vendor. End with the decisions you need from me. Don't change any files.
```

## After the interviews

Copy each "decisions you need from me" list into one message, or ask:

```
@agent-orchestrator Collect every decision the experts asked me for in this chat, merge duplicates, and match each to an open question in docs/decision-log.md (Q1–Q8, Q10–Q15, Q17, Q19–Q22) or mark it new. Show each with your recommended default. Don't change any files.
```

That list is what you answer at the top of the step 11 message.
