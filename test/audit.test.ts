import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { auditDir, auditFile, auditUrl } from "../src/index.js";
import { runCli } from "../src/cli.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const passing = path.join(root, "examples", "passing-site");
const failing = path.join(root, "examples", "failing-site");

test("auditDir passes the clean fixture and fails the broken fixture", async () => {
  const pass = await auditDir(passing);
  assert.equal(pass.passed, true);
  assert.equal(pass.summary.errors, 0);
  assert.equal(pass.findings.some((item) => item.id === "LLMS_TXT_STATUS"), true);
  assert.equal(pass.findings.some((item) => item.id === "SITEMAP_STATUS"), true);

  const fail = await auditDir(failing);
  assert.equal(fail.passed, false);
  for (const id of ["BOT_SEARCH_BLOCKED", "HEADER_NOINDEX", "EMPTY_JS_SHELL", "JSONLD_INVALID"]) {
    assert.equal(fail.findings.some((item) => item.id === id), true, id);
  }
});

test("auditFile checks its own HTML and optional sibling metadata", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "geo-ready-lint-file-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const page = path.join(dir, "about.html");
  writeFileSync(page, readFileSync(path.join(passing, "index.html")));
  writeFileSync(path.join(dir, "index.html"), '<meta name="robots" content="noindex">');

  const pass = await auditFile(page);
  assert.equal(pass.mode, "file");
  assert.equal(pass.target, page);
  assert.equal(pass.passed, true);
  assert.equal(await runCli([page, "--json"]), 0);
  assert.equal((await auditDir(dir)).passed, false);

  writeFileSync(path.join(dir, "robots.txt"), "User-agent: OAI-SearchBot\nDisallow: /about.html\n");
  writeFileSync(path.join(dir, "llms.txt"), "# Local About Page\n");
  const blocked = await auditFile(page);
  assert.ok(blocked.findings.some((item) => item.id === "BOT_SEARCH_BLOCKED"));
  assert.ok(blocked.findings.some((item) => item.id === "LLMS_TXT_STATUS" && item.message.includes("starts with an H1")));
  assert.equal(await runCli([page]), 1);
  assert.equal(await runCli([path.join(dir, "missing.html"), "--json"]), 2);
});

test("CLI exit codes are 0, 1, and 2", async () => {
  assert.equal(await runCli([passing]), 0);
  assert.equal(await runCli([failing, "--json"]), 1);
  assert.equal(await runCli([]), 2);
  assert.equal(await runCli([path.join(root, "examples", "missing-site")]), 2);
});

test("--fail-on-warn changes the CLI verdict without changing findings", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "geo-ready-lint-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, "index.html"), "<h1>Missing description and JSON-LD</h1>");
  const report = await auditDir(dir);
  assert.equal(report.passed, true);
  assert.ok(report.summary.warnings > 0);

  let output = "";
  t.mock.method(console, "log", (text: string) => { output = text; });
  assert.equal(await runCli([dir, "--json"]), 0);
  assert.deepEqual(JSON.parse(output), report);
  assert.equal(await runCli([dir, "--json", "--fail-on-warn"]), 1);
  assert.deepEqual(JSON.parse(output), { ...report, passed: false });
  assert.equal(await runCli([dir, "--fail-on-warn"]), 1);
  assert.match(output, /^\[FAIL\]/);

  assert.equal(await runCli([passing, "--fail-on-warn"]), 0);
  assert.equal(await runCli([failing, "--fail-on-warn"]), 1);
  assert.equal(await runCli([path.join(dir, "missing"), "--fail-on-warn"]), 2);
  assert.equal(await runCli([dir, "--fail-on-info"]), 2);
});

test("auditUrl reads page HTML, robots.txt, llms.txt, and X-Robots-Tag", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/robots.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n");
      return;
    }
    if (req.url === "/llms.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("# Local Fixture\n\n> Offline URL-mode page.\n");
      return;
    }
    res.writeHead(200, { "content-type": "text/html", "x-robots-tag": "noindex" });
    res.end(`<!DOCTYPE html><html><head>
      <meta name="description" content="Fixture">
      <link rel="canonical" href="http://127.0.0.1/">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"http://127.0.0.1/"}</script>
    </head><body><h1>Fixture</h1><p>${"readable ".repeat(60)}</p></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const result = await auditUrl(`http://127.0.0.1:${address.port}/`, { timeout: 2000 });
    assert.equal(result.mode, "url");
    assert.equal(result.findings.some((item) => item.id === "HEADER_NOINDEX"), true);
    assert.equal(result.findings.some((item) => item.id === "ROBOTS_UNREACHABLE"), false);
    assert.equal(result.passed, false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test("auditUrl warns when robots.txt is unreachable", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/robots.txt" || req.url === "/llms.txt") {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!DOCTYPE html><html><head>
      <meta name="description" content="Fixture">
      <link rel="canonical" href="http://127.0.0.1/">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"http://127.0.0.1/"}</script>
    </head><body><h1>Fixture</h1><p>${"readable ".repeat(60)}</p></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const result = await auditUrl(`http://127.0.0.1:${address.port}/`, { timeout: 2000 });
    assert.equal(result.findings.some((item) => item.id === "ROBOTS_UNREACHABLE"), true);
    assert.equal(result.passed, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
