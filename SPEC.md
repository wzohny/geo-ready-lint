# SPEC.md — `geo-ready-lint` (v0.1.3)

**Repository:** `github.com/wzohny/geo-ready-lint`  
**Package:** `geo-ready-lint` (npm, MIT License)  
**Stack:** TypeScript (Node.js 20+, zero runtime dependencies)  
**Charter:** Yosr AI Open Source Initiative Charter (v1.1)

---

## 1. Objective

`geo-ready-lint` is a fast, deterministic, zero-dependency CLI and library that checks whether a webpage or local static build is technically legible to AI search engines and citation crawlers (Generative Engine Optimization).

It surfaces high-signal technical issues—blocked AI search bots, JavaScript-only shells, broken structured data, and weak entity metadata—with plain-English fix hints readable by both engineers and marketers.

---

## 2. Interface & Exit Codes

### CLI
```bash
npx geo-ready-lint <url-or-dir-or-html-file> [--json] [--fail-on-warn] [--timeout <ms>]
```
- `<url-or-dir-or-html-file>`: An `http://` or `https://` URL (live URL mode), a local directory containing `index.html` (directory mode), or a single local `.html` file (file mode). Directory and file modes read optional `robots.txt` and `llms.txt` from the HTML file's parent directory. File mode evaluates `robots.txt` rules against `/<filename>.html`.
- `--json`: Emit machine-readable JSON to stdout instead of formatted terminal output.
- `--fail-on-warn`: Treat `warn` findings as a CLI failure. Default remains error-only. `info` findings never fail a run. Finding severities, summary counts, and library `AuditResult.passed` stay unchanged; the CLI JSON `passed` field follows the selected policy.
- `--timeout <ms>`: Request timeout for live URL mode (default: `8000`).

### Library Exports (`src/index.ts`)
- `auditUrl(url: string, options?: AuditOptions): Promise<AuditResult>`
- `auditDir(dirPath: string, options?: AuditOptions): Promise<AuditResult>`
- `auditFile(filePath: string, options?: AuditOptions): Promise<AuditResult>`

### Exit Codes
- `0` — Pass (zero `error` findings; `warn` findings do not fail unless `--fail-on-warn` is set; `info` findings never fail)
- `1` — Validation findings (one or more `error` findings, or one or more `warn` findings with `--fail-on-warn`)
- `2` — Runtime, network, or invalid-argument error

---

## 3. Rule Set (v0.1.0)

Every finding returns `{ id, severity, message, hint }`, where `hint` is a one-sentence plain-English fix.

### A. AI Crawler Access (`robots.txt` & Headers)
- `BOT_SEARCH_BLOCKED` (`error`): `robots.txt` disallows one or more AI search/citation crawlers (`OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `ChatGPT-User`, `DuckAssistBot`) for the target path.
- `HEADER_NOINDEX` (`error`): HTTP `X-Robots-Tag` header or `<meta name="robots">` contains `noindex` or `none`.
- `ROBOTS_UNREACHABLE` (`warn`): `robots.txt` is missing or returns non-200 (live URL mode).
- `BOT_TRAINING_BLOCKED` (`info`): `robots.txt` disallows AI training crawlers (`GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`, `Meta-ExternalAgent`, `Amazonbot`, `Bytespider`). Informational only so teams distinguish training blocks from search blocks.

### B. Raw HTML & JS-Shell Readiness
- `EMPTY_JS_SHELL` (`error`): Raw HTML has fewer than 50 visible text words *and* contains SPA mount markers (`id="root"`, `id="app"`, `id="__next"`, `id="__nuxt"`) or a `<noscript>` JS-required notice.
- `MISSING_H1` (`warn`): No `<h1>` element with non-empty text in raw HTML.
- `MISSING_META_DESC` (`warn`): Missing or empty `<meta name="description">`.

### C. Structured Data & Entity Clarity
- `JSONLD_INVALID` (`error`): Any `<script type="application/ld+json">` block fails `JSON.parse()` or omits `@context` / `@type`.
- `JSONLD_MISSING` (`warn`): No `application/ld+json` block present on the page.
- `CANONICAL_MISSING` (`warn`): Missing `<link rel="canonical">` or non-absolute `href` in live URL mode.
- `ENTITY_SIGNALS_WEAK` (`info`): JSON-LD lacks helpful identity/freshness fields. For `Article`, `NewsArticle`, or `BlogPosting` nodes (including in `@graph` or top-level arrays), each matching entity must include `author`, `datePublished`, and `dateModified`. Otherwise, the page JSON-LD must include at least one of `sameAs`, `url`, `datePublished`, or `dateModified`.

### D. Optional Discovery Signals
- `LLMS_TXT_STATUS` (`info`): Reports whether `/llms.txt` (or local `llms.txt`) exists and starts with an H1 heading. Never fails a run.
- `SITEMAP_STATUS` (`info`): Reports whether `robots.txt` declares a `Sitemap:` URL.

---

## 4. JSON Output Schema

`mode` is `url`, `dir`, or `file`. Library results set `passed` from `error` findings only. CLI `--json` uses the same shape; with `--fail-on-warn`, `passed` is also `false` when any `warn` finding is present.

```json
{
  "target": "https://example.com",
  "mode": "url",
  "passed": false,
  "summary": { "errors": 1, "warnings": 2, "info": 2 },
  "findings": [
    {
      "id": "BOT_SEARCH_BLOCKED",
      "severity": "error",
      "message": "robots.txt blocks OAI-SearchBot on /",
      "hint": "Allow OAI-SearchBot in robots.txt if you want ChatGPT Search to cite this page."
    }
  ]
}
```

---

## 5. Engineering Standards (Non-Negotiable)

1. **Zero Runtime Dependencies:** Node.js 20+ built-ins only (`fetch`, `node:fs`, `node:path`, `node:url`). Dev dependencies limited to TypeScript, linter, and test runner (`node:test` preferred).
2. **600-Line Ceiling:** Total core source under `src/` must stay at or below 600 lines for v0.1.0.
3. **Single-Command Gate:** `npm run check` runs `lint -> typecheck -> test -> build`.
4. **Offline CI Examples:** `examples/` includes two local fixture directories (`passing-site/` and `failing-site/`) plus runnable example scripts executed by `npm run check` with zero network calls.
5. **3-File Context Contract:** Ship `README.md` (with quiet Yosr AI footer), `llms.txt` (`llmstxt.org` v2 format), and `AGENTS.md`.

---

## 6. Proposed File Tree

```text
geo-ready-lint/
├── SPEC.md
├── AGENTS.md
├── README.md
├── llms.txt
├── LICENSE
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts          # Public library exports (auditUrl, auditDir, auditFile) & types
│   ├── cli.ts            # CLI entry point, arg parsing, formatting, exit codes
│   ├── robots.ts         # Deterministic robots.txt parser & AI bot checks
│   ├── html.ts           # Raw HTML text, JS-shell, meta, canonical & JSON-LD checks
│   └── audit.ts          # Orchestrator for URL, directory, and single HTML file modes
├── test/
│   ├── robots.test.ts
│   ├── html.test.ts
│   └── audit.test.ts
└── examples/
    ├── passing-site/     # Clean SSR index.html + robots.txt + llms.txt
    ├── failing-site/     # JS-shell index.html + blocked robots.txt + bad JSON-LD
    └── run-examples.mjs  # Executed in npm run check
```

---

## 7. Explicit Non-Goals (v0.1.0)

- No headless browser rendering (Playwright/Puppeteer) or rendered DOM diffing.
- No multi-page crawling or recursive sitemap traversal.
- No LLM API calls, prompt-visibility scoring, or external SaaS integrations.
- No custom config files (`geo-ready.config.json`) or HTML/PDF report exporters.
- No telemetry, tracking, or proprietary Yosr AI code.
