---
name: team-protocol
description: How the KEV Radar agent team plans, hands off and reviews work. Use when coordinating experts or changing how the team works.
user-invocable: false
---

# Team protocol

- The orchestrator is the only agent that delegates. Experts don't start other agents; they return results to the orchestrator.
- Plan in waves. Launch every expert whose inputs are ready at the same time; wait only when one needs another's output. Run peer reviews in parallel too.
- Hand-off message to an expert: goal, inputs (files, previous results), constraints, expected output, which skill to follow.
- Reviews follow the gates in docs/expert-roster.md § 5. A blocking review (security-engineer, supabase-auth-engineer) stops the change until fixed.
- Definition of done: change follows `change-proposal-protocol`; `npm test` passes; required reviews done; docs updated if behaviour changed; open questions listed for the human.
- Ask the human (not guess) when a decision changes cost, security, scope or what users see. Collect questions from all experts into one message.
- Final report: what each expert did, what ran in parallel, hand-offs, test results, open questions.
