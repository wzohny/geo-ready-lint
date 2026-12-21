import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { inspectHtml } from "./html.js";
import { inspectRobots } from "./robots.js";

export type Severity = "error" | "warn" | "info";
export type AuditMode = "url" | "dir" | "file";

export interface AuditOptions {
  timeout?: number;
}

export interface Finding {
  id: string;
  severity: Severity;
  message: string;
  hint: string;
}

export interface AuditResult {
  target: string;
  mode: AuditMode;
  passed: boolean;
  summary: { errors: number; warnings: number; info: number };
  findings: Finding[];
}

export class AuditInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditInputError";
  }
}

const DEFAULT_TIMEOUT = 8000;
const FINDING_ORDER = [
  "BOT_SEARCH_BLOCKED",
  "HEADER_NOINDEX",
  "ROBOTS_UNREACHABLE",
  "BOT_TRAINING_BLOCKED",
  "EMPTY_JS_SHELL",
  "MISSING_H1",
  "MISSING_META_DESC",
  "JSONLD_INVALID",
  "JSONLD_MISSING",
  "CANONICAL_MISSING",
  "ENTITY_SIGNALS_WEAK",
  "LLMS_TXT_STATUS",
  "SITEMAP_STATUS",
];

function finding(id: string, severity: Severity, message: string, hint: string): Finding {
  return { id, severity, message, hint };
}

function llmsStatus(text: string | null, label: string): Finding {
  if (text === null) {
    return finding("LLMS_TXT_STATUS", "info", `${label} was not found.`, "Add an llms.txt file that starts with an H1 if you want agents to discover a concise site summary.");
  }
  const first = text.replace(/^\uFEFF/, "").split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  if (first.startsWith("# ")) {
    return finding("LLMS_TXT_STATUS", "info", `${label} exists and starts with an H1 heading.`, "Keep the llms.txt H1 and summary current so agents can use the file in one fetch.");
  }
  return finding("LLMS_TXT_STATUS", "info", `${label} exists but does not start with an H1 heading.`, "Start llms.txt with a Markdown H1 title so agents can recognize the file.");
}

function finalize(target: string, mode: AuditMode, findings: Finding[]): AuditResult {
  findings.sort((a, b) => FINDING_ORDER.indexOf(a.id) - FINDING_ORDER.indexOf(b.id));
  const summary = {
    errors: findings.filter((item) => item.severity === "error").length,
    warnings: findings.filter((item) => item.severity === "warn").length,
    info: findings.filter((item) => item.severity === "info").length,
  };
  return { target, mode, passed: summary.errors === 0, summary, findings };
}

async function fetchTimed(url: string, timeout: number): Promise<Response> {
  return fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeout),
    headers: { "user-agent": "geo-ready-lint/0.1.3" },
  });
}

async function fetchOptional(url: string, timeout: number): Promise<{ ok: boolean; body: string | null }> {
  try {
    const response = await fetchTimed(url, timeout);
    if (!response.ok) return { ok: false, body: null };
    return { ok: true, body: await response.text() };
  } catch {
    return { ok: false, body: null };
  }
}

function readOptional(filePath: string): string | null {
  return existsSync(filePath) ? readFileSync(filePath, "utf8") : null;
}

export async function auditUrl(url: string, options?: AuditOptions): Promise<AuditResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AuditInputError(`Invalid URL: ${url}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AuditInputError(`URL must use http:// or https://: ${url}`);
  }

  const timeout = options?.timeout ?? DEFAULT_TIMEOUT;
  let page: Response;
  try {
    page = await fetchTimed(url, timeout);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new AuditInputError(`Failed to fetch ${url}: ${detail}`);
  }
  if (!page.ok) throw new AuditInputError(`Page returned HTTP ${page.status} for ${url}`);

  const html = await page.text();
  const robotsHeader = page.headers.get("x-robots-tag") ?? undefined;
  const robots = await fetchOptional(new URL("/robots.txt", parsed.origin).href, timeout);
  const llms = await fetchOptional(new URL("/llms.txt", parsed.origin).href, timeout);
  const findings = [
    ...inspectHtml(html, robotsHeader ? { live: true, robotsHeader } : { live: true }),
    ...inspectRobots(robots.ok ? robots.body : null, parsed.pathname || "/"),
    llmsStatus(llms.ok ? llms.body : null, "/llms.txt"),
  ];
  if (!robots.ok) {
    findings.push(finding("ROBOTS_UNREACHABLE", "warn", "robots.txt is missing or did not return HTTP 200.", "Publish a reachable robots.txt at the site root so crawler access rules are explicit."));
  }
  return finalize(url, "url", findings);
}

function auditLocal(target: string, filePath: string, mode: "dir" | "file"): AuditResult {
  const parent = path.dirname(filePath);
  return finalize(target, mode, [
    ...inspectHtml(readFileSync(filePath, "utf8"), { live: false }),
    ...inspectRobots(readOptional(path.join(parent, "robots.txt")), mode === "dir" ? "/" : `/${path.basename(filePath)}`),
    llmsStatus(readOptional(path.join(parent, "llms.txt")), "llms.txt"),
  ]);
}

export async function auditDir(dirPath: string, _options?: AuditOptions): Promise<AuditResult> {
  const resolved = path.resolve(dirPath);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new AuditInputError(`Directory not found: ${dirPath}`);
  }
  const indexPath = path.join(resolved, "index.html");
  if (!existsSync(indexPath)) throw new AuditInputError(`Missing index.html in ${dirPath}`);

  return auditLocal(dirPath, indexPath, "dir");
}

export async function auditFile(filePath: string, _options?: AuditOptions): Promise<AuditResult> {
  const resolved = path.resolve(filePath);
  if (path.extname(resolved).toLowerCase() !== ".html" || !statSync(resolved, { throwIfNoEntry: false })?.isFile()) {
    throw new AuditInputError(`HTML file not found: ${filePath}`);
  }
  return auditLocal(filePath, resolved, "file");
}
