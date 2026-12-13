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
@agent-software-architect Read docs/, docs/decision-log.md and docs/expert-roster.md. Draw the KEV Radar architecture as a simple text diagram (browser, KEV feed on raw.githubusercontent.com, Supabase Auth and the saved_stacks table, Netlify Functions and Blobs, Claude API, GitHub, Netlify redeploy). List the folders and files you would create; public/js/kev.mjs (the KEV data layer) already exists. Name the three biggest risks and how you would reduce each one. End with the decisions you need from me. Don't change any files.
```

## 2. Lara (KEV data integrator)

```
@agent-kev-data-integrator Fetch the live CISA KEV feed now. Show me the exact URL and headers, a short sample of real entries, how vendor picking and the Google Chrome alias work in public/js/kev.mjs, and how the results will word due dates and ransomware use for a small business. If you can't reach the feed, say so and use our test fixture instead. End with the decisions you need from me. Don't change any files.
```

If the session can't reach the feed, Lara uses
`knowledge/kev-data-integrator/examples/fixtures/kev-sample.json`. Screenshot
that too: it is an honest answer.

## 3. Snake (security engineer)

```
@agent-security-engineer The deployed app will let agents change our code from a chat page, and anyone will be able to sign up for an account. How do we stop strangers from changing the app or spending our API credits? Give me your rules in order of importance, what each environment variable is for and where it is set, and the things only I can do by hand. End with the decisions you need from me. Don't change any files.
```

## 4. Faith (responsive web engineer)

```
@agent-responsive-web-engineer What exactly makes KEV Radar work well on a small phone (320 px) and on a desktop, given a 1.9 MB feed? Give me the checklist, the one mistake people make most often, and how we will test for it. End with the decisions you need from me. Don't change any files.
```

## 5. Samus (vulnerability analyst, optional: the checklist feature is ours, not the course's)

```
@agent-vulnerability-analyst Pick one current Microsoft or Cisco KEV entry with known ransomware use and show me how you would write its exposure questions for the checklist, with sources and a confidence level for each. Tell me what you would need (for example web access to vendor advisories, decision-log Q20) to do this for a whole vendor. End with the decisions you need from me. Don't change any files.
```

## After the interviews

Copy each "decisions you need from me" list into one message, or ask:

```
@agent-orchestrator Collect every decision the experts asked me for in this chat, merge duplicates, and match each to an open question in docs/decision-log.md (Q1–Q8, Q10–Q15, Q17, Q19–Q22) or mark it new. Show each with your recommended default. Don't change any files.
```

That list is what you answer at the top of the step 11 message.
