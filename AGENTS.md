# AskFrankie project instructions

Read [docs/engineering-toolkit.md](docs/engineering-toolkit.md) before engineering changes. Use the AskFrankie Engineering personal workflow when available, and this repository guide as fallback.
Read [docs/llm-toolkit.md](docs/llm-toolkit.md) to choose other relevant saved workflows. Load a few matching modules, not the entire catalogue; executable integrations still require their actual runtimes and access.

Run `npm test`, `npm run build` and Node syntax checks for changed JavaScript modules.

Reproduce bugs, keep domain-specific validation, reuse shared behavior and verify affected callers. Use synthetic data. Report actual checks and limitations. Preserve Client 000 binding, tenant isolation, approved branding and all existing founder release/authorization controls.

Use the current development branch and check its actual head before writes. Do not overwrite concurrent work or merge/deploy through an incidental maintenance change.
