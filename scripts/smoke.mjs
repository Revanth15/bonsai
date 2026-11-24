// Exercises the deployed API and bundled skill, and removes only its own fixture.
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const base = process.argv[2];
if (!base)
  throw new Error("Usage: node scripts/smoke.mjs https://ADMIN-ORIGIN");
const directory = await mkdtemp(join(tmpdir(), "html-daemon-smoke-"));
const helper = "skills/html-daemon/scripts/html_daemon.py";
function client(...args) {
  const result = spawnSync("python3", [helper, "--base-url", base, ...args], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    // A write may succeed before checksum verification fails. Retain its ID for cleanup.
    for (const line of result.stderr.split("\n")) {
      try {
        const saved = JSON.parse(line);
        if (saved.savedId) doc = { id: saved.savedId };
      } catch {
        /* A helper diagnostic need not be JSON. */
      }
    }
    throw new Error(result.stderr);
  }
  return JSON.parse(result.stdout);
}
let doc, browser;
try {
  const file = join(directory, "smoke.html");
  const html =
    '\uFEFF<!doctype html><meta charset="utf-8"><style>h1{color:rgb(20,100,40)}</style><h1>Live smoke fixture</h1><button id="count">Count</button><output id="value"></output><script>const key="html-daemon:"+location.pathname+":smoke";let n=Number(localStorage.getItem(key)||0);const out=document.querySelector("#value");out.textContent=n;document.querySelector("#count").onclick=()=>{localStorage.setItem(key,String(++n));out.textContent=n;};</script>';
  await writeFile(file, html);
  doc = client("upload", file, "--title", "HTML Daemon smoke " + Date.now());
  assert.equal(doc.verified, true);
  const found = client("list", "--search", doc.title);
  assert.equal(found.documents[0].id, doc.id);
  const downloaded = join(directory, "download.html");
  client("download", doc.id, downloaded);
  assert.equal(await readFile(downloaded, "utf8"), html);
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.on("requestfailed", (request) =>
    console.error(
      JSON.stringify({
        url: request.url(),
        failure: request.failure()?.errorText,
      }),
    ),
  );
  await page.goto(base);
  await page.getByRole("button", { name: doc.title, exact: false }).click();
  const frame = page.frameLocator("#preview");
  await frame.getByRole("heading", { name: "Live smoke fixture" }).waitFor();
  await frame.locator("#count").click();
  assert.equal(await frame.locator("#value").textContent(), "1");
  await page.locator("#refresh").click();
  await frame.locator("#count").waitFor();
  assert.equal(await frame.locator("#value").textContent(), "1");
  doc = client(
    "rename",
    doc.id,
    "--title",
    "Renamed smoke fixture",
    "--version",
    String(doc.version),
  );
  await writeFile(
    file,
    html.replace("Live smoke fixture", "Updated smoke fixture"),
  );
  doc = client("replace", doc.id, file, "--version", String(doc.version));
  assert.equal(doc.verified, true);
  const stale = await fetch(base + "/v1/documents/" + doc.id, {
    method: "DELETE",
    headers: { "If-Match": '"1"' },
  });
  assert.equal(stale.status, 412);
  const saved = client("get", doc.id);
  assert.equal(saved.version, 3);
  client("delete", doc.id, "--version", String(doc.version));
  const viewUrl = doc.viewUrl;
  doc = undefined;
  assert.equal((await fetch(viewUrl)).status, 404);
  console.log(
    JSON.stringify({
      base,
      api: true,
      skill: true,
      inlineScripts: true,
      localStorage: true,
      conditionalWrites: true,
      fixtureDeleted: true,
    }),
  );
} finally {
  if (browser) await browser.close();
  if (doc) {
    const current = client("get", doc.id);
    client("delete", doc.id, "--version", String(current.version));
  }
  await rm(directory, { recursive: true, force: true });
}
