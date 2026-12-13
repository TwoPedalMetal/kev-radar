# Worked example: the Fortinet checklist flow

Inputs: vendor list = Fortinet; questions from
`knowledge/vulnerability-analyst/examples/fortinet-questions.example.json`. Wording from `microcopy.json`.

1. **Results**: "3 vulnerabilities for 1 vendors" (plural handling is the engineer's job), cards for CVE-2024-21762, CVE-2024-55591, CVE-2025-24472. Below them: **Start checklist**.
2. **Question 1 of 3** (one per screen on phones, a list on desktop): "Do you use FortiOS SSL-VPN (web mode or tunnel mode)?" Answers **Yes / No / Not sure**, then **Next**.
   Help text under the question links to the vendor advisory (opens in a new tab, labelled with the advisory id).
3. The user answers **No**. The status region announces: "1 vulnerability set aside. 2 remain."
4. Questions 2 and 3: **Not sure** and **Yes**. Nothing else is set aside (only No sets aside).
5. **Done** returns to results: 2 cards, then a collapsed section **Set aside by your answers (1)**.
   Opening it shows CVE-2024-21762 with "Set aside because you answered No to: Do you use FortiOS SSL-VPN…?" and a **Change answer** button.
6. Signed in: **Save list** stores vendors and answers. Not signed in: kept in this browser only, and the page says so.

States to design: loading, load failed (with Retry), no vendors chosen, no matches, checklist with no Tier 2 questions for a vendor (product-only questions), all entries set aside (list still offers the set-aside section; never "you're safe").
Keyboard: questions are a `fieldset` with a `legend` and radio buttons; Next is disabled until an answer is chosen, or Next with no answer counts as unanswered (decide in review; WCAG 3.3.2 needs a visible instruction either way).
