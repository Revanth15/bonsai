import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import content from "../apps/content/src/index";
import { STORAGE_SDK_JS } from "../apps/content/src/generated/storage-sdk";
import {
  API_KEY_PREFIX,
  DEFAULT_WORKSPACE_ID,
  STATE_TOKEN_HEADER,
  WORKSPACE_ID_HEADER,
  type ApiKeyList,
  type ClaimStateResponse,
  type CreatedApiKey,
  type DocumentList,
  type DocumentMetadata,
  type DocumentStateList,
  type SessionResponse,
  type ViewerTokenResponse,
  type WorkspaceMembershipSummary,
} from "../packages/contracts/src/index";
import * as core from "../packages/core/src/index";
import { resolveAuthSecret } from "../packages/core/src/auth";
import { computeJitteredIntervalMs } from "../apps/content/client/sync";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const contentEnv: ContentEnv = {
  DB: bindings.DB,
  CONTENT_BUCKET: bindings.CONTENT_BUCKET,
  CONTENT_BASE_URL: "http://localhost:8788/d/{id}",
  ADMIN_ORIGIN: "http://localhost:8787",
};

const origin = "http://localhost:8787";

function getSetCookies(headers: Headers): string[] {
  const fn = (headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof fn === "function") return fn.call(headers);
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function extractCookieHeader(response: Response): string {
  return getSetCookies(response.headers)
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

function mgmtFetch(
  path: string,
  init: RequestInit = {},
  envOverride: Partial<ManagementEnv> = {},
) {
  return management.fetch(new Request(origin + path, init), {
    ...bindings,
    ...envOverride,
  });
}

async function signUpUser(input: {
  name: string;
  email: string;
  password: string;
}) {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  expect(res.status).toBe(200);
  const cookie = extractCookieHeader(res);
  expect(cookie.length).toBeGreaterThan(0);
  const setCookies = getSetCookies(res.headers);
  const body = (await res.json()) as {
    user: { id: string; email: string; name: string };
  };
  return { user: body.user, cookie, setCookies, response: res };
}

async function createDocForCookie(
  cookie: string,
  overrides: Record<string, unknown> = {},
  extraHeaders: Record<string, string> = {},
) {
  return mgmtFetch("/v1/documents", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      ...extraHeaders,
    },
    body: JSON.stringify({
      title: "Private Notes",
      filename: "notes.html",
      html: "<!doctype html><html><head><title>Notes</title></head><body><h1>Hello</h1></body></html>",
      ...overrides,
    }),
  });
}

beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

beforeEach(async () => {
  await bindings.DB.batch([
    bindings.DB.prepare("DELETE FROM api_keys"),
    bindings.DB.prepare("DELETE FROM workspace_members"),
    bindings.DB.prepare("DELETE FROM document_content_fts"),
    bindings.DB.prepare("DELETE FROM documents_fts"),
    bindings.DB.prepare("DELETE FROM document_states"),
    bindings.DB.prepare("DELETE FROM document_versions"),
    bindings.DB.prepare("DELETE FROM documents"),
    bindings.DB.prepare("DELETE FROM folders"),
    bindings.DB.prepare("DELETE FROM workspaces WHERE id != ?").bind(
      DEFAULT_WORKSPACE_ID,
    ),
    bindings.DB.prepare("DELETE FROM invitation"),
    bindings.DB.prepare("DELETE FROM member"),
    bindings.DB.prepare("DELETE FROM organization"),
    bindings.DB.prepare("DELETE FROM verification"),
    bindings.DB.prepare("DELETE FROM account"),
    bindings.DB.prepare("DELETE FROM session"),
    bindings.DB.prepare("DELETE FROM user"),
    bindings.DB.prepare("DELETE FROM jwks"),
  ]);
  const listed = await bindings.CONTENT_BUCKET.list();
  if (listed.objects.length > 0) {
    await bindings.CONTENT_BUCKET.delete(listed.objects.map((o) => o.key));
  }
});

describe("Stage 2: Email + Password Auth, Google OAuth, Host-Only Cookies & Multi-User Isolation", () => {
  it("supports Email+Password sign-up, PBKDF2 hashing, host-only cookies, session discovery, and sign-out", async () => {
    // Unauthenticated /v1/session returns 200 authenticated=false; /v1/documents returns 401.
    const anonSession = (await (
      await mgmtFetch("/v1/session")
    ).json()) as SessionResponse;
    expect(anonSession.authenticated).toBe(false);
    expect(anonSession.providers.emailPassword).toBe(true);
    expect(anonSession.providers.google).toBe(false);

    const unauthDocs = await mgmtFetch("/v1/documents");
    expect(unauthDocs.status).toBe(401);

    // Sign up with Email + Password.
    const alice = await signUpUser({
      name: "Alice Tan",
      email: "alice@example.com",
      password: "super-secure-password-123",
    });

    // Guardrail #1: strictly host-only cookies (NO Domain= attribute!), HttpOnly, SameSite=Lax.
    expect(alice.setCookies.length).toBeGreaterThan(0);
    for (const sc of alice.setCookies) {
      expect(sc.toLowerCase()).not.toContain("domain=");
      expect(sc.toLowerCase()).toContain("httponly");
      expect(sc.toLowerCase()).toContain("samesite=lax");
    }

    // Verify password is stored hashed with pbkdf2_sha256$100000$, never plaintext.
    const acctRow = await bindings.DB.prepare(
      "SELECT password FROM account WHERE userId = ?",
    )
      .bind(alice.user.id)
      .first<{ password: string | null }>();
    expect(acctRow?.password).toMatch(
      /^pbkdf2_sha256\$100000\$[0-9a-f]+\$[0-9a-f]+$/,
    );
    expect(acctRow?.password).not.toContain("super-secure-password-123");

    // Verify personal workspace was automatically provisioned.
    const sessionRes = await mgmtFetch("/v1/session", {
      headers: { Cookie: alice.cookie },
    });
    expect(sessionRes.status).toBe(200);
    const session = (await sessionRes.json()) as SessionResponse;
    expect(session.authenticated).toBe(true);
    expect(session.user?.email).toBe("alice@example.com");
    expect(session.activeWorkspace?.type).toBe("personal");
    expect(session.activeWorkspace?.role).toBe("owner");
    expect(session.activeWorkspace?.id).not.toBe(DEFAULT_WORKSPACE_ID);

    // Wrong password rejected.
    const badLogin = await mgmtFetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "alice@example.com",
        password: "wrong-password-123",
      }),
    });
    expect(badLogin.status).toBe(401);

    // Valid sign-in works and emits host-only cookie.
    const goodLogin = await mgmtFetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "alice@example.com",
        password: "super-secure-password-123",
      }),
    });
    expect(goodLogin.status).toBe(200);
    for (const sc of getSetCookies(goodLogin.headers)) {
      expect(sc.toLowerCase()).not.toContain("domain=");
    }

    // Cross-origin sign-out attempt is rejected by CSRF protection.
    const crossOriginSignOut = await mgmtFetch("/api/auth/sign-out", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        Cookie: alice.cookie,
      },
      body: JSON.stringify({}),
    });
    expect(crossOriginSignOut.status).toBe(403);

    // Same-origin sign-out immediately invalidates session.
    const signOutRes = await mgmtFetch("/api/auth/sign-out", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: alice.cookie,
      },
      body: JSON.stringify({}),
    });
    expect(signOutRes.status).toBe(200);

    const afterSignOut = await mgmtFetch("/v1/documents", {
      headers: { Cookie: alice.cookie },
    });
    expect(afterSignOut.status).toBe(401);
  });

  it("exposes Continue with Google OAuth PKCE flow when GOOGLE_CLIENT_ID & SECRET are configured and serves /api/auth/jwks", async () => {
    const googleEnv: Partial<ManagementEnv> = {
      GOOGLE_CLIENT_ID: "test-google-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "test-google-client-secret",
    };

    const session = (await (
      await mgmtFetch("/v1/session", {}, googleEnv)
    ).json()) as SessionResponse;
    expect(session.providers).toEqual({
      emailPassword: true,
      google: true,
      emailVerification: false,
      passwordReset: false,
    });

    const oauthStart = await mgmtFetch(
      "/api/auth/sign-in/social",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/",
          disableRedirect: true,
        }),
      },
      googleEnv,
    );
    expect(oauthStart.status).toBe(200);
    const payload = (await oauthStart.json()) as { url?: string };
    expect(payload.url).toBeTruthy();
    const authUrl = new URL(payload.url!);
    expect(authUrl.origin).toBe("https://accounts.google.com");
    expect(authUrl.searchParams.get("client_id")).toBe(
      "test-google-client-id.apps.googleusercontent.com",
    );
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:8787/api/auth/callback/google",
    );
    expect(authUrl.searchParams.get("state")).toBeTruthy();
    expect(authUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");

    // OAuth state cookies must also be strictly host-only (no Domain=).
    for (const sc of getSetCookies(oauthStart.headers)) {
      expect(sc.toLowerCase()).not.toContain("domain=");
      expect(sc.toLowerCase()).toContain("httponly");
    }

    // JWKS endpoint (Stage 3 MCP OAuth 2.1 readiness) works.
    const jwksRes = await mgmtFetch("/api/auth/jwks");
    expect(jwksRes.status).toBe(200);
    const jwks = (await jwksRes.json()) as { keys: unknown[] };
    expect(Array.isArray(jwks.keys)).toBe(true);
  });

  it("enforces strict multi-user and multi-workspace isolation across documents, search, versions, and viewer tokens", async () => {
    const alice = await signUpUser({
      name: "Alice",
      email: "alice-iso@example.com",
      password: "password-alice-123",
    });
    const bob = await signUpUser({
      name: "Bob",
      email: "bob-iso@example.com",
      password: "password-bob-123",
    });

    const aliceDocRes = await createDocForCookie(alice.cookie, {
      title: "Alice Secret Exam",
      filename: "alice-exam.html",
      subject: "Physics",
    });
    expect(aliceDocRes.status).toBe(201);
    const aliceDoc = (await aliceDocRes.json()) as DocumentMetadata;

    const bobDocRes = await createDocForCookie(bob.cookie, {
      title: "Bob Notes",
      filename: "bob.html",
    });
    expect(bobDocRes.status).toBe(201);
    const bobDoc = (await bobDocRes.json()) as DocumentMetadata;

    expect(aliceDoc.workspaceId).not.toBe(bobDoc.workspaceId);

    // Bob's list & FTS search never see Alice's document.
    const bobList = (await (
      await mgmtFetch("/v1/documents", { headers: { Cookie: bob.cookie } })
    ).json()) as DocumentList;
    expect(bobList.documents.map((d) => d.id)).toEqual([bobDoc.id]);

    const bobSearch = (await (
      await mgmtFetch("/v1/documents?search=Alice", {
        headers: { Cookie: bob.cookie },
      })
    ).json()) as DocumentList;
    expect(bobSearch.documents).toEqual([]);

    // Direct ID access by Bob returns 404 (no existence leak).
    expect(
      (
        await mgmtFetch(`/v1/documents/${aliceDoc.id}`, {
          headers: { Cookie: bob.cookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await mgmtFetch(`/v1/documents/${aliceDoc.id}/content`, {
          headers: { Cookie: bob.cookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await mgmtFetch(`/v1/documents/${aliceDoc.id}/versions`, {
          headers: { Cookie: bob.cookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await mgmtFetch(`/v1/documents/${aliceDoc.id}/viewer-token`, {
          method: "POST",
          headers: { Cookie: bob.cookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await mgmtFetch(`/v1/documents/${aliceDoc.id}`, {
          method: "DELETE",
          headers: { Cookie: bob.cookie, "If-Match": '"1"' },
        })
      ).status,
    ).toBe(404);

    // Bob cannot switch into Alice's workspace via X-Workspace-Id.
    expect(
      (
        await mgmtFetch("/v1/documents", {
          headers: {
            Cookie: bob.cookie,
            [WORKSPACE_ID_HEADER]: aliceDoc.workspaceId,
          },
        })
      ).status,
    ).toBe(403);

    // Free plan users cannot create organization workspaces (prevents free quota multiplication).
    const freeOrgRes = await mgmtFetch("/v1/workspaces", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
      },
      body: JSON.stringify({ name: "Free Bypass Attempt", slug: "free-bypass" }),
    });
    expect(freeOrgRes.status).toBe(403);
    const freeOrgErr = (await freeOrgRes.json()) as {
      error: { code: string };
    };
    expect(freeOrgErr.error.code).toBe("PLAN_UPGRADE_REQUIRED");

    // Once upgraded to Bloom, Alice can create an organization workspace and isolate docs inside it.
    await bindings.DB.prepare(
      "UPDATE workspaces SET plan_tier = 'bloom' WHERE id = ?",
    )
      .bind(aliceDoc.workspaceId)
      .run();
    await core.invalidateWorkspaceEntitlementsCache(
      bindings.AUTH_KV,
      aliceDoc.workspaceId,
    );

    const orgRes = await mgmtFetch("/v1/workspaces", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
      },
      body: JSON.stringify({ name: "Tuition Centre A", slug: "centre-a" }),
    });
    expect(orgRes.status).toBe(201);
    const orgWs = (await orgRes.json()) as WorkspaceMembershipSummary;
    expect(orgWs.type).toBe("organization");
    expect(orgWs.role).toBe("owner");

    const orgDocRes = await createDocForCookie(
      alice.cookie,
      { title: "Org Worksheet" },
      { [WORKSPACE_ID_HEADER]: orgWs.id },
    );
    expect(orgDocRes.status).toBe(201);
    const orgDoc = (await orgDocRes.json()) as DocumentMetadata;
    expect(orgDoc.workspaceId).toBe(orgWs.id);

    // Personal workspace list does not include org workspace doc.
    const personalList = (await (
      await mgmtFetch("/v1/documents", { headers: { Cookie: alice.cookie } })
    ).json()) as DocumentList;
    expect(personalList.documents.map((d) => d.id)).toEqual([aliceDoc.id]);
  });
});

describe("Stage 2: Ed25519 Viewer JWTs, Content Isolation, Edge Hydration & Legacy #s= Claim", () => {
  it("mints Ed25519 Viewer JWTs, blocks private docs without valid JWT, rejects forged/cross-doc/expired tokens, and never leaks cookies", async () => {
    const alice = await signUpUser({
      name: "Alice Viewer",
      email: "alice-viewer@example.com",
      password: "password-viewer-123",
    });

    const doc1 = (await (
      await createDocForCookie(alice.cookie, { title: "Private Doc 1" })
    ).json()) as DocumentMetadata;
    const doc2 = (await (
      await createDocForCookie(alice.cookie, { title: "Private Doc 2" })
    ).json()) as DocumentMetadata;

    // Anonymous request to private doc on content origin -> 404 (zero existence leak).
    const unauthContent = await content.fetch(
      new Request(doc1.viewUrl),
      contentEnv,
    );
    expect(unauthContent.status).toBe(404);
    expect(getSetCookies(unauthContent.headers)).toEqual([]);

    // Mint Viewer JWT for doc1.
    const mintRes = await mgmtFetch(`/v1/documents/${doc1.id}/viewer-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
      },
      body: JSON.stringify({ mode: "view", canWriteState: true }),
    });
    expect(mintRes.status).toBe(200);
    const minted = (await mintRes.json()) as ViewerTokenResponse;
    expect(minted.viewerUrl).toContain(`?vt=${minted.token}`);

    // Verify JWT header is strictly EdDSA.
    const headerJson = JSON.parse(
      atob(minted.token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/")),
    ) as { alg: string; typ: string };
    expect(headerJson.alg).toBe("EdDSA");
    expect(headerJson.typ).toBe("JWT");

    // Valid Viewer JWT serves private doc and emits ZERO Set-Cookie headers.
    const okContent = await content.fetch(
      new Request(minted.viewerUrl),
      contentEnv,
    );
    expect(okContent.status).toBe(200);
    expect(getSetCookies(okContent.headers)).toEqual([]);
    const okHtml = await okContent.text();
    expect(okHtml).toContain('id="__hd_initial_state__"');
    expect(okHtml).toContain('"mode":"account"');

    // Cross-document attack: doc1 Viewer JWT rejected on doc2 (HTML + State API).
    const crossDocHtml = await content.fetch(
      new Request(`${doc2.viewUrl}?vt=${minted.token}`),
      contentEnv,
    );
    expect(crossDocHtml.status).toBe(403);

    const crossDocState = await content.fetch(
      new Request(`http://localhost:8788/api/v1/documents/${doc2.id}/state`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${minted.token}`,
        },
        body: JSON.stringify({ data: { stolen: true } }),
      }),
      contentEnv,
    );
    expect(crossDocState.status).toBe(403);

    // Exfiltrated Viewer JWT must NEVER be accepted by management API.
    const mgmtWithViewerJwt = await mgmtFetch("/v1/documents", {
      headers: { Authorization: `Bearer ${minted.token}` },
    });
    expect(mgmtWithViewerJwt.status).toBe(401);

    // Tampered signature rejected.
    const parts = minted.token.split(".");
    const tamperedSig =
      parts[2].slice(0, -2) + (parts[2].endsWith("AA") ? "BB" : "AA");
    const tamperedRes = await content.fetch(
      new Request(`${doc1.viewUrl}?vt=${parts[0]}.${parts[1]}.${tamperedSig}`),
      contentEnv,
    );
    expect(tamperedRes.status).toBe(401);

    // Algorithm confusion (alg: "none") rejected.
    const algNoneHeader = btoa(JSON.stringify({ alg: "none", typ: "JWT" }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const algNoneRes = await content.fetch(
      new Request(
        `${doc1.viewUrl}?vt=${algNoneHeader}.${parts[1]}.${parts[2]}`,
      ),
      contentEnv,
    );
    expect(algNoneRes.status).toBe(401);

    // Expired Viewer JWT rejected.
    const privJwk = core.resolveViewerPrivateKeyJwk(undefined, origin);
    const expired = await core.signViewerJwt(
      {
        sub: alice.user.id,
        workspaceId: doc1.workspaceId,
        docId: doc1.id,
        version: 1,
        nowSeconds: Math.floor(Date.now() / 1000) - 7200,
        ttlSeconds: 60,
      },
      privJwk,
    );
    const expiredRes = await content.fetch(
      new Request(`${doc1.viewUrl}?vt=${expired.token}`),
      contentEnv,
    );
    expect(expiredRes.status).toBe(401);

    // Read-only Viewer JWT (canWriteState: false) allows GET state but rejects writes.
    const roMint = (await (
      await mgmtFetch(`/v1/documents/${doc1.id}/viewer-token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: alice.cookie,
        },
        body: JSON.stringify({ mode: "exam", canWriteState: false }),
      })
    ).json()) as ViewerTokenResponse;

    const roWrite = await content.fetch(
      new Request(`http://localhost:8788/api/v1/documents/${doc1.id}/state`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${roMint.token}`,
        },
        body: JSON.stringify({ data: { attempt: 1 } }),
      }),
      contentEnv,
    );
    expect(roWrite.status).toBe(403);
  });

  it("supports account-scoped cloud sync with edge-injected hydration and claims legacy #s= state into user account", async () => {
    const alice = await signUpUser({
      name: "Alice Sync",
      email: "alice-sync@example.com",
      password: "password-sync-123",
    });

    const doc = (await (
      await createDocForCookie(alice.cookie, {
        title: "Unlisted Legacy Quiz",
        visibility: "unlisted",
      })
    ).json()) as DocumentMetadata;

    // 1. Anonymous user creates a legacy #s= cloud state on the unlisted doc.
    const legacyCreate = await content.fetch(
      new Request(`http://localhost:8788/api/v1/documents/${doc.id}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: {
            format: "localStorage-v1",
            items: { answer: "Legacy Answer 42" },
          },
        }),
      }),
      contentEnv,
    );
    expect(legacyCreate.status).toBe(201);
    const legacyBody = (await legacyCreate.json()) as {
      id: string;
      token: string;
      mode: string;
    };
    expect(legacyBody.mode).toBe("link");
    expect(legacyBody.token).toBeTruthy();

    // 2. Signed-in Alice claims the legacy #s= state into her account (revoking link token).
    const claimRes = await mgmtFetch(`/v1/documents/${doc.id}/states/claim`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
      },
      body: JSON.stringify({
        token: legacyBody.token,
        revokeLinkToken: true,
      }),
    });
    expect(claimRes.status).toBe(200);
    const claimed = (await claimRes.json()) as ClaimStateResponse;
    expect(claimed.claimed).toBe(true);
    expect(claimed.state.mode).toBe("account");
    expect(claimed.state.data).toEqual({
      format: "localStorage-v1",
      items: { answer: "Legacy Answer 42" },
    });

    // 3. Old anonymous link token is now revoked.
    const oldTokenRead = await content.fetch(
      new Request(`http://localhost:8788/api/v1/documents/${doc.id}/state`, {
        headers: { [STATE_TOKEN_HEADER]: legacyBody.token },
      }),
      contentEnv,
    );
    expect(oldTokenRead.status).toBe(404);

    // 4. Alice opens the doc with her Viewer JWT -> claimed state is edge-injected!
    const minted = (await (
      await mgmtFetch(`/v1/documents/${doc.id}/viewer-token`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      })
    ).json()) as ViewerTokenResponse;

    const served = await content.fetch(
      new Request(minted.viewerUrl),
      contentEnv,
    );
    expect(served.status).toBe(200);
    const servedHtml = await served.text();
    expect(servedHtml).toContain("Legacy Answer 42");

    // 5. Alice updates her account state via Viewer JWT + If-Match.
    const updateRes = await content.fetch(
      new Request(`http://localhost:8788/api/v1/documents/${doc.id}/state`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${minted.token}`,
          "If-Match": `"${claimed.state.version}"`,
        },
        body: JSON.stringify({
          data: {
            format: "localStorage-v1",
            items: { answer: "Updated Account Answer 99" },
          },
        }),
      }),
      contentEnv,
    );
    expect(updateRes.status).toBe(200);

    // 6. Management states list shows Alice's account state.
    const statesList = (await (
      await mgmtFetch(`/v1/documents/${doc.id}/states`, {
        headers: { Cookie: alice.cookie },
      })
    ).json()) as DocumentStateList;
    expect(statesList.states).toHaveLength(1);
    expect(statesList.states[0].mode).toBe("account");

    // 7. Claiming another legacy token when account state already exists -> 409 unless overwrite: true.
    const secondLegacy = (await (
      await content.fetch(
        new Request(`http://localhost:8788/api/v1/documents/${doc.id}/state`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: {
              format: "localStorage-v1",
              items: { answer: "Replacement Value" },
            },
          }),
        }),
        contentEnv,
      )
    ).json()) as { token: string };

    const conflictClaim = await mgmtFetch(
      `/v1/documents/${doc.id}/states/claim`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: alice.cookie,
        },
        body: JSON.stringify({ token: secondLegacy.token }),
      },
    );
    expect(conflictClaim.status).toBe(409);

    const overwriteClaim = await mgmtFetch(
      `/v1/documents/${doc.id}/states/claim`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: alice.cookie,
        },
        body: JSON.stringify({
          token: secondLegacy.token,
          overwrite: true,
          revokeLinkToken: true,
        }),
      },
    );
    expect(overwriteClaim.status).toBe(200);
    expect(
      ((await overwriteClaim.json()) as ClaimStateResponse).state.data,
    ).toEqual({
      format: "localStorage-v1",
      items: { answer: "Replacement Value" },
    });
  });
});

describe("Stage 2: API Keys, Scopes, KV Rate Limiting, Production Fail-Closed & SDK Jitter", () => {
  it("creates, authenticates, scope-enforces, and revokes hd_live_ API keys without storing raw secrets", async () => {
    const alice = await signUpUser({
      name: "Alice CLI",
      email: "alice-cli@example.com",
      password: "password-cli-123",
    });

    // Create a read-only API key.
    const roRes = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
      },
      body: JSON.stringify({
        name: "Read-Only CI",
        scopes: ["documents:read", "workspace:read"],
      }),
    });
    expect(roRes.status).toBe(201);
    const roKey = (await roRes.json()) as CreatedApiKey;
    expect(roKey.key.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(roKey.scopes).toEqual(["documents:read", "workspace:read"]);

    // Verify D1 stores only key_hash (never the raw key).
    const row = await bindings.DB.prepare(
      "SELECT key_hash, key_prefix FROM api_keys WHERE id = ?",
    )
      .bind(roKey.id)
      .first<{ key_hash: string; key_prefix: string }>();
    expect(row?.key_hash).toHaveLength(64);
    expect(row?.key_hash).not.toBe(roKey.key);

    // List endpoint never exposes raw key.
    const listed = (await (
      await mgmtFetch("/v1/api-keys", { headers: { Cookie: alice.cookie } })
    ).json()) as ApiKeyList;
    expect(listed.apiKeys).toHaveLength(1);
    expect("key" in listed.apiKeys[0]).toBe(false);

    // Read-only key can GET /v1/documents but cannot POST /v1/documents.
    const listWithKey = await mgmtFetch("/v1/documents", {
      headers: { Authorization: `Bearer ${roKey.key}` },
    });
    expect(listWithKey.status).toBe(200);

    const writeWithRoKey = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${roKey.key}`,
      },
      body: JSON.stringify({
        title: "Blocked",
        filename: "blocked.html",
        html: "<h1>No</h1>",
      }),
    });
    expect(writeWithRoKey.status).toBe(403);

    // API keys cannot mint other API keys.
    const keyCreatingKey = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${roKey.key}`,
      },
      body: JSON.stringify({ name: "Escalation" }),
    });
    expect(keyCreatingKey.status).toBe(403);

    // Free tier allows 1 active API key at a time — revoke the read-only key before minting the CLI key.
    const revokeRoRes = await mgmtFetch(`/v1/api-keys/${roKey.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(revokeRoRes.status).toBe(200);

    // Full-scope key can upload documents cleanly (CLI flow).
    const rwKey = (await (
      await mgmtFetch("/v1/api-keys", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: alice.cookie,
        },
        body: JSON.stringify({ name: "Laptop CLI" }),
      })
    ).json()) as CreatedApiKey;

    const cliCreate = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rwKey.key}`,
      },
      body: JSON.stringify({
        title: "CLI Uploaded",
        filename: "cli.html",
        html: "<!doctype html><html><body><h1>CLI</h1></body></html>",
      }),
    });
    expect(cliCreate.status).toBe(201);

    // Revoking immediately rejects the key.
    const revokeRes = await mgmtFetch(`/v1/api-keys/${rwKey.id}`, {
      method: "DELETE",
      headers: { Cookie: alice.cookie },
    });
    expect(revokeRes.status).toBe(200);

    const afterRevoke = await mgmtFetch("/v1/documents", {
      headers: { Authorization: `Bearer ${rwKey.key}` },
    });
    expect(afterRevoke.status).toBe(401);
  });

  it("enforces KV rate limiting, production fail-closed secrets, zero sync XHR, and ±20% sync jitter", async () => {
    // 1. KV rate limiting (AUTH_KV) blocks after limit is exceeded.
    const key = `test-ip-${crypto.randomUUID()}`;
    for (let i = 0; i < 3; i++) {
      await core.assertRateLimit({
        kv: bindings.AUTH_KV,
        namespace: "unit-test",
        key,
        limit: 3,
        windowSeconds: 60,
      });
    }
    await expect(
      core.assertRateLimit({
        kv: bindings.AUTH_KV,
        namespace: "unit-test",
        key,
        limit: 3,
        windowSeconds: 60,
      }),
    ).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED" });

    // 2. Production fail-closed checks (never fall back to dev keys on non-localhost origins).
    expect(() =>
      core.resolveViewerPrivateKeyJwk(undefined, "https://app.mybonsai.space"),
    ).toThrow(/VIEWER_JWT_PRIVATE_KEY/);
    expect(() =>
      core.resolveViewerPublicKeyJwk(
        undefined,
        "https://content.mybonsai.space",
      ),
    ).toThrow(/VIEWER_JWT_PUBLIC_KEY/);
    expect(() => resolveAuthSecret({}, "https://app.mybonsai.space")).toThrow(
      /BETTER_AUTH_SECRET/,
    );

    // 3. Generated storage SDK contains zero XMLHttpRequest calls.
    expect(STORAGE_SDK_JS).not.toContain("XMLHttpRequest");

    // 4. ±20% jitter stays strictly inside [0.8 * base, 1.2 * base].
    expect(computeJitteredIntervalMs(30_000, () => 0)).toBe(24_000);
    expect(computeJitteredIntervalMs(30_000, () => 0.5)).toBe(30_000);
    expect(computeJitteredIntervalMs(30_000, () => 0.999999)).toBe(36_000);
    expect(computeJitteredIntervalMs(50, () => 0)).toBe(100);
  });
});
