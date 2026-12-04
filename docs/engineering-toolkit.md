# AskFrankie engineering toolkit — 4 December 2026

This project uses five bounded ChatGPT/Codex workflow adaptations of the tools identified in the supplied 58-second video. The video advertises 25 but names only five. The other twenty remain unidentified; do not substitute unrelated tools and call the list complete.

| Verified tool | Use in AskFrankie | Capability boundary |
| --- | --- | --- |
| [Ponytail](https://github.com/DietrichGebert/ponytail) | Reproduce defects; reuse existing code; simplify shared behavior | No guaranteed savings or Claude hooks |
| [Unslop — Damir Sokolovsky](https://github.com/heydamir/unslop) | Preserve approved brand; improve usability, accessibility and consistency | CC BY 4.0 attribution; rendered checks must actually run |
| [Elephant–Goldfish](https://github.com/google/elephant-goldfish-model) | Independent read-only review of risky changes | Bounded adaptation, not the full upstream five-stage protocol |
| [Agent Reach](https://github.com/Panniantong/Agent-Reach) | Connector-first research using official source/version evidence | Original CLI, login channels and browser-session copying are not installed |
| [Claude Code Setup](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-code-setup) | Select useful project commands, checks and integration routes | Original recommends read-only; implementation authority comes from founder request |

The reusable personal workflow is named **AskFrankie Engineering** (`askfrankie-engineering`). Discover it by name where available; do not assume a cached installation path. If unavailable, use this project guide. An installed workflow does not create external service authorization or an always-running process.

## Engineering sequence

1. Inspect actual branch head, working tree, callers, CI and previous progress. Check for concurrent work.
2. Select a bounded high-impact problem. Reproduce it using synthetic fixtures. A passing suite is useful evidence, not proof of no defects.
3. Reuse shared validated behavior. Preserve domain-specific bounds, tenant isolation, consent and error handling. Do not remove protections just to reduce lines.
4. For security, tenant, publication, billing or destructive changes, use a genuinely fresh read-only reviewer when native delegation is authorized and available. Otherwise label ordinary review accurately. Never simulate independent reviewers.
5. Run relevant tests and build. Verify denial before network/database operations and uncertain-write behavior where relevant. Report unperformed browser/provider/production checks.
6. Save small reversible changes in development branches with an expected-head check and evidence. Keep release and spending decisions separate from implementation.

Use the existing approved compass identity, colors and content. Do not change prices, terms or tenant branding to demonstrate a tool. Prefer official connected APIs and public documentation. Do not copy login sessions, enable tracking, change global plugin permissions or install paid services as incidental setup.

Preserve all founder controls: no main merge, live deployment, production migration, new charges, account authorization, external contact/publication or live personal-data processing without their existing explicit authorization. Do not broaden narrow standing exceptions.

## Current pilot priorities

- Reconcile changed consent and deleted website enquiries into the OS through a durable correction/deletion process. New-ID imports alone do not accomplish this.
- Activate and verify the prepared server-side enquiry intake and final database migration under the release gate; verify deployment-specific abuse controls before relying on public intake.
- Continue auditing other numeric trust boundaries; the new shared parser is available in OS `public/numbers.js`. Keep each domain's range/precision policy.
- Resolve existing development-branch integration conflicts and validate combined release readiness before asking to publish.
- Verify canonical origin, real provider credentials, staging and other outstanding launch requirements from current configuration. Never invent them.

## Evidence and limits

The author's Ponytail benchmark reports 53% less code and 26% less cost; neither is an AskFrankie measurement. This toolkit adds no original third-party runtimes or background services.

The source review and independent workflow validation were performed on 4 December 2026 (Europe/Malta). Original sources were inspected at these identities: Ponytail `ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10`; Unslop `620163eedb3529d9cd23a3994ed8d287d06f760d`; EGM `41e31c5b748f8cfabd3a4c8030c2a5c6b8dbffaf`; Agent Reach `8d9ecc1f5521fe7d223cde782aaa4005695e2671`; Anthropic setup skill blob `07712a231e19c498391dd819417136c89e142b81`.

Unslop credit: adapted from Damir Sokolovsky (@heydamir), linked above, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); modifications apply AskFrankie branding and runtime limitations. Ponytail and Agent Reach use MIT; EGM and the reviewed Anthropic setup directory use Apache-2.0. No claim of official endorsement.

## Changes validated in this iteration

Social/ledger/forecast input parsing and experiment counts now reject collections, booleans and whitespace before arithmetic or recording. Numeric form strings remain supported; existing domain bounds remain.

Build output is recreated so removed pages/assets cannot remain in dist. Removed an unused duplicate social-worker update helper. Added focused regression tests for stale build output and invalid numeric inputs.

The next toolkit review adds typed API boundary coverage, protected enquiry-intake implementation and rollout SQL, static form accessibility fixes, and generated SEO checks. Current local application tests total 134 (104 OS, 30 website); both builds pass. See `docs/llm-toolkit.md` for scope and remaining hosted checks.
