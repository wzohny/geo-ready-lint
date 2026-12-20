# geo-ready-lint

Zero-dependency CLI and library that checks whether a webpage or local static build is technically legible to AI search engines and citation crawlers.

## Quickstart

```bash
npx geo-ready-lint https://example.com
npx geo-ready-lint ./dist --json
```

Audit a live `http://` or `https://` URL, or a local directory that contains `index.html` and optional `robots.txt` / `llms.txt`.

## CLI Options

- `<url-or-dir>`: Live URL or local directory
- `--json`: Machine-readable JSON on stdout
- `--fail-on-warn`: Fail on warnings as well as errors, for example `npx geo-ready-lint ./dist --fail-on-warn`
- `--timeout <ms>`: Live URL request timeout (default: `8000`)
- `--help`, `-h`: Print usage
- `--version`, `-v`: Print package version

## Library

```ts
import { auditDir, auditUrl } from "geo-ready-lint";

const live = await auditUrl("https://example.com");
const local = await auditDir("./dist");
```

## Rules (v0.1.0)

| ID | Severity | What it checks |
| :--- | :--- | :--- |
| `BOT_SEARCH_BLOCKED` | error | `robots.txt` blocks `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, or `ChatGPT-User` |
| `HEADER_NOINDEX` | error | `X-Robots-Tag` or `<meta name="robots">` contains `noindex` or `none` |
| `ROBOTS_UNREACHABLE` | warn | Live `robots.txt` is missing or not HTTP 200 |
| `BOT_TRAINING_BLOCKED` | info | `robots.txt` blocks `GPTBot`, `ClaudeBot`, `Google-Extended`, or `CCBot` |
| `EMPTY_JS_SHELL` | error | Fewer than 50 visible words plus an SPA mount node or JS-required `<noscript>` |
| `MISSING_H1` | warn | No `<h1>` with visible text in raw HTML |
| `MISSING_META_DESC` | warn | Missing or empty meta description |
| `JSONLD_INVALID` | error | JSON-LD fails to parse or omits `@context` / `@type` (`@graph` and top-level arrays are accepted) |
| `JSONLD_MISSING` | warn | No `application/ld+json` block |
| `CANONICAL_MISSING` | warn | Missing canonical link, or a non-absolute `href` in live URL mode |
| `ENTITY_SIGNALS_WEAK` | info | JSON-LD lacks `sameAs`, `url`, `datePublished`, and `dateModified` |
| `LLMS_TXT_STATUS` | info | Whether `llms.txt` exists and starts with an H1 |
| `SITEMAP_STATUS` | info | Whether `robots.txt` declares a `Sitemap:` URL |

## Exit Codes

- `0`: Pass (warnings pass by default; informational findings always pass)
- `1`: One or more errors, or a warning when `--fail-on-warn` is set
- `2`: Runtime, network, or invalid-argument error

The CLI's `PASS`/`FAIL` label and JSON `passed` field follow the selected policy. The flag does not change finding severities, counts or library results.

## Development

```bash
npm install
npm run check
```

`npm run check` runs `lint -> typecheck -> test -> build`. Unit tests and `examples/` stay offline.

---

Built by Wael Zohny — crafting simple, deterministic AI tools at [Yosr AI](https://yosr.ai).
