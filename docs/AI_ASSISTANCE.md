# AI assistance

This document states transparently how an AI assistant was used to build StudySpace, so that the work can be assessed fairly.

## 1. Tool and set-up

- **Assistant:** Claude (Anthropic), model Claude Opus 5.5, used through Claude Code in the Claude desktop app on macOS (Apple Silicon).
- **Instructions:** a written master prompt ([`MASTER_PROMPT.md`](../MASTER_PROMPT.md)) that defines twelve phases: reference analysis, project ideas, planning, implementation, local environment, testing, documentation, explanation, presentation, exam preparation, GitHub preparation and final audit. It also sets rules: do not modify or copy the reference project, do not claim results that were not verified, do not expose credentials, use English, and ask for approval at defined checkpoints.
- **Human decisions:** the student chose the reference repository, selected the project idea ("Idea 2: StudySpace") from the generated list, and decides about publication on GitHub. The assistant treated the instruction "please create the project" as approval to continue past the planning checkpoint into implementation.
- **Capabilities used:** reading files, running shell commands (Docker, npm, psql, git), writing files, and a built-in browser to click through the running application and take the screenshots in `docs/screenshots/`.

## 2. What the AI did, by phase

| Phase | AI contribution | How it was verified |
|---|---|---|
| Reference analysis | Read the reference repository, ran it in an isolated Docker stack, counted lines, endpoints, tables and tests, and wrote [`REFERENCE_PROJECT_ANALYSIS.md`](REFERENCE_PROJECT_ANALYSIS.md) | Every metric was measured with commands; the reference's test suite was executed (16/16) |
| Project ideas | Proposed five original ideas with comparisons ([`PROJECT_IDEAS.md`](PROJECT_IDEAS.md)) | The student selected one |
| Planning | Wrote requirements, use cases, business rules BR1–BR21, diagrams, the API table and the roadmap ([`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md)), and the OpenAPI contract | Contract parsed with a YAML parser; endpoints cross-checked with the routes |
| Implementation | Wrote the database schema, the backend, the frontend, the Docker set-up and the seed data | Built and run in Docker; exercised through the API and the browser |
| Testing | Wrote 30 automated tests, ran them, investigated failures and fixed the causes | Real test output (30/30) recorded in [`TEST_REPORT.md`](TEST_REPORT.md) |
| Documentation | Wrote the README and all files in `docs/` | Statements checked against the code; numbers measured with commands |
| Git | Initialised the local repository and made the commits | Commits carry a `Co-Authored-By` line naming the assistant; nothing was pushed |

## 3. Problems found and fixed during development

These are real issues encountered during the work, which show that the code was run and checked rather than only generated:

- Parallel calls of the lifecycle `sweep()` deadlocked in the concurrency test; fixed with a transaction-level advisory lock.
- A test for door-panel privacy was too strict (it rejected the legitimate room `code` field); the test was corrected to check user data and the booking code.
- A leftover admin booking from an earlier test run caused `double_booking` in the next run; the test now cleans up.
- `node --test` with a quoted glob found no files on Node 20; the npm scripts were changed.
- helmet 9 requires a newer Node.js version; helmet 8 is used.
- A local port conflict (5433) was avoided by publishing the database on 5442.
- In the browser: a door-panel message disappeared too early because of an old timer; free slots were too faint; a cached old stylesheet was served (fixed with `Cache-Control: no-cache` in nginx); the ban message showed a raw ISO timestamp (now formatted in the library time zone); dark-mode status colours had too little contrast.

## 4. Originality

- The application domain (study rooms) and all source code were produced for this project. No file was copied from the reference repository, and the reference repository was not modified.
- Conventions were reused on purpose because the assignment requires a comparable stack and architecture: folder names (`routes/`, `services/`), the `{code, message}` error format, a `transaction()` helper, two nginx servers and `node:test`.
- Third-party libraries are used through their public APIs under their own licences (all MIT or similar open-source licences).

## 5. Limits of the AI's work and the student's responsibility

- The AI can make mistakes. Tests and manual checks reduce this risk but do not remove it; the known limitations are listed in the README and in [`COMPLEXITY_COMPARISON.md`](COMPLEXITY_COMPARISON.md).
- The student is responsible for understanding and defending the project. [`DEVELOPER_GUIDE.md`](DEVELOPER_GUIDE.md) and [`EXAM_PREPARATION.md`](EXAM_PREPARATION.md) were written to support that, and should be studied together with the code.
- Commit timestamps are the real times of the commits; no history was back-dated, and authorship is not misattributed (the assistant is named as co-author).
- Whether and how AI assistance is allowed must follow the course rules; this document exists so that the use can be disclosed to the professor.
