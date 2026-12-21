#!/usr/bin/env node
import { readFileSync, realpathSync, statSync } from "node:fs";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { AuditInputError, auditDir, auditFile, auditUrl, type AuditResult } from "./audit.js";

const USAGE = `Usage: geo-ready-lint <url-or-dir-or-html-file> [--json] [--fail-on-warn] [--timeout <ms>]

  --json           Emit machine-readable JSON
  --fail-on-warn   Fail on warnings as well as errors
  --timeout <ms>   Live URL timeout (default: 8000)
  -h, --help       Print usage
  -v, --version    Print package version`;

function packageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.1.2";
  } catch {
    return "0.1.2";
  }
}

function formatHuman(result: AuditResult): string {
  const status = result.passed ? "PASS" : "FAIL";
  const lines = [
    `[${status}] ${result.target} (${result.mode}) errors=${result.summary.errors} warnings=${result.summary.warnings} info=${result.summary.info}`,
  ];
  for (const item of result.findings) {
    lines.push(`  ${item.severity.toUpperCase()} [${item.id}] ${item.message}`);
    lines.push(`    ${item.hint}`);
  }
  return lines.join("\n");
}

export async function runCli(argv: string[]): Promise<0 | 1 | 2> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: "boolean", default: false },
        "fail-on-warn": { type: "boolean", default: false },
        timeout: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    console.error(USAGE);
    return 2;
  }

  if (parsed.values.help) {
    console.log(USAGE);
    return 0;
  }
  if (parsed.values.version) {
    console.log(packageVersion());
    return 0;
  }

  const target = parsed.positionals[0];
  if (!target || parsed.positionals.length > 1) {
    console.error(USAGE);
    return 2;
  }

  let timeout = 8000;
  if (parsed.values.timeout !== undefined) {
    timeout = Number(parsed.values.timeout);
    if (!Number.isFinite(timeout) || timeout <= 0) {
      console.error("Error: --timeout must be a positive number of milliseconds.");
      return 2;
    }
  }

  try {
    const isUrl = /^https?:\/\//i.test(target);
    const isHtmlFile = !isUrl && extname(target).toLowerCase() === ".html"
      && !statSync(target, { throwIfNoEntry: false })?.isDirectory();
    const audit = isUrl
      ? await auditUrl(target, { timeout })
      : isHtmlFile ? await auditFile(target) : await auditDir(target, { timeout });
    const result = parsed.values["fail-on-warn"] && audit.summary.warnings > 0
      ? { ...audit, passed: false }
      : audit;
    console.log(parsed.values.json ? JSON.stringify(result, null, 2) : formatHuman(result));
    return result.passed ? 0 : 1;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (parsed.values.json) {
      console.log(JSON.stringify({ error: message }, null, 2));
    } else {
      console.error(`Error: ${message}`);
    }
    return 2;
  }
}

let isMain = false;
if (process.argv[1]) {
  try {
    isMain = import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    isMain = false;
  }
}
if (isMain) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
