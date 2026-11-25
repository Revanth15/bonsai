import { test, expect } from "@playwright/test";
const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{background:rgb(242,250,240)}</style></head><body><h1>Browser fixture</h1><button id="increment">Increment</button><output id="count"></output><output id="isolation"></output><script>
const key='html-daemon-browser-fixture';let n=Number(localStorage.getItem(key)||0);document.querySelector('#count').textContent=n;document.querySelector('#increment').onclick=()=>{localStorage.setItem(key,String(++n));document.querySelector('#count').textContent=n;};try{parent.document.body;document.querySelector('#isolation').textContent='unsafe';}catch{document.querySelector('#isolation').textContent='isolated';}
</script></body></html>`;
test("admin upload, preview, storage, rename, replace, download and delete", async ({
  page,
  request,
  context,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "HTML Daemon home" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Upload HTML/ })).toBeVisible();
  await page.locator("#upload-file").setInputFiles({
    name: "fixture.html",
    mimeType: "text/html",
    buffer: Buffer.from(html),
  });
  await expect(page.locator("#message")).toHaveText("Document saved.");
  const viewUrl = await page.locator("#open").getAttribute("href");
  expect(viewUrl).toContain("localhost:8788/d/");
  const id = viewUrl!.split("/").at(-1)!;
  const frame = page.frameLocator("#preview");
  await expect(
    frame.getByRole("heading", { name: "Browser fixture" }),
  ).toBeVisible();
  await expect(frame.locator("body")).toHaveCSS(
    "background-color",
    "rgb(242, 250, 240)",
  );
  await expect(frame.locator("#isolation")).toHaveText("isolated");
  await frame.getByRole("button", { name: "Increment" }).click();
  await expect(frame.locator("#count")).toHaveText("1");
  await page.locator("#refresh").click();
  await expect(frame.locator("#count")).toHaveText("1");
  await page.locator("#rename").click();
  await page.locator("#rename-title").fill("<img src=x onerror=alert(1)>");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#title")).toHaveText(
    "<img src=x onerror=alert(1)>",
  );
  await expect(page.locator("#title img")).toHaveCount(0);
  const downloaded = await request.get(`/v1/documents/${id}/content`);
  expect((await downloaded.body()).equals(Buffer.from(html))).toBe(true);
  await page.locator("#replace-file").setInputFiles({
    name: "new.html",
    mimeType: "text/html",
    buffer: Buffer.from(html.replace("Browser fixture", "Updated fixture")),
  });
  await expect(
    frame.getByRole("heading", { name: "Updated fixture" }),
  ).toBeVisible();
  await expect(frame.locator("#count")).toHaveText("1");
  const downloads: string[] = [];
  page.on("download", (download) =>
    downloads.push(download.suggestedFilename()),
  );
  const [standalone] = await Promise.all([
    context.waitForEvent("page"),
    page.locator("#open").click(),
  ]);
  standalone.on("download", (download) =>
    downloads.push(download.suggestedFilename()),
  );
  await expect(
    standalone.getByRole("heading", { name: "Updated fixture" }),
  ).toBeVisible();
  expect(standalone.url()).toBe(viewUrl);
  expect(downloads).toEqual([]);
  await standalone.close();
  await page.locator("#delete").click();
  await page.getByRole("button", { name: "Delete file", exact: true }).click();
  await expect(page.locator("#message")).toHaveText("Document deleted.");
  expect((await request.get(viewUrl!)).status()).toBe(404);
});
test("content sandbox blocks parent navigation and outside network requests", async ({
  page,
  request,
}) => {
  const body = html.replace(
    "</body>",
    `<script>fetch('https://example.com/escape').catch(()=>document.body.dataset.network='blocked');try{top.location='https://example.com/escape'}catch{document.body.dataset.navigation='blocked'}</script></body>`,
  );
  const response = await request.post("/v1/documents", {
    data: { title: "Isolation test", filename: "isolation.html", html: body },
  });
  const doc = await response.json();
  try {
    await page.goto("/");
    await page
      .getByRole("button", { name: "Isolation test", exact: false })
      .click();
    const frame = page.frameLocator("#preview");
    await expect(frame.locator("body")).toHaveAttribute(
      "data-network",
      "blocked",
    );
    await expect(frame.locator("body")).toHaveAttribute(
      "data-navigation",
      "blocked",
    );
    expect(page.url()).toBe("http://localhost:8787/");
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});
test("documents can trigger client-side blob downloads in preview and standalone views", async ({
  page,
  request,
  context,
}) => {
  const downloadHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body><h1>Report</h1><button id="export">Download report</button><script>
document.querySelector('#export').onclick=()=>{const blob=new Blob([JSON.stringify({ok:true})],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='report.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
</script></body></html>`;
  const response = await request.post("/v1/documents", {
    data: {
      title: "Download test",
      filename: "download-test.html",
      html: downloadHtml,
    },
  });
  const doc = await response.json();
  try {
    await page.goto("/");
    await page
      .getByRole("button", { name: "Download test", exact: false })
      .click();
    const frame = page.frameLocator("#preview");
    await expect(frame.getByRole("heading", { name: "Report" })).toBeVisible();
    const [previewDownload] = await Promise.all([
      page.waitForEvent("download"),
      frame.getByRole("button", { name: "Download report" }).click(),
    ]);
    expect(previewDownload.suggestedFilename()).toBe("report.json");
    const [standalone] = await Promise.all([
      context.waitForEvent("page"),
      page.locator("#open").click(),
    ]);
    await expect(
      standalone.getByRole("heading", { name: "Report" }),
    ).toBeVisible();
    const [standaloneDownload] = await Promise.all([
      standalone.waitForEvent("download"),
      standalone.getByRole("button", { name: "Download report" }).click(),
    ]);
    expect(standaloneDownload.suggestedFilename()).toBe("report.json");
    await standalone.close();
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});
test("sidebar can be collapsed, expanded, and persists across reloads", async ({
  page,
}) => {
  await page.goto("/");
  const sidebar = page.locator("#library");
  const toggle = page.locator("#toggle-sidebar");
  await expect(sidebar).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveAttribute("aria-label", "Collapse sidebar");
  await toggle.click();
  await expect(sidebar).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("aria-label", "Expand sidebar");
  await page.reload();
  await expect(sidebar).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(sidebar).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});
