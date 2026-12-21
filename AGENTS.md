# AGENTS.md — `geo-ready-lint`

Read `SPEC.md` in full before changing code. This file is the contributing-agent contract for architecture, Charter rules, forbidden patterns, and the local gate.

## Architecture Boundaries

Keep v0.1.0 inside the shipped tree. Do not add modules that turn this utility into a crawler, renderer, or platform.

- `src/index.ts` — Public library exports (`auditUrl`, `auditDir`, `auditFile`) and shared types only.
- `src/cli.ts` — Argument parsing, human/`--json` formatting, and exit codes. No rule logic.
- `src/robots.ts` — Deterministic `robots.txt` parser and AI bot checks (`BOT_SEARCH_BLOCKED`, `BOT_TRAINING_BLOCKED`, `SITEMAP_STATUS`).
- `src/html.ts` — Raw HTML checks for headers/meta robots, JS-shell readiness, canonical, and JSON-LD, including `@graph` and top-level arrays and article author/freshness checks.
- `src/audit.ts` — Orchestrator for live URL mode (`fetch` of the page, `/robots.txt`, `/llms.txt`) and local directory/single HTML file modes.
- `test/robots.test.ts`, `test/html.test.ts`, `test/audit.test.ts` — `node:test` coverage. No live network in unit tests; URL-mode tests use a local HTTP server.
- `examples/passing-site/`, `examples/failing-site/`, `examples/run-examples.mjs` — Offline fixtures executed by `npm run check`.
- `scripts/lint.mjs` — Zero-dependency lint: no runtime `dependencies`, no forbidden imports, `src/` line ceiling.

Implement only the v0.1.0 rules in `SPEC.md`. Keep findings deterministic and hints to one plain-English sentence.

## Charter Rules (Non-Negotiable)

1. **Zero runtime dependencies.** Node.js 20+ built-ins only (`fetch`, `node:fs`, `node:path`, `node:url`, `node:util`). `package.json` must not grow a `dependencies` block. Dev dependencies stay limited to TypeScript and `@types/node`. Tests use `node:test`.
2. **600-line ceiling.** Total lines under `src/` must stay at or below 600 for v0.1.0. Prefer flat, readable functions over helpers, classes, or extra files.
3. **Single-command local gate.** `npm run check` runs `lint -> typecheck -> test -> build`. Every step must exit `0`. Do not add live network calls to this gate.
4. **Deterministic CLI.** Support `--json`. Exit codes: `0` pass (warnings allowed by default, info always allowed), `1` one or more `error` findings or a warning with `--fail-on-warn`, `2` runtime, network, or invalid-argument error.
5. **3-file context contract.** Keep `README.md` (humans, quiet Yosr AI footer), `llms.txt` (`llmstxt.org` v2), and this file in sync when flags, rules, or exit codes change. Do not edit `SPEC.md` without Tech Lead sign-off.

## Forbidden Patterns

- No Playwright, Puppeteer, or any headless browser / rendered DOM diffing.
- No multi-page crawling or recursive sitemap traversal.
- No LLM APIs, prompt-visibility scoring, telemetry, or external SaaS calls.
- No config files (`geo-ready.config.json`) or HTML/PDF report exporters.
- No runtime npm packages, including HTML/robots parsers.
- No `any`. Use TypeScript `strict` types and explicit `.js` extensions on relative ESM imports.
- No Yosr AI proprietary code.

Respect every Non-Goal in `SPEC.md`. If a request would breach scope or the line ceiling, stop and report it instead of expanding the tool.

## Local Verification Gate

Run this before finishing any task or opening a PR:

```bash
npm run check
```

This runs: `lint` (`node scripts/lint.mjs`) → `typecheck` (`tsc --noEmit`) → `test` (`node --test` plus offline `examples/run-examples.mjs`) → `build` (`tsc`).
