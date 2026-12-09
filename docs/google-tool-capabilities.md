# Google tool evaluation — 7 December 2026
Review basis: founder-supplied video, actual development-branch toolkit and provider router, official Google documentation. Prefer existing capabilities over duplicate installations. No external accounts, paid API, migration or production changes authorized by this evaluation.

| Google tool | Existing workflow or implementation | Decision and boundary |
| --- | --- | --- |
| AI Studio | OpenAI Responses, optional Anthropic, provider-routing, llm-evaluations | Evaluate Gemini text/multimodal adapter; existing router has no Google provider. Add explicit model allowlist, tenant/time-bound approval, server-side secrets, pre-dispatch cost controls and no automatic uncertain-write retry. Mock tests before any paid request. |
| Stitch | interface-accessibility, Impeccable, Unslop, Figma | Portable DESIGN.md prepared; evaluate official MCP/SDK only after authorization, accessibility and responsive visual QA. No live MCP connection yet. |
| Pomelli | content-strategy, branded-creative, AI Director and Campaign Studio | Client 000 Business DNA starter prepared. Reuse versioned campaign workflow rather than replacing it. Public supported automation API not verified; no browser/session scraping. |
| Antigravity | AskFrankie Engineering, GitHub, Ponytail, Superpowers, Elephant–Goldfish | Optional independent development/review environment. Read-only review first, separate branch and expected-head checks; never concurrent writes to same branch. No installation yet. |
| Flow | video-workflow, HyperFrames, Remotion | Compare licensed template rendering to supported Google video-generation API; Flow access does not imply API access. Separate generation, assembly, review, archive and approved publishing. No live render yet. |

## Staging acceptance and sequencing
1. Brand DNA: approved tenant-bound brand snapshot, two synthetic channel drafts, evidence/claim checks, cross-tenant denial.
2. Design: portable rules, linter/import validation, responsive and accessibility checks, no unapproved branding changes.
3. Gemini: explicit feature flag default off, expiring tenant permission, budget reservation, mocked failures/usage, approved staging smoke test.
4. Video: script/storyboard and template composition first, per-job quote and cost ceiling, no auto retry on uncertain billed requests, rights and human review before publication.
5. Antigravity: isolated review with recorded defects, regression test and build evidence. No claim of independent reviewer if one was not actually used.

Use the existing founder-approved AI/infrastructure spending ceiling and profitability controls; no additional recurring subscription assumed. Benchmark against the existing workflow using the same brief, comparable quality, founder minutes, actual generation cost, approval rate and measured production time. Do not claim percentage gains without observations. Store evidence internally per tenant; no real client or credential data in public repository.

Sources: https://ai.google.dev/gemini-api/docs/aistudio-build-mode ; https://ai.google.dev/gemini-api/docs/pricing ; https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/ ; https://blog.google/innovation-and-ai/models-and-research/google-labs/pomelli-in-europe/ ; https://antigravity.google/pricing ; https://labs.google/fx/tools/flow .
