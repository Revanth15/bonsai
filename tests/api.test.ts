import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, expect, it } from "vitest";
import management from "../apps/management/src/index";
import content from "../apps/content/src/index";
const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  TEST_PRODUCTION: {
    management: {
      vars: Pick<ManagementEnv, "CONTENT_BASE_URL">;
      routes: { pattern: string }[];
      workers_dev: boolean;
      preview_urls: boolean;
    };
    content: {
      vars: Pick<ContentEnv, "CONTENT_BASE_URL" | "ADMIN_ORIGIN">;
      routes: { pattern: string }[];
      workers_dev: boolean;
      preview_urls: boolean;
    };
  };
};
const contentEnv = {
  DB: bindings.DB,
  CONTENT_BASE_URL: "http://localhost:8788/d/{id}",
  ADMIN_ORIGIN: "http://localhost:8787",
} as ContentEnv;
const origin = "http://localhost:8787";
const request = (path: string, init?: RequestInit) =>
  management.fetch(new Request(origin + path, init), bindings);
const html =
  '\uFEFF<!doctype html>\r\n<meta charset="utf-8"><h1>你好 🌱</h1><style>h1{color:green}</style><script>localStorage.setItem("hello","world")</script>\n';
async function create(body: Record<string, unknown> = {}) {
  return request("/v1/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Demo",
      filename: "demo.html",
      html,
      ...body,
    }),
  });
}
beforeAll(() => applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS));
beforeEach(async () => {
  await bindings.DB.prepare("DELETE FROM documents").run();
});
it("round-trips exact UTF-8 bytes and returns isolated content headers", async () => {
  const response = await create();
  expect(response.status).toBe(201);
  expect(response.headers.get("etag")).toBe('"1"');
  const doc = (await response.json()) as {
    id: string;
    viewUrl: string;
    sizeBytes: number;
    contentSha256: string;
  };
  expect(doc.sizeBytes).toBe(new TextEncoder().encode(html).length);
  const download = await request(`/v1/documents/${doc.id}/content`);
  expect(download.headers.get("content-disposition")).toContain("attachment;");
  expect(download.headers.get("cache-control")).toContain("no-transform");
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(
    new TextEncoder().encode(html),
  );
  const served = await content.fetch(new Request(doc.viewUrl), contentEnv);
  expect(served.status).toBe(200);
  expect(served.headers.get("cache-control")).toContain("no-transform");
  expect(served.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(served.headers.get("content-disposition")).toBe("inline");
  expect(doc.viewUrl).not.toContain("/v1/documents/");
  expect(served.headers.get("content-security-policy")).toContain(
    "connect-src 'none'",
  );
  expect(served.headers.get("content-security-policy")).toContain(
    "sandbox allow-scripts allow-same-origin allow-downloads",
  );
  expect(new Uint8Array(await served.arrayBuffer())).toEqual(
    new TextEncoder().encode(html),
  );
});
it("atomically rejects stale writes, renames and deletes", async () => {
  const doc = (await (await create()).json()) as { id: string };
  const path = `/v1/documents/${doc.id}`;
  expect((await request(path, { method: "DELETE" })).status).toBe(428);
  const update = () =>
    request(path + "/content", {
      method: "PUT",
      headers: { "Content-Type": "text/html", "If-Match": '"1"' },
      body: "<h1>New</h1>",
    });
  const responses = await Promise.all([update(), update()]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 412]);
  const renamed = await request(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "If-Match": '"2"' },
    body: JSON.stringify({ title: "Changed", filename: "changed.html" }),
  });
  expect(renamed.status).toBe(200);
  expect(await renamed.json()).toMatchObject({ title: "Changed", version: 3 });
  expect(
    (await request(path, { method: "DELETE", headers: { "If-Match": '"2"' } }))
      .status,
  ).toBe(412);
  expect(
    (await request(path, { method: "DELETE", headers: { "If-Match": '"3"' } }))
      .status,
  ).toBe(204);
  expect((await request(path)).status).toBe(404);
  expect(
    (
      await content.fetch(
        new Request(`http://localhost:8788/d/${doc.id}`),
        contentEnv,
      )
    ).status,
  ).toBe(404);
});
it("paginates without duplicates and treats search as literal text", async () => {
  for (const title of ["One", "Two", "Three", "100% <script>"])
    expect((await create({ title })).status).toBe(201);
  const first = (await (await request("/v1/documents?limit=2")).json()) as {
    documents: { id: string }[];
    nextCursor: string;
  };
  const next = (await (
    await request(
      "/v1/documents?limit=2&cursor=" + encodeURIComponent(first.nextCursor),
    )
  ).json()) as { documents: { id: string }[]; nextCursor: null };
  expect(
    new Set([...first.documents, ...next.documents].map((d) => d.id)).size,
  ).toBe(4);
  expect(next.nextCursor).toBeNull();
  const search = (await (await request("/v1/documents?search=%25")).json()) as {
    documents: { title: string }[];
  };
  expect(search.documents.map((d) => d.title)).toEqual(["100% <script>"]);
  expect((await request("/v1/documents?cursor=bad")).status).toBe(400);
});
it("rejects oversized, malformed and cross-origin input", async () => {
  expect((await create({ html: "a".repeat(1048577) })).status).toBe(413);
  expect((await create({ filename: "../bad.html" })).status).toBe(400);
  expect((await create({ filename: "\ud800.html" })).status).toBe(400);
  expect((await create({ html: "\ud800" })).status).toBe(400);
  expect(
    (
      await request("/v1/documents", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "{}",
      })
    ).status,
  ).toBe(415);
  expect(
    (
      await request("/v1/documents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
        },
        body: "{}",
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await request("/v1/documents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "same-site",
        },
        body: "{}",
      })
    ).status,
  ).toBe(403);
  const doc = (await (await create()).json()) as { id: string };
  expect(
    (
      await request(`/v1/documents/${doc.id}/content`, {
        method: "PUT",
        headers: { "Content-Type": "text/html", "If-Match": '"1"' },
        body: new Uint8Array([255, 254]),
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await content.fetch(
        new Request(`http://wrong.example/d/${doc.id}`),
        contentEnv,
      )
    ).status,
  ).toBe(404);
});
it("accepts maximum-size HTML and enforces decoded bytes and streamed bodies", async () => {
  const text = "a".repeat(1048576);
  expect((await create({ html: text })).status).toBe(201);
  expect((await create({ html: "🌱".repeat(262145) })).status).toBe(413);
  const response = await create();
  const doc = (await response.json()) as { id: string };
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(524288));
      controller.enqueue(new Uint8Array(524289));
      controller.close();
    },
  });
  expect(
    (
      await request(`/v1/documents/${doc.id}/content`, {
        method: "PUT",
        headers: { "Content-Type": "text/html", "If-Match": '"1"' },
        body: stream,
      })
    ).status,
  ).toBe(413);
});

it("uses the custom-domain configuration for viewer URLs and frame isolation", async () => {
  const { management: managementConfig, content: contentConfig } =
    bindings.TEST_PRODUCTION;
  for (const config of [managementConfig, contentConfig]) {
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
  }
  const adminOrigin = `https://${managementConfig.routes[0].pattern}`;
  const contentOrigin = `https://${contentConfig.routes[0].pattern}`;
  expect(adminOrigin).toBe("https://admin.111416.xyz");
  expect(contentOrigin).toBe("https://111416.xyz");
  expect(adminOrigin).not.toBe(contentOrigin);
  const response = await management.fetch(
    new Request(`${adminOrigin}/v1/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Domain test",
        filename: "domain.html",
        html,
      }),
    }),
    { ...bindings, ...managementConfig.vars },
  );
  expect(response.status).toBe(201);
  expect(response.headers.get("content-security-policy")).toContain(
    `frame-src ${contentOrigin};`,
  );
  const doc = (await response.json()) as { id: string; viewUrl: string };
  expect(doc.viewUrl).toBe(`${contentOrigin}/d/${doc.id}`);
  const viewer = await content.fetch(new Request(doc.viewUrl), {
    ...contentEnv,
    ...contentConfig.vars,
  });
  expect(viewer.status).toBe(200);
  expect(viewer.headers.get("content-disposition")).toBe("inline");
  expect(viewer.headers.get("content-security-policy")).toContain(
    `frame-ancestors ${adminOrigin}`,
  );
  const rejected = await content.fetch(
    new Request(`https://retired.example/d/${doc.id}`),
    { ...contentEnv, ...contentConfig.vars },
  );
  expect(rejected.status).toBe(404);
});
