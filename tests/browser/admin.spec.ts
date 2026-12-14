import { test, expect, type Page } from "@playwright/test";

let userCounter = 0;

async function signUpInBrowser(page: Page) {
  const email = `e2e-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `E2E User ${userCounter}`,
      email,
      password: "e2e-password-12345",
    },
  });
  expect(res.status()).toBe(200);
  const settingsRes = await page.request.patch("/v1/account/settings", {
    data: { onboardingCompletedAt: new Date().toISOString() },
  });
  expect(settingsRes.status()).toBe(200);
  return { email };
}

test.beforeEach(async ({ page }) => {
  await signUpInBrowser(page);
});

const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{background:rgb(242,250,240)}</style></head><body><h1>Browser fixture</h1><button id="increment">Increment</button><output id="count"></output><output id="isolation"></output><script>
const key='html-daemon-browser-fixture';let n=Number(localStorage.getItem(key)||0);document.querySelector('#count').textContent=n;document.querySelector('#increment').onclick=()=>{localStorage.setItem(key,String(++n));document.querySelector('#count').textContent=n;};try{parent.document.body;document.querySelector('#isolation').textContent='unsafe';}catch{document.querySelector('#isolation').textContent='isolated';}
</script></body></html>`;
test("admin upload, preview, storage, rename, replace, download and delete", async ({
  page,
  context,
}) => {
  const request = page.request;
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Bonsai home" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Upload HTML/ })).toBeVisible();
  await page.locator("#upload-file").setInputFiles({
    name: "fixture.html",
    mimeType: "text/html",
    buffer: Buffer.from(html),
  });
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "Document saved." }),
  ).toBeVisible();
  await expect(page.locator("[data-sonner-toaster]")).toHaveAttribute(
    "data-y-position",
    "top",
  );
  await expect(page.locator("[data-sonner-toaster]")).toHaveAttribute(
    "data-x-position",
    "center",
  );
  await expect(page.locator("#open")).toHaveAttribute(
    "href",
    /localhost:8788\/d\/.*\?vt=/,
  );
  const viewUrl = await page.locator("#open").getAttribute("href");
  expect(viewUrl).toContain("localhost:8788/d/");
  const id = new URL(viewUrl!).pathname.split("/").at(-1)!;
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
  await page.locator("#more-actions").click();
  await page.locator("#delete").click();
  await page.getByRole("button", { name: "Delete file", exact: true }).click();
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "Document deleted." }),
  ).toBeVisible();
  expect((await request.get(viewUrl!)).status()).toBe(404);
});
test("content sandbox blocks parent navigation and outside network requests", async ({
  page,
}) => {
  const request = page.request;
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
    expect(page.url()).toBe(`http://localhost:8787/documents/${doc.id}`);
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});
test("documents can trigger client-side blob downloads in preview and standalone views", async ({
  page,
  context,
}) => {
  const request = page.request;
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
test("documents can open window.confirm dialogs in preview and standalone views", async ({
  page,
  context,
}) => {
  const request = page.request;
  const modalHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body><h1>Modal test</h1><button id="ask">Confirm action</button><output id="result">idle</output><script>
document.querySelector('#ask').onclick=()=>{document.querySelector('#result').textContent=window.confirm('Proceed?')?'confirmed':'cancelled';};
</script></body></html>`;
  const response = await request.post("/v1/documents", {
    data: {
      title: "Modal test",
      filename: "modal-test.html",
      html: modalHtml,
    },
  });
  const doc = await response.json();
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  try {
    await page.goto(`/documents/${doc.id}`);
    const frame = page.frameLocator("#preview");
    await expect(
      frame.getByRole("heading", { name: "Modal test" }),
    ).toBeVisible();

    page.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe("confirm");
      expect(dialog.message()).toBe("Proceed?");
      await dialog.accept();
    });
    await frame.locator("#ask").click();
    await expect(frame.locator("#result")).toHaveText("confirmed");

    page.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe("confirm");
      await dialog.dismiss();
    });
    await frame.locator("#ask").click();
    await expect(frame.locator("#result")).toHaveText("cancelled");

    const [standalone] = await Promise.all([
      context.waitForEvent("page"),
      page.locator("#open").click(),
    ]);
    await expect(
      standalone.getByRole("heading", { name: "Modal test" }),
    ).toBeVisible();
    standalone.once("dialog", async (dialog) => {
      expect(dialog.type()).toBe("confirm");
      expect(dialog.message()).toBe("Proceed?");
      await dialog.accept();
    });
    await standalone.locator("#ask").click();
    await expect(standalone.locator("#result")).toHaveText("confirmed");
    await standalone.close();

    expect(consoleErrors).toEqual([]);
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});
test("sidebar can be collapsed, expanded, and persists across reloads", async ({
  page,
}) => {
  const request = page.request;
  const doc = await (
    await request.post("/v1/documents", {
      data: {
        title: "Peek sidebar fixture",
        filename: "peek.html",
        html: "<!doctype html><html><body><h1>Peek Target</h1></body></html>",
      },
    })
  ).json();
  const secondDoc = await (
    await request.post("/v1/documents", {
      data: {
        title: "Second peek fixture",
        filename: "peek-two.html",
        html: "<!doctype html><html><body><h1>Second Peek Target</h1></body></html>",
      },
    })
  ).json();
  try {
    await page.goto("/");
    const sidebar = page.locator("#library");
    const toggle = page.locator("#toggle-sidebar");
    await expect(sidebar).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveAttribute("aria-label", "Collapse sidebar");
    await expect(toggle.locator("svg")).toHaveAttribute("data-state", "open");
    await toggle.click();
    await expect(sidebar).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAttribute("aria-label", "Expand sidebar");
    await expect(toggle.locator("svg")).toHaveAttribute("data-state", "closed");

    // Hovering the left edge while collapsed reveals the floating peek sidebar.
    // Clicking pages opens them underneath without closing the peek sidebar until the pointer leaves.
    const peek = page.locator("#sidebar-peek");
    await expect(peek).toBeHidden();
    await page.locator("#sidebar-peek-zone").hover();
    await expect(peek).toBeVisible();
    await expect(
      peek.getByRole("button", { name: "Dock sidebar" }).locator("svg"),
    ).toHaveAttribute("data-state", "closed");
    await peek
      .getByRole("button", { name: "Peek sidebar fixture", exact: false })
      .click();
    await expect(page.locator("#title")).toHaveText("Peek sidebar fixture");
    await expect(peek).toBeVisible();
    await peek
      .getByRole("button", { name: "Second peek fixture", exact: false })
      .click();
    await expect(page.locator("#title")).toHaveText("Second peek fixture");
    await expect(
      page
        .frameLocator("#preview")
        .getByRole("heading", { name: "Second Peek Target" }),
    ).toBeVisible();
    await expect(peek).toBeVisible();
    await page.mouse.move(700, 300);
    await expect(peek).toBeHidden();

    await page.reload();
    await expect(sidebar).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(sidebar).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    // Cmd/Ctrl+S toggles the sidebar on the management page without downloading.
    const downloads: string[] = [];
    page.on("download", (download) =>
      downloads.push(download.suggestedFilename()),
    );
    await page.keyboard.press("Meta+s");
    await expect(sidebar).toBeHidden();
    await page.keyboard.press("Control+s");
    await expect(sidebar).toBeVisible();

    // Cmd/Ctrl+S also toggles the sidebar when focus is inside the preview iframe.
    await page
      .getByRole("button", { name: "Peek sidebar fixture", exact: false })
      .click();
    const frame = page.frameLocator("#preview");
    await expect(
      frame.getByRole("heading", { name: "Peek Target" }),
    ).toBeVisible();
    await frame.getByRole("heading", { name: "Peek Target" }).click();
    await page.keyboard.press("Meta+s");
    await expect(sidebar).toBeHidden();
    await page.keyboard.press("Control+s");
    await expect(sidebar).toBeVisible();
    expect(downloads).toEqual([]);
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
    await request.delete(`/v1/documents/${secondDoc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("content document custom Cmd/Ctrl+S handler takes precedence over sidebar toggle", async ({
  page,
}) => {
  const request = page.request;
  const customSaveHtml = `<!doctype html><html><body><button id="focus-target">Focus</button><output id="saved">no</output><script>
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    document.querySelector("#saved").textContent = "yes";
  }
});
</script></body></html>`;
  const doc = await (
    await request.post("/v1/documents", {
      data: {
        title: "Custom save fixture",
        filename: "custom-save.html",
        html: customSaveHtml,
      },
    })
  ).json();
  try {
    await page.goto("/");
    const sidebar = page.locator("#library");
    await expect(sidebar).toBeVisible();
    await page
      .getByRole("button", { name: "Custom save fixture", exact: false })
      .click();
    await expect(page.locator("#preview-stage")).toHaveAttribute(
      "data-state",
      "ready",
    );
    const frame = page.frameLocator("#preview");
    await frame.locator("#focus-target").click();
    await page.keyboard.press("Meta+s");
    await expect(frame.locator("#saved")).toHaveText("yes");
    await expect(sidebar).toBeVisible();
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("theme can be toggled between dark and light mode from the account menu and persists across reloads", async ({
  page,
}) => {
  await page.goto("/");
  const htmlRoot = page.locator("html");
  const body = page.locator("body");
  const accountTrigger = page.locator("#account-menu-trigger");
  const accountMenu = page.locator("#account-menu");
  const toggle = page.locator("#toggle-theme");

  await expect(htmlRoot).toHaveAttribute("data-theme", "dark");
  await expect(body).toHaveCSS("background-color", "rgb(15, 15, 15)");
  await expect(accountTrigger).toBeVisible();
  await expect(accountMenu).toHaveCount(0);

  await accountTrigger.click();
  await expect(accountMenu).toBeVisible();
  await expect(accountMenu).not.toContainText("demo@htmldaemon.local");
  await expect(accountMenu).not.toContainText("Command menu");
  await expect(accountMenu).not.toContainText("Claim #s= link");
  await expect(accountMenu).toContainText(/v\d+\.\d+\.\d+/);
  await expect(toggle).toHaveAttribute("aria-label", "Switch to light mode");
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await toggle.click();
  await expect(htmlRoot).toHaveAttribute("data-theme", "light");
  await expect(body).toHaveCSS("background-color", "rgb(245, 245, 245)");
  await expect(toggle).toHaveAttribute("aria-label", "Switch to dark mode");
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await page.keyboard.press("Escape");
  await expect(accountMenu).toHaveCount(0);

  await page.reload();
  await expect(htmlRoot).toHaveAttribute("data-theme", "light");
  await expect(body).toHaveCSS("background-color", "rgb(245, 245, 245)");

  await accountTrigger.click();
  await expect(toggle).toHaveAttribute("aria-label", "Switch to dark mode");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(htmlRoot).toHaveAttribute("data-theme", "dark");
  await expect(body).toHaveCSS("background-color", "rgb(15, 15, 15)");
  await expect(toggle).toHaveAttribute("aria-label", "Switch to light mode");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
});

test("preview transitions from loading state to ready without reloading on rename", async ({
  page,
}) => {
  const request = page.request;
  const docA = await (
    await request.post("/v1/documents", {
      data: {
        title: "First page",
        filename: "first.html",
        html: "<!doctype html><html><body><h1>First Page</h1><script>window.__bootId=Math.random()</script></body></html>",
      },
    })
  ).json();
  const docB = await (
    await request.post("/v1/documents", {
      data: {
        title: "Second page",
        filename: "second.html",
        html: "<!doctype html><html><body><h1>Second Page</h1></body></html>",
      },
    })
  ).json();
  try {
    await page.goto("/");
    const stage = page.locator("#preview-stage");
    const frame = page.frameLocator("#preview");

    await page
      .getByRole("button", { name: "First page", exact: false })
      .click();
    await expect(stage).toHaveAttribute("data-state", "loading");
    await expect(stage).toHaveAttribute("data-state", "ready");
    await expect(
      frame.getByRole("heading", { name: "First Page" }),
    ).toBeVisible();

    // Document options live in the vertical ellipsis menu; rename and metadata pill are beside the title.
    await expect(page.locator("#rename")).toBeVisible();
    await expect(page.locator("#meta")).toBeVisible();
    await expect(page.locator("#meta")).toContainText("v1");
    await expect(page.locator("#meta-popover")).toBeHidden();
    await page.locator("#meta").click();
    await expect(page.locator("#meta-popover")).toBeVisible();
    await expect(page.locator("#meta-popover")).toContainText("first.html");
    await page.keyboard.press("Escape");
    await expect(page.locator("#meta-popover")).toBeHidden();

    await expect(page.locator("#actions-menu")).toBeHidden();
    await page.locator("#more-actions").click();
    await expect(page.locator("#actions-menu")).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Replace file" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Download" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Copy link" }),
    ).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Copy ID" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#actions-menu")).toBeHidden();

    // Switching to another document enters loading state, then morphs to ready.
    await page
      .getByRole("button", { name: "Second page", exact: false })
      .click();
    await expect(stage).toHaveAttribute("data-state", "loading");
    await expect(stage).toHaveAttribute("data-state", "ready");
    await expect(
      frame.getByRole("heading", { name: "Second Page" }),
    ).toBeVisible();

    // Renaming only updates metadata and keeps the preview ready without flickering/reloading.
    await page.locator("#rename").click();
    await page.locator("#rename-title").fill("Second page renamed");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator("#title")).toHaveText("Second page renamed");
    await expect(stage).toHaveAttribute("data-state", "ready");
  } finally {
    await request.delete(`/v1/documents/${docA.id}`, {
      headers: { "If-Match": '"1"' },
    });
    const currentB = await request.get(`/v1/documents/${docB.id}`);
    if (currentB.ok()) {
      const latestB = await currentB.json();
      await request.delete(`/v1/documents/${docB.id}`, {
        headers: { "If-Match": `"${latestB.version}"` },
      });
    }
  }
});

test("SPA deep link loads document cleanly with zero console or CSP errors", async ({
  page,
}) => {
  const request = page.request;
  const doc = await (
    await request.post("/v1/documents", {
      data: {
        title: "Deep link fixture",
        filename: "deep-link.html",
        html: "<!doctype html><html><body><h1>Deep Linked</h1></body></html>",
      },
    })
  ).json();
  const consoleErrors: string[] = [];
  const assetCacheHeaders: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));
  page.on("response", (res) => {
    if (new URL(res.url()).pathname.startsWith("/assets/")) {
      assetCacheHeaders.push(res.headers()["cache-control"] ?? "");
    }
  });
  try {
    await page.goto(`/documents/${doc.id}`);
    await expect(page.locator("#title")).toHaveText("Deep link fixture");
    await expect(page.locator("#preview-stage")).toHaveAttribute(
      "data-state",
      "ready",
    );
    await expect(
      page
        .frameLocator("#preview")
        .getByRole("heading", { name: "Deep Linked" }),
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(assetCacheHeaders.length).toBeGreaterThan(0);
    for (const header of assetCacheHeaders) {
      expect(header).toContain("immutable");
    }
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("command menu opens with Cmd/Ctrl+K and runs document and site actions", async ({
  page,
  context,
}) => {
  const request = page.request;
  const doc = await (
    await request.post("/v1/documents", {
      data: {
        title: "Command palette fixture",
        filename: "palette.html",
        html: "<!doctype html><html><body><h1>Palette Target</h1></body></html>",
      },
    })
  ).json();
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  try {
    await page.goto("/");
    const dialog = page.locator("#command-dialog");
    const input = page.getByRole("combobox", { name: "Command menu" });

    // Search documents field shows the ⌘K shortcut hint.
    await expect(
      page
        .locator("#library")
        .getByRole("button", { name: "Open command menu" }),
    ).toHaveText("⌘K");

    await expect(dialog).not.toHaveAttribute("open", "");
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();

    // Toggle light mode via command menu search + Enter.
    await input.fill("light mode");
    await expect(
      page.getByRole("option", { name: /Switch to light mode/i }),
    ).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    // Open again with Meta+k and jump to a document.
    await page.keyboard.press("Meta+k");
    await expect(dialog).toBeVisible();
    await input.fill("Command palette fixture");
    await page
      .getByRole("option", { name: /Command palette fixture/i })
      .click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("#title")).toHaveText("Command palette fixture");
    await expect(
      page
        .frameLocator("#preview")
        .getByRole("heading", { name: "Palette Target" }),
    ).toBeVisible();

    // Cmd/Ctrl+M opens the selected preview in a new tab.
    const [openedTab] = await Promise.all([
      context.waitForEvent("page"),
      page.keyboard.press("Control+m"),
    ]);
    await expect(
      openedTab.getByRole("heading", { name: "Palette Target" }),
    ).toBeVisible();
    expect(openedTab.url()).toContain(doc.viewUrl);
    await openedTab.close();

    // Current document actions appear once a document is selected.
    await page.keyboard.press("Control+k");
    await expect(
      page.getByRole("option", { name: /Rename document/i }),
    ).toBeVisible();
    await page.getByRole("option", { name: /Rename document/i }).click();
    await expect(page.locator("#rename-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#rename-dialog")).toBeHidden();

    // Escape closes the command menu.
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Cmd/Ctrl+K and Cmd/Ctrl+M also work when focus is inside the preview iframe.
    const previewFrame = page.frameLocator("#preview");
    await previewFrame.getByRole("heading", { name: "Palette Target" }).click();
    await page.keyboard.press("Meta+k");
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await previewFrame.getByRole("heading", { name: "Palette Target" }).click();
    const [iframeOpenedTab] = await Promise.all([
      context.waitForEvent("page"),
      page.keyboard.press("Control+m"),
    ]);
    await expect(
      iframeOpenedTab.getByRole("heading", { name: "Palette Target" }),
    ).toBeVisible();
    expect(iframeOpenedTab.url()).toContain(doc.viewUrl);
    await iframeOpenedTab.close();

    expect(consoleErrors).toEqual([]);
  } finally {
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("plain localStorage documents get automatic D1 cloud sync via the expandable logo badge", async ({
  browser,
  page,
}) => {
  const request = page.request;
  // Zero HTML Daemon sync code inside this HTML file — just plain localStorage!
  const plainHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<h1>Plain quiz</h1>
<input id="note" type="text" />
<script>
const KEY = 'plain-quiz-answer';
const input = document.querySelector('#note');
input.value = localStorage.getItem(KEY) || '';
input.oninput = () => localStorage.setItem(KEY, input.value);
</script></body></html>`;

  const response = await request.post("/v1/documents", {
    data: {
      title: "Plain sync fixture",
      filename: "plain-sync.html",
      html: plainHtml,
      visibility: "unlisted",
    },
  });
  expect(response.status()).toBe(201);
  const doc = await response.json();

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  try {
    const pageA = await contextA.newPage();
    let putCount = 0;
    pageA.on("request", (req) => {
      if (req.method() === "PUT" && req.url().endsWith("/state")) putCount++;
    });

    await pageA.goto(doc.viewUrl);

    // Overlay starts collapsed to just the </> logo badge (buttons hidden until hover/click).
    const logoButton = pageA.getByRole("button", {
      name: "Bonsai storage",
    });
    await expect(logoButton).toBeVisible();
    await expect(logoButton).toHaveAttribute("aria-expanded", "false");
    await expect(
      pageA.getByRole("button", { name: "Sync to cloud" }),
    ).toBeHidden();

    // Local mode saves in browser localStorage and survives reload.
    await pageA.locator("#note").fill("Draft on laptop A");
    await pageA.reload();
    await expect(pageA.locator("#note")).toHaveValue("Draft on laptop A");

    // Clicking the </> logo expands the overlay and lets the user enable cloud sync.
    await pageA.getByRole("button", { name: "Bonsai storage" }).click();
    await expect(
      pageA.getByRole("button", { name: "Sync to cloud" }),
    ).toBeVisible();
    await pageA.getByRole("button", { name: "Sync to cloud" }).click();
    await expect(pageA).toHaveURL(/#s=[A-Za-z0-9_-]{32,}/);
    const syncUrl = pageA.url();

    // Typing saves locally right away without hammering D1 on every keystroke.
    await pageA.locator("#note").fill("Synced from laptop A");
    await expect(pageA.getByText("Unsynced changes")).toBeVisible();
    expect(putCount).toBe(0);

    // Clicking "Sync now" flushes buffered edits to D1 immediately.
    await pageA.getByRole("button", { name: "Sync now" }).click();
    await expect(pageA.getByText("Cloud synced")).toBeVisible();
    expect(putCount).toBe(1);

    // Open the unique sync link in a completely isolated browser context (laptop B).
    // Plain localStorage.getItem(KEY) automatically sees the D1-hydrated value on load!
    const pageB = await contextB.newPage();
    await pageB.goto(syncUrl);
    await expect(pageB.locator("#note")).toHaveValue("Synced from laptop A");

    // Verify interval sync works automatically (using a short test interval).
    await pageB.evaluate(() =>
      window.htmlDaemonStorage?.configure({ syncIntervalMs: 400 }),
    );
    await pageB.getByRole("button", { name: "Bonsai storage" }).hover();
    await pageB.locator("#note").fill("Edited on laptop B");
    await expect(pageB.getByText("Unsynced changes")).toBeVisible();
    await expect(pageB.getByText("Cloud synced")).toBeVisible();

    await pageA.reload();
    await expect(pageA.locator("#note")).toHaveValue("Edited on laptop B");

    // Switching back to local copies state into localStorage and clears the hash token.
    await pageA.getByRole("button", { name: "Bonsai storage" }).click();
    await pageA.getByRole("button", { name: "Use local" }).click();
    expect(pageA.url()).toBe(doc.viewUrl);
    await pageA.reload();
    await expect(pageA.locator("#note")).toHaveValue("Edited on laptop B");

    // Touch tap on mobile only expands the pill and does not trigger cloud sync
    // until the user explicitly taps "Sync to cloud".
    const touchContext = await browser.newContext({ hasTouch: true });
    try {
      const touchPage = await touchContext.newPage();
      await touchPage.goto(doc.viewUrl);
      const touchLogo = touchPage.getByRole("button", {
        name: "Bonsai storage",
      });
      await touchLogo.tap();
      await expect(touchLogo).toHaveAttribute("aria-expanded", "true");
      await expect(
        touchPage.getByRole("button", { name: "Sync to cloud" }),
      ).toBeVisible();
      expect(touchPage.url()).toBe(doc.viewUrl);
    } finally {
      await touchContext.close();
    }
  } finally {
    await contextA.close();
    await contextB.close();
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("cloud synced versions dropdown lists synced states and navigates between them", async ({
  browser,
  page,
}) => {
  const request = page.request;
  const plainHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<h1>Sync Versions Fixture</h1>
<input id="note" type="text" />
<script>
const KEY = 'sync-versions-note';
const input = document.querySelector('#note');
input.value = localStorage.getItem(KEY) || '';
input.oninput = () => localStorage.setItem(KEY, input.value);
</script></body></html>`;

  const response = await request.post("/v1/documents", {
    data: {
      title: "Synced versions dropdown fixture",
      filename: "synced-versions.html",
      html: plainHtml,
      visibility: "unlisted",
    },
  });
  expect(response.status()).toBe(201);
  const doc = await response.json();

  const ctxAlpha = await browser.newContext();
  const ctxBeta = await browser.newContext();
  try {
    // Create two separate cloud-synced versions in isolated browser contexts.
    const pageAlpha = await ctxAlpha.newPage();
    await pageAlpha.goto(doc.viewUrl);
    await pageAlpha.locator("#note").fill("Session Alpha");
    await pageAlpha
      .getByRole("button", { name: "Bonsai storage" })
      .click();
    await pageAlpha.getByRole("button", { name: "Sync to cloud" }).click();
    await expect(pageAlpha).toHaveURL(/#s=[A-Za-z0-9_-]{32,}/);

    const pageBeta = await ctxBeta.newPage();
    await pageBeta.goto(doc.viewUrl);
    await pageBeta.locator("#note").fill("Session Beta");
    await pageBeta.getByRole("button", { name: "Bonsai storage" }).click();
    await pageBeta.getByRole("button", { name: "Sync to cloud" }).click();
    await expect(pageBeta).toHaveURL(/#s=[A-Za-z0-9_-]{32,}/);

    const statesResponse = await request.get(`/v1/documents/${doc.id}/states`);
    expect(statesResponse.status()).toBe(200);
    const { states } = (await statesResponse.json()) as {
      states: { id: string; viewUrl: string }[];
    };
    expect(states).toHaveLength(2);

    await page.goto(`/documents/${doc.id}`);
    await expect(page.locator("#title")).toHaveText(
      "Synced versions dropdown fixture",
    );

    const syncTrigger = page.locator("#sync-versions");
    const syncMenu = page.locator("#sync-versions-menu");
    await expect(syncTrigger).toBeVisible();
    await expect(syncTrigger).toContainText("2");
    await syncTrigger.click();
    await expect(syncMenu).toBeVisible();

    // Select each synced version and verify the preview iframe loads its cloud state.
    const seenValues: string[] = [];
    for (const state of states) {
      if (!(await syncMenu.isVisible())) {
        await syncTrigger.click();
        await expect(syncMenu).toBeVisible();
      }
      await syncMenu
        .getByRole("menuitem", { name: new RegExp(state.id.slice(0, 8)) })
        .click();
      await expect(syncMenu).toBeHidden();
      await expect(page.locator("#open")).toHaveAttribute(
        "href",
        state.viewUrl,
      );
      const frameInput = page.frameLocator("#preview").locator("#note");
      await expect(frameInput).not.toHaveValue("");
      seenValues.push(await frameInput.inputValue());
    }
    expect(seenValues.sort()).toEqual(["Session Alpha", "Session Beta"]);

    // Verify opening a synced version directly in a new tab from the dropdown works.
    await syncTrigger.click();
    const targetState = states[0];
    const [openedTab] = await Promise.all([
      page.context().waitForEvent("page"),
      syncMenu
        .getByRole("link", {
          name: `Open synced version ${targetState.id.slice(0, 8)} in new tab`,
        })
        .click(),
    ]);
    await expect(openedTab).toHaveURL(targetState.viewUrl);
    await expect(openedTab.locator("#note")).not.toHaveValue("");
    await openedTab.close();

    // Switching back to local restores the default document URL.
    await syncTrigger.click();
    await syncMenu.locator("#sync-version-local").click();
    await expect(page.locator("#open")).toHaveAttribute(
      "href",
      new RegExp(`^${doc.viewUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
    );

    // Deleting an individual synced version removes only that state and falls back to local if active.
    const toDelete = states[0];
    const remaining = states[1];
    await syncTrigger.click();
    await syncMenu
      .getByRole("menuitem", { name: new RegExp(toDelete.id.slice(0, 8)) })
      .click();
    await expect(page.locator("#open")).toHaveAttribute(
      "href",
      toDelete.viewUrl,
    );

    await syncTrigger.click();
    await syncMenu
      .getByRole("button", {
        name: `Delete synced version ${toDelete.id.slice(0, 8)}`,
      })
      .click();
    await expect(page.locator("#delete-state-dialog")).toBeVisible();
    await page
      .getByRole("button", { name: "Delete version", exact: true })
      .click();
    await expect(
      page.locator("[data-sonner-toast]", {
        hasText: "Cloud synced version deleted.",
      }),
    ).toBeVisible();
    await expect(page.locator("#open")).toHaveAttribute(
      "href",
      new RegExp(`^${doc.viewUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
    );
    await expect(page.locator("#title")).toHaveText(
      "Synced versions dropdown fixture",
    );
    await expect(syncTrigger).toContainText("1");

    await syncTrigger.click();
    await expect(
      syncMenu.getByRole("menuitem", {
        name: new RegExp(toDelete.id.slice(0, 8)),
      }),
    ).toHaveCount(0);
    await expect(
      syncMenu.getByRole("menuitem", {
        name: new RegExp(remaining.id.slice(0, 8)),
      }),
    ).toBeVisible();
  } finally {
    await ctxAlpha.close();
    await ctxBeta.close();
    await request.delete(`/v1/documents/${doc.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("preview zoom scales only the preview HTML from document options, custom input, and Cmd/Ctrl+Shift shortcuts", async ({
  page,
}) => {
  const request = page.request;
  const zoomHtml = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px}#box{width:200px;height:60px;background:#2ea06a}</style></head><body><h1>Zoom Target</h1><div id="box"></div><button id="bump">Bump</button><output id="clicks">0</output><script>
let count=0;document.querySelector('#bump').onclick=()=>{document.querySelector('#clicks').textContent=String(++count);};
</script></body></html>`;
  const docA = await (
    await request.post("/v1/documents", {
      data: {
        title: "Zoom fixture A",
        filename: "zoom-a.html",
        html: zoomHtml,
      },
    })
  ).json();
  const docB = await (
    await request.post("/v1/documents", {
      data: {
        title: "Zoom fixture B",
        filename: "zoom-b.html",
        html: "<!doctype html><html><body><h1>Zoom Target B</h1></body></html>",
      },
    })
  ).json();

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  try {
    await page.goto(`/documents/${docA.id}`);
    const stage = page.locator("#preview-stage");
    const iframe = page.locator("#preview");
    const frame = page.frameLocator("#preview");
    const header = page.locator("#selected > header");

    await expect(stage).toHaveAttribute("data-state", "ready");
    await expect(stage).toHaveAttribute("data-zoom", "100");

    // Mutate in-memory iframe state to verify zooming never reloads the preview.
    await frame.locator("#bump").click();
    await expect(frame.locator("#clicks")).toHaveText("1");

    const baseHeaderHeight = (await header.boundingBox())!.height;
    const baseStageWidth = (await stage.boundingBox())!.width;
    const baseInnerWidth = await frame
      .locator("body")
      .evaluate(() => window.innerWidth);

    // Open Document options and verify minus / input / plus controls.
    await page.locator("#more-actions").click();
    await expect(page.locator("#actions-menu")).toBeVisible();
    const zoomInput = page.locator("#zoom-input");
    await expect(zoomInput).toHaveValue("100");
    await expect(page.locator("#zoom-reset")).toHaveCount(0);

    // Zoom in twice via + button (100% -> 110% -> 125%).
    await page.locator("#zoom-in").click();
    await expect(page.locator("#actions-menu")).toBeVisible();
    await expect(zoomInput).toHaveValue("110");
    await expect(page.locator("#zoom-reset")).toBeVisible();

    await page.locator("#zoom-in").click();
    await expect(zoomInput).toHaveValue("125");
    await expect(stage).toHaveAttribute("data-zoom", "125");

    // Only the preview iframe scales; header & stage keep their exact size, iframe internal viewport shrinks by 1/1.25, and JS state survives.
    await expect(frame.locator("#clicks")).toHaveText("1");
    expect((await header.boundingBox())!.height).toBeCloseTo(
      baseHeaderHeight,
      1,
    );
    expect((await stage.boundingBox())!.width).toBeCloseTo(baseStageWidth, 1);
    const transformIn = await iframe.evaluate(
      (el) => getComputedStyle(el).transform,
    );
    expect(transformIn).toBe("matrix(1.25, 0, 0, 1.25, 0, 0)");
    const zoomedInInnerWidth = await frame
      .locator("body")
      .evaluate(() => window.innerWidth);
    expect(Math.abs(zoomedInInnerWidth - baseInnerWidth / 1.25)).toBeLessThan(
      3,
    );

    // Custom zoom percentage input (135%) works and +/- steps cleanly from it.
    await zoomInput.fill("135");
    await zoomInput.press("Enter");
    await expect(stage).toHaveAttribute("data-zoom", "135");
    await expect(zoomInput).toHaveValue("135");
    await page.locator("#zoom-in").click();
    await expect(zoomInput).toHaveValue("150");
    await page.locator("#zoom-out").click();
    await expect(zoomInput).toHaveValue("125");

    // Switching to another document uses its own zoom (default 100%).
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Zoom fixture B", exact: false })
      .click();
    await expect(stage).toHaveAttribute("data-state", "ready");
    await expect(stage).toHaveAttribute("data-zoom", "100");

    // Switching back and reloading restores docA's 125% zoom.
    await page
      .getByRole("button", { name: "Zoom fixture A", exact: false })
      .click();
    await expect(stage).toHaveAttribute("data-zoom", "125");
    await page.reload();
    await expect(stage).toHaveAttribute("data-state", "ready");
    await expect(stage).toHaveAttribute("data-zoom", "125");

    // Cmd/Ctrl+Shift+- and Cmd/Ctrl+Shift+= work on the management page.
    await page.keyboard.press("Meta+Shift+Minus");
    await expect(stage).toHaveAttribute("data-zoom", "110");
    await page.keyboard.press("Control+Shift+Equal");
    await expect(stage).toHaveAttribute("data-zoom", "125");
    await page.keyboard.press("Meta+Shift+Digit0");
    await expect(stage).toHaveAttribute("data-zoom", "100");

    // Cmd/Ctrl+Shift+- and Cmd/Ctrl+Shift+= also work when focus is inside the preview iframe.
    await frame.getByRole("heading", { name: "Zoom Target" }).click();
    await page.keyboard.press("Meta+Shift+Minus");
    await expect(stage).toHaveAttribute("data-zoom", "90");
    await page.keyboard.press("Control+Shift+Minus");
    await expect(stage).toHaveAttribute("data-zoom", "80");
    const zoomedOutInnerWidth = await frame
      .locator("body")
      .evaluate(() => window.innerWidth);
    expect(Math.abs(zoomedOutInnerWidth - baseInnerWidth / 0.8)).toBeLessThan(
      3,
    );
    await page.keyboard.press("Meta+Shift+Equal");
    await expect(stage).toHaveAttribute("data-zoom", "90");

    // Reset via the Document options menu restores 100%.
    await page.locator("#more-actions").click();
    await page.locator("#zoom-reset").click();
    await expect(stage).toHaveAttribute("data-zoom", "100");
    await expect(page.locator("#zoom-reset")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  } finally {
    await request.delete(`/v1/documents/${docA.id}`, {
      headers: { "If-Match": '"1"' },
    });
    await request.delete(`/v1/documents/${docB.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});

test("mobile framing fills viewport cleanly and sidebar, header, and dropdowns animate open and close on mobile and desktop", async ({
  page,
}) => {
  const request = page.request;
  const docA = await (
    await request.post("/v1/documents", {
      data: {
        title: "SE101 Past Year Exam Practice Hub",
        filename: "se101.html",
        html: "<!doctype html><html><head><meta charset='utf-8'><style>body{margin:0;background:#0d1117;color:#fff;font-family:sans-serif;padding:16px}</style></head><body><h1>SE101 Practice</h1></body></html>",
      },
    })
  ).json();
  const docB = await (
    await request.post("/v1/documents", {
      data: {
        title: "SE102 Notes",
        filename: "se102.html",
        html: "<!doctype html><html><body><h1>SE102 Notes</h1></body></html>",
      },
    })
  ).json();

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  try {
    // 1. Mobile viewport (390x844): full-bleed framing with zero bottom gap and slide-over drawer.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/documents/${docA.id}`);

    const sidebar = page.locator("#library");
    const backdrop = page.locator("#sidebar-backdrop");
    const header = page.locator("#selected > header");
    const stage = page.locator("#preview-stage");

    await expect(stage).toHaveAttribute("data-state", "ready");
    await expect(sidebar).toBeHidden();
    await expect(backdrop).toBeHidden();

    const headerBox = (await header.boundingBox())!;
    const stageBox = (await stage.boundingBox())!;
    const titleBox = (await page.locator("#title").boundingBox())!;

    expect(headerBox.height).toBeCloseTo(50, 1);
    expect(stageBox.width).toBeCloseTo(390, 1);
    expect(stageBox.y + stageBox.height).toBeCloseTo(844, 1);
    expect(titleBox.width).toBeGreaterThan(120);

    // No horizontal overflow on mobile.
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // Opening mobile sidebar reveals full-height drawer and backdrop with CSS transitions.
    await page.locator("#toggle-sidebar").click();
    await expect(sidebar).toBeVisible();
    await expect(backdrop).toBeVisible();
    const drawerBox = (await sidebar.boundingBox())!;
    expect(drawerBox.height).toBeCloseTo(844, 1);

    const mobileTransitions = await page.evaluate(() => {
      const aside = document.getElementById("library")!;
      const drop = document.getElementById("sidebar-backdrop")!;
      return {
        drawerDuration: getComputedStyle(aside).transitionDuration,
        backdropDuration: getComputedStyle(drop).transitionDuration,
      };
    });
    expect(mobileTransitions.drawerDuration).not.toBe("0s");
    expect(mobileTransitions.backdropDuration).not.toBe("0s");

    // Selecting a document inside the mobile drawer auto-closes the drawer smoothly.
    await sidebar
      .getByRole("button", { name: "SE102 Notes", exact: false })
      .click();
    await expect(page.locator("#title")).toHaveText("SE102 Notes");
    await expect(sidebar).toBeHidden();
    await expect(backdrop).toBeHidden();

    // Tapping the backdrop closes the mobile drawer and keeps content mounted during close.
    await page.locator("#toggle-sidebar").click();
    await expect(sidebar).toBeVisible();
    await backdrop.click({ position: { x: 360, y: 400 } });
    await expect(sidebar).toBeHidden();
    expect(await sidebar.locator(".sidebar-inner > *").count()).toBeGreaterThan(
      0,
    );

    // Mobile dropdown menus fit inside viewport and animate open/close.
    await page.locator("#more-actions").click();
    const actionsMenu = page.locator("#actions-menu");
    await expect(actionsMenu).toBeVisible();
    const actionsBox = (await actionsMenu.boundingBox())!;
    expect(actionsBox.x).toBeGreaterThanOrEqual(0);
    expect(actionsBox.x + actionsBox.width).toBeLessThanOrEqual(390);
    expect(
      await actionsMenu.evaluate(
        (el) => getComputedStyle(el).transitionDuration,
      ),
    ).not.toBe("0s");
    await page.keyboard.press("Escape");
    await expect(actionsMenu).toBeHidden();

    // 2. Desktop viewport (1280x720): welcome header, document header slots, sidebar, and dropdowns animate.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");

    const welcomeHeaderShell = page.locator(".header-collapse-shell");
    await expect(sidebar).toBeVisible();
    await expect(welcomeHeaderShell).toHaveAttribute("data-open", "false");
    expect(
      await welcomeHeaderShell.evaluate(
        (el) => getComputedStyle(el).transitionDuration,
      ),
    ).not.toBe("0s");

    await page.locator("#toggle-sidebar").click();
    await expect(sidebar).toBeHidden();
    await expect(welcomeHeaderShell).toHaveAttribute("data-open", "true");
    await expect(welcomeHeaderShell).toBeVisible();

    await page.locator("#toggle-sidebar").click();
    await expect(sidebar).toBeVisible();
    await expect(welcomeHeaderShell).toHaveAttribute("data-open", "false");

    // Open a document and verify header left/right slots animate in sync with sidebar.
    await page
      .getByRole("button", {
        name: "SE101 Past Year Exam Practice Hub",
        exact: false,
      })
      .click();
    await expect(stage).toHaveAttribute("data-state", "ready");
    const headerSlots = page.locator("#selected > header .header-slot");
    await expect(headerSlots).toHaveCount(2);
    await expect(headerSlots.nth(0)).toHaveAttribute("data-open", "false");
    await expect(headerSlots.nth(1)).toHaveAttribute("data-open", "false");
    expect(
      await headerSlots
        .nth(0)
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).not.toBe("0s");

    await page.locator("#toggle-sidebar").click();
    await expect(sidebar).toBeHidden();
    await expect(headerSlots.nth(0)).toHaveAttribute("data-open", "true");
    await expect(headerSlots.nth(1)).toHaveAttribute("data-open", "true");

    await page.locator("#toggle-sidebar").click();
    await expect(sidebar).toBeVisible();
    await expect(headerSlots.nth(0)).toHaveAttribute("data-open", "false");
    await expect(headerSlots.nth(1)).toHaveAttribute("data-open", "false");

    expect(consoleErrors).toEqual([]);
  } finally {
    await request.delete(`/v1/documents/${docA.id}`, {
      headers: { "If-Match": '"1"' },
    });
    await request.delete(`/v1/documents/${docB.id}`, {
      headers: { "If-Match": '"1"' },
    });
  }
});
