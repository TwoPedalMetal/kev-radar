# Prompt injection (OWASP LLM01:2025)

Source: OWASP Gen AI Security Project, LLM01:2025 Prompt Injection, https://genai.owasp.org/llmrisk/llm01-prompt-injection/ (page modified 2025-04-17; retrieved 2026-12-13, summary).

- Direct injection: the user's own input changes the model's behaviour. Indirect: external content the model reads (advisories, repo files, KEV text) does.
- Possible impact: disclosure of sensitive data, unauthorised actions through tools, manipulated output.
- OWASP mitigations and how KEV Radar applies them:
  - Constrain model behaviour: fixed system prompts per agent; small tool set (`read_file`, `list_files`, `propose_change`).
  - Define and validate output formats: structured outputs; proposals checked against the path lists and size caps server-side.
  - Filter input and output: untrusted text wrapped in tags it can't close and labelled as data.
  - Least privilege: no tool commits, reads secrets or fetches arbitrary URLs.
  - **Human approval for high-risk actions**: Approve is the only way code reaches `main`, after the human reads the diff.
- Injection can't be fully prevented; the design assumes it will sometimes succeed and limits the damage.
