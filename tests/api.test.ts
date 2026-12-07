import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, expect, it } from "vitest";
import management from "../apps/management/src/index";
import content, { injectDaemonRuntime } from "../apps/content/src/index";
import { STORAGE_SDK_HASH } from "../apps/content/src/generated/storage-sdk";
const DAEMON_STORAGE_PATH = `/__hd/storage.${STORAGE_SDK_HASH}.js`;
import { hashText } from "../packages/contracts/src/http";
import {
  claimDocumentState,
  getDocumentState,
  updateDocumentState,
} from "../packages/storage/src/index";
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
  CONTENT_BUCKET: bindings.CONTENT_BUCKET,
  CONTENT_BASE_URL: "http://localhost:8788/d/{id}",
  ADMIN_ORIGIN: "http://localhost:8787",
} as ContentEnv;
const origin = "http://localhost:8787";
let authCookie = "";
let authWorkspaceId = "";
let authApiKey = "";

const request = (path: string, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  if (authCookie && !headers.has("cookie") && !headers.has("authorization")) {
    headers.set("cookie", authCookie);
  }
  return management.fetch(
    new Request(origin + path, { ...init, headers }),
    bindings,
  );
};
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
      visibility: "unlisted",
      ...body,
    }),
  });
}
beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  const signUp = await management.fetch(
    new Request(origin + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "API Test User",
        email: "api-test@example.com",
        password: "api-test-password-123",
      }),
    }),
    bindings,
  );
  const setCookies =
    (
      signUp.headers as Headers & { getSetCookie?: () => string[] }
    ).getSetCookie?.() ?? [];
  authCookie = setCookies
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
  const session = (await (await request("/v1/session")).json()) as {
    activeWorkspace: { id: string };
  };
  authWorkspaceId = session.activeWorkspace.id;
  const createdKey = (await (
    await request("/v1/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "API Test Key" }),
    })
  ).json()) as { key: string };
  authApiKey = createdKey.key;
});
beforeEach(async () => {
  await bindings.DB.batch([
    bindings.DB.prepare("DELETE FROM document_content_fts"),
    bindings.DB.prepare("DELETE FROM documents_fts"),
    bindings.DB.prepare("DELETE FROM document_states"),
    bindings.DB.prepare("DELETE FROM document_versions"),
    bindings.DB.prepare("DELETE FROM documents"),
    bindings.DB.prepare("DELETE FROM folders"),
    bindings.DB.prepare(
      "UPDATE workspaces SET storage_used_bytes = 0 WHERE id IN ('ws_default', ?)",
    ).bind(authWorkspaceId),
  ]);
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
    "connect-src 'self'",
  );
  expect(served.headers.get("content-security-policy")).toContain(
    "script-src 'self' 'unsafe-inline'",
  );
  expect(served.headers.get("content-security-policy")).toContain(
    "sandbox allow-scripts allow-same-origin allow-downloads allow-modals",
  );
  expect(served.headers.get("content-security-policy")).toContain(
    "frame-src blob:;",
  );
  expect(new Uint8Array(await served.arrayBuffer())).toEqual(
    new TextEncoder().encode(injectDaemonRuntime(html)),
  );
  expect(
    injectDaemonRuntime(
      "<!doctype html><html><head><title>x</title></head></html>",
    ),
  ).toBe(
    `<!doctype html><html><head><script src="${DAEMON_STORAGE_PATH}"></script><title>x</title></head></html>`,
  );
  expect(injectDaemonRuntime("<h1>Fragment</h1>")).toBe(
    `<script src="${DAEMON_STORAGE_PATH}"></script><h1>Fragment</h1>`,
  );
  expect(
    injectDaemonRuntime(
      '<script src="/__hd/storage.js"></script><h1>Once</h1>',
    ),
  ).toBe('<script src="/__hd/storage.js"></script><h1>Once</h1>');
  expect(
    injectDaemonRuntime(
      `<script src="${DAEMON_STORAGE_PATH}"></script><h1>Once</h1>`,
    ),
  ).toBe(`<script src="${DAEMON_STORAGE_PATH}"></script><h1>Once</h1>`);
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

  const cols =
    "id,workspace_id,title,filename,size_bytes,content_sha256,version,created_at,updated_at";
  const cursorPlan = (
    await bindings.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT ${cols} FROM documents WHERE workspace_id = ? AND (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT 26`,
    )
      .bind(
        "ws_default",
        "2026-01-01T00:00:00.000Z",
        "00000000-0000-4000-8000-000000000000",
      )
      .all<{ detail: string }>()
  ).results
    .map((r) => r.detail)
    .join(" ");
  expect(cursorPlan).toContain("USING INDEX documents_workspace_list");
  expect(cursorPlan).not.toContain("TEMP B-TREE");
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
  expect(adminOrigin).toBe("https://app.mybonsai.space");
  expect(contentOrigin).toBe("https://content.mybonsai.space");
  expect(adminOrigin).not.toBe(contentOrigin);
  const response = await management.fetch(
    new Request(`${adminOrigin}/v1/documents`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authApiKey}`,
      },
      body: JSON.stringify({
        title: "Domain test",
        filename: "domain.html",
        html,
        visibility: "unlisted",
      }),
    }),
    {
      ...bindings,
      ...managementConfig.vars,
      BETTER_AUTH_SECRET: "production-test-secret-0123456789abcdef0123456789",
    },
  );
  expect(response.status).toBe(201);
  expect(response.headers.get("content-security-policy")).toContain(
    `frame-src ${contentOrigin} blob:;`,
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

it("serves the storage SDK on the content origin with caching and rejects wrong hosts or methods", async () => {
  const hashedSdk = await content.fetch(
    new Request(`http://localhost:8788${DAEMON_STORAGE_PATH}`),
    contentEnv,
  );
  expect(hashedSdk.status).toBe(200);
  expect(hashedSdk.headers.get("content-type")).toBe(
    "text/javascript; charset=utf-8",
  );
  expect(hashedSdk.headers.get("cache-control")).toContain("immutable");
  expect(hashedSdk.headers.get("cache-control")).toContain("no-transform");
  const etag = hashedSdk.headers.get("etag");
  expect(etag).toMatch(/^"[a-f0-9]{12}"$/);
  expect(await hashedSdk.text()).toContain("htmlDaemonStorage");

  const notModified = await content.fetch(
    new Request(`http://localhost:8788${DAEMON_STORAGE_PATH}`, {
      headers: { "If-None-Match": etag! },
    }),
    contentEnv,
  );
  expect(notModified.status).toBe(304);

  const sdk = await content.fetch(
    new Request("http://localhost:8788/__hd/storage.js"),
    contentEnv,
  );
  expect(sdk.status).toBe(200);
  expect(sdk.headers.get("content-type")).toBe(
    "text/javascript; charset=utf-8",
  );
  expect(sdk.headers.get("cache-control")).toContain("max-age=300");
  expect(sdk.headers.get("cache-control")).toContain("no-transform");
  expect(sdk.headers.get("etag")).toBe(etag);
  expect(await sdk.text()).toContain("htmlDaemonStorage");

  const aliasNotModified = await content.fetch(
    new Request("http://localhost:8788/__hd/storage.js", {
      headers: { "If-None-Match": `W/${etag}` },
    }),
    contentEnv,
  );
  expect(aliasNotModified.status).toBe(304);

  expect(
    (
      await content.fetch(
        new Request("http://localhost:8788/__hd/storage.js", {
          method: "POST",
        }),
        contentEnv,
      )
    ).status,
  ).toBe(405);
  expect(
    (
      await content.fetch(
        new Request("http://wrong.example/__hd/storage.js"),
        contentEnv,
      )
    ).status,
  ).toBe(404);
});

it("creates, reads, updates with atomic versioning, cascades, and deletes D1 document state", async () => {
  const docA = (await (await create({ title: "Doc A" })).json()) as {
    id: string;
  };
  const docB = (await (await create({ title: "Doc B" })).json()) as {
    id: string;
  };
  const stateUrl = (id: string) =>
    `http://localhost:8788/api/v1/documents/${id}/state`;

  const createdRes = await content.fetch(
    new Request(stateUrl(docA.id), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: { count: 1, note: "hello 🌱" } }),
    }),
    contentEnv,
  );
  expect(createdRes.status).toBe(201);
  expect(createdRes.headers.get("etag")).toBe('"1"');
  const created = (await createdRes.json()) as {
    id: string;
    documentId: string;
    token: string;
    mode: string;
    data: { count: number; note: string };
    version: number;
  };
  expect(created.documentId).toBe(docA.id);
  expect(created.mode).toBe("link");
  expect(created.data).toEqual({ count: 1, note: "hello 🌱" });
  expect(created.token.length).toBeGreaterThanOrEqual(32);

  // Raw token is never stored in D1; only its SHA-256 hash is persisted.
  const rawRow = await bindings.DB.prepare(
    "SELECT token_hash FROM document_states WHERE id=?",
  )
    .bind(created.id)
    .first<{ token_hash: string }>();
  expect(rawRow?.token_hash).toBe(await hashText(created.token));
  expect(rawRow?.token_hash).not.toBe(created.token);

  // Reading with valid token works, but never leaks across documents.
  const fetched = await content.fetch(
    new Request(stateUrl(docA.id), {
      headers: { "X-State-Token": created.token },
    }),
    contentEnv,
  );
  expect(fetched.status).toBe(200);
  expect(await fetched.json()).toMatchObject({
    id: created.id,
    data: { count: 1, note: "hello 🌱" },
    version: 1,
  });
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docB.id), {
          headers: { "X-State-Token": created.token },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(404);

  // Concurrent conditional PUTs allow only one writer.
  const put = () =>
    content.fetch(
      new Request(stateUrl(docA.id), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-State-Token": created.token,
          "If-Match": '"1"',
        },
        body: JSON.stringify({ data: { count: 2 } }),
      }),
      contentEnv,
    );
  const race = await Promise.all([put(), put()]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 412]);

  // Deleting the state requires the current version.
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docA.id), {
          method: "DELETE",
          headers: {
            "X-State-Token": created.token,
            "If-Match": '"1"',
          },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(412);
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docA.id), {
          method: "DELETE",
          headers: {
            "X-State-Token": created.token,
            "If-Match": '"2"',
          },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(204);
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docA.id), {
          headers: { "X-State-Token": created.token },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(404);

  // Deleting the parent document cascades and deletes its cloud states.
  const second = (await (
    await content.fetch(
      new Request(stateUrl(docB.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { saved: true } }),
      }),
      contentEnv,
    )
  ).json()) as { token: string };
  expect(
    (
      await request(`/v1/documents/${docB.id}`, {
        method: "DELETE",
        headers: { "If-Match": '"1"' },
      })
    ).status,
  ).toBe(204);
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docB.id), {
          headers: { "X-State-Token": second.token },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(404);
});

it("enforces state API validation, size caps, auth headers, and same-origin checks", async () => {
  const doc = (await (await create()).json()) as { id: string };
  const stateUrl = `http://localhost:8788/api/v1/documents/${doc.id}/state`;

  expect(
    (
      await content.fetch(
        new Request("http://localhost:8788/api/v1/documents/not-a-uuid/state"),
        contentEnv,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await content.fetch(
        new Request(`http://wrong.example/api/v1/documents/${doc.id}/state`),
        contentEnv,
      )
    ).status,
  ).toBe(404);
  expect((await content.fetch(new Request(stateUrl), contentEnv)).status).toBe(
    401,
  );
  expect(
    (
      await content.fetch(
        new Request(stateUrl, { headers: { "X-State-Token": "short" } }),
        contentEnv,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://evil.example",
          },
          body: JSON.stringify({ data: {} }),
        }),
        contentEnv,
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Sec-Fetch-Site": "cross-site",
          },
          body: JSON.stringify({ data: {} }),
        }),
        contentEnv,
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: "{}",
        }),
        contentEnv,
      )
    ).status,
  ).toBe(415);
  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: "a".repeat(524289) }),
        }),
        contentEnv,
      )
    ).status,
  ).toBe(413);
  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: "\ud800" }),
        }),
        contentEnv,
      )
    ).status,
  ).toBe(400);

  const created = (await (
    await content.fetch(
      new Request(stateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { ok: true } }),
      }),
      contentEnv,
    )
  ).json()) as { token: string };

  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-State-Token": created.token,
          },
          body: JSON.stringify({ data: { ok: false } }),
        }),
        contentEnv,
      )
    ).status,
  ).toBe(428);
  expect(
    (
      await content.fetch(
        new Request(stateUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-State-Token": created.token,
            "If-Match": '"1"',
          },
          body: JSON.stringify({}),
        }),
        contentEnv,
      )
    ).status,
  ).toBe(400);
});

it("supports claiming a link state into a future authenticated owner account", async () => {
  const doc = (await (await create()).json()) as { id: string };
  const stateUrl = `http://localhost:8788/api/v1/documents/${doc.id}/state`;
  const created = (await (
    await content.fetch(
      new Request(stateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { progress: 40 } }),
      }),
      contentEnv,
    )
  ).json()) as { token: string };

  const tokenHash = await hashText(created.token);
  const claimed = await claimDocumentState(
    bindings.DB,
    doc.id,
    tokenHash,
    "student-42",
    true,
  );
  expect(claimed?.owner_id).toBe("student-42");
  expect(claimed?.token_hash).toBeNull();
  expect(claimed?.version).toBe(2);

  // Old anonymous link token is revoked once claimed with revokeLinkToken=true.
  expect(
    await getDocumentState(bindings.DB, doc.id, { kind: "token", tokenHash }),
  ).toBeNull();

  // Future authenticated owner can read and conditionally update their state.
  const ownerRow = await getDocumentState(bindings.DB, doc.id, {
    kind: "owner",
    ownerId: "student-42",
  });
  expect(JSON.parse(ownerRow!.data)).toEqual({ progress: 40 });
  const updated = await updateDocumentState(
    bindings.DB,
    doc.id,
    { kind: "owner", ownerId: "student-42" },
    2,
    JSON.stringify({ progress: 100 }),
    16,
  );
  expect(updated?.version).toBe(3);
  expect(JSON.parse(updated!.data)).toEqual({ progress: 100 });
});

it("lists cloud-synced states for a document and supports X-State-Id access", async () => {
  const docA = (await (await create({ title: "Doc A" })).json()) as {
    id: string;
    viewUrl: string;
  };
  const docB = (await (await create({ title: "Doc B" })).json()) as {
    id: string;
  };
  const stateUrl = (id: string) =>
    `http://localhost:8788/api/v1/documents/${id}/state`;

  expect((await request("/v1/documents/not-a-uuid/states")).status).toBe(400);
  expect(
    (await request("/v1/documents/00000000-0000-4000-8000-000000000000/states"))
      .status,
  ).toBe(404);
  expect(
    (await request(`/v1/documents/${docA.id}/states`, { method: "POST" }))
      .status,
  ).toBe(405);

  const first = (await (
    await content.fetch(
      new Request(stateUrl(docA.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { label: "first" } }),
      }),
      contentEnv,
    )
  ).json()) as { id: string; token: string };

  const second = (await (
    await content.fetch(
      new Request(stateUrl(docA.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { label: "second" } }),
      }),
      contentEnv,
    )
  ).json()) as { id: string; token: string };

  // State belonging to another document must not appear in docA's list.
  await content.fetch(
    new Request(stateUrl(docB.id), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: { label: "other-doc" } }),
    }),
    contentEnv,
  );

  // Reading and updating via X-State-Id works for docA, rejects invalid UUIDs and other documents.
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docA.id), {
          headers: { "X-State-Id": "not-a-uuid" },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await content.fetch(
        new Request(stateUrl(docB.id), {
          headers: { "X-State-Id": first.id },
        }),
        contentEnv,
      )
    ).status,
  ).toBe(404);
  const byIdRes = await content.fetch(
    new Request(stateUrl(docA.id), {
      headers: { "X-State-Id": first.id },
    }),
    contentEnv,
  );
  expect(byIdRes.status).toBe(200);
  expect(await byIdRes.json()).toMatchObject({
    id: first.id,
    data: { label: "first" },
    version: 1,
  });

  const updatedRes = await content.fetch(
    new Request(stateUrl(docA.id), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-State-Id": first.id,
        "If-Match": '"1"',
      },
      body: JSON.stringify({ data: { label: "first-updated" } }),
    }),
    contentEnv,
  );
  expect(updatedRes.status).toBe(200);

  const listRes = await request(`/v1/documents/${docA.id}/states`);
  expect(listRes.status).toBe(200);
  const listed = (await listRes.json()) as {
    states: {
      id: string;
      documentId: string;
      version: number;
      viewUrl: string;
    }[];
  };
  expect(listed.states).toHaveLength(2);
  expect(listed.states.map((s) => s.id).sort()).toEqual(
    [first.id, second.id].sort(),
  );
  const listedFirst = listed.states.find((s) => s.id === first.id)!;
  expect(listedFirst.version).toBe(2);
  expect(listedFirst.viewUrl).toBe(`${docA.viewUrl}#sid=${first.id}`);

  // Deleting an individual cloud-synced state requires a valid ID and matching If-Match version,
  // and leaves the parent document and other synced states intact.
  expect(
    (
      await request(`/v1/documents/${docA.id}/states/not-a-uuid`, {
        method: "DELETE",
        headers: { "If-Match": '"1"' },
      })
    ).status,
  ).toBe(400);
  expect(
    (await request(`/v1/documents/${docA.id}/states/${first.id}`)).status,
  ).toBe(405);
  expect(
    (
      await request(`/v1/documents/${docA.id}/states/${first.id}`, {
        method: "DELETE",
      })
    ).status,
  ).toBe(428);
  expect(
    (
      await request(`/v1/documents/${docA.id}/states/${first.id}`, {
        method: "DELETE",
        headers: { "If-Match": '"1"' },
      })
    ).status,
  ).toBe(412);
  expect(
    (
      await request(`/v1/documents/${docB.id}/states/${first.id}`, {
        method: "DELETE",
        headers: { "If-Match": '"2"' },
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await request(`/v1/documents/${docA.id}/states/${first.id}`, {
        method: "DELETE",
        headers: { "If-Match": '"2"' },
      })
    ).status,
  ).toBe(204);

  // Parent document and the remaining synced state still exist.
  expect((await request(`/v1/documents/${docA.id}`)).status).toBe(200);
  const afterDelete = (await (
    await request(`/v1/documents/${docA.id}/states`)
  ).json()) as { states: { id: string }[] };
  expect(afterDelete.states.map((s) => s.id)).toEqual([second.id]);
});
