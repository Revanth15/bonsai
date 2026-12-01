import {
  D1_BOOKMARK_HEADER,
  WORKSPACE_ID_HEADER,
  type ApiKeyList,
  type ClaimStateResponse,
  type CreatedApiKey,
  type DocumentList,
  type DocumentMetadata,
  type DocumentStateList,
  type DocumentVersionList,
  type DocumentVisibility,
  type FolderList,
  type SessionResponse,
  type ViewerMode,
  type ViewerTokenResponse,
  type WorkspaceMembershipSummary,
  type WorkspaceSummary,
} from "../../../../../packages/contracts/src/index";

let latestD1Bookmark: string | null = null;
let activeWorkspaceId: string | null = null;

export function setActiveWorkspaceId(workspaceId: string | null) {
  activeWorkspaceId = workspaceId;
}

export function getActiveWorkspaceId(): string | null {
  return activeWorkspaceId;
}

export function resetApiClientState() {
  latestD1Bookmark = null;
  activeWorkspaceId = null;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (latestD1Bookmark && !headers.has(D1_BOOKMARK_HEADER)) {
    headers.set(D1_BOOKMARK_HEADER, latestD1Bookmark);
  }
  if (
    activeWorkspaceId &&
    path.startsWith("/v1/") &&
    !headers.has(WORKSPACE_ID_HEADER)
  ) {
    headers.set(WORKSPACE_ID_HEADER, activeWorkspaceId);
  }
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers,
  });
  const nextBookmark = response.headers.get(D1_BOOKMARK_HEADER);
  if (nextBookmark) {
    latestD1Bookmark = nextBookmark;
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as {
      error?: { message?: string };
      message?: string;
    } | null;
    throw new Error(
      data?.error?.message ??
        data?.message ??
        `Request failed (${response.status}).`,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const documentKeys = {
  all: ["documents"] as const,
  session: () => ["session"] as const,
  workspace: () => ["workspace"] as const,
  apiKeys: () => ["api-keys"] as const,
  folders: () => ["folders"] as const,
  lists: () => [...documentKeys.all, "list"] as const,
  list: (search: string) => [...documentKeys.lists(), search] as const,
  details: () => [...documentKeys.all, "detail"] as const,
  detail: (id: string) => [...documentKeys.details(), id] as const,
  viewerToken: (id: string) =>
    [...documentKeys.detail(id), "viewer-token"] as const,
  states: (id: string) => [...documentKeys.detail(id), "states"] as const,
  versions: (id: string) => [...documentKeys.detail(id), "versions"] as const,
};

// --- Auth & Session ---

export function getSession(signal?: AbortSignal): Promise<SessionResponse> {
  return apiFetch<SessionResponse>("/v1/session", { signal });
}

export function signInWithEmail(input: {
  email: string;
  password: string;
}): Promise<{ user: unknown; token?: string }> {
  return apiFetch("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      rememberMe: true,
    }),
  });
}

export function signUpWithEmail(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: unknown; token?: string }> {
  return apiFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name,
      email: input.email,
      password: input.password,
    }),
  });
}

export function startGoogleSignIn(
  callbackURL: string,
): Promise<{ url?: string; redirect?: boolean }> {
  return apiFetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: "google",
      callbackURL,
      disableRedirect: true,
    }),
  });
}

export async function signOut(): Promise<void> {
  await apiFetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  resetApiClientState();
}

// --- Workspaces & API Keys ---

export function getWorkspace(signal?: AbortSignal): Promise<WorkspaceSummary> {
  return apiFetch<WorkspaceSummary>("/v1/workspace", { signal });
}

export function createOrganizationWorkspace(input: {
  name: string;
  slug?: string;
}): Promise<WorkspaceMembershipSummary> {
  return apiFetch<WorkspaceMembershipSummary>("/v1/workspaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function listApiKeys(signal?: AbortSignal): Promise<ApiKeyList> {
  return apiFetch<ApiKeyList>("/v1/api-keys", { signal });
}

export function createApiKey(input: {
  name: string;
  scopes?: string[];
  expiresAt?: string;
}): Promise<CreatedApiKey> {
  return apiFetch<CreatedApiKey>("/v1/api-keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function revokeApiKey(keyId: string): Promise<void> {
  return apiFetch<void>(`/v1/api-keys/${keyId}`, {
    method: "DELETE",
  });
}

// --- Documents & States ---

export function listFolders(signal?: AbortSignal): Promise<FolderList> {
  return apiFetch<FolderList>("/v1/folders", { signal });
}

export function listDocumentVersions(
  id: string,
  signal?: AbortSignal,
): Promise<DocumentVersionList> {
  return apiFetch<DocumentVersionList>(`/v1/documents/${id}/versions`, {
    signal,
  });
}

export function listDocuments(
  search: string,
  cursor?: string | null,
  signal?: AbortSignal,
): Promise<DocumentList> {
  const params = new URLSearchParams({
    limit: "25",
    search,
  });
  if (cursor) params.set("cursor", cursor);
  return apiFetch<DocumentList>(`/v1/documents?${params}`, { signal });
}

export function getDocument(
  id: string,
  signal?: AbortSignal,
): Promise<DocumentMetadata> {
  return apiFetch<DocumentMetadata>(`/v1/documents/${id}`, { signal });
}

export function mintDocumentViewerToken(
  id: string,
  options: { mode?: ViewerMode; canWriteState?: boolean } = {},
  signal?: AbortSignal,
): Promise<ViewerTokenResponse> {
  return apiFetch<ViewerTokenResponse>(`/v1/documents/${id}/viewer-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
    signal,
  });
}

export function listDocumentStates(
  id: string,
  signal?: AbortSignal,
): Promise<DocumentStateList> {
  return apiFetch<DocumentStateList>(`/v1/documents/${id}/states`, { signal });
}

export function claimLegacyState(input: {
  documentId: string;
  token: string;
  revokeLinkToken?: boolean;
  overwrite?: boolean;
}): Promise<ClaimStateResponse> {
  return apiFetch<ClaimStateResponse>(
    `/v1/documents/${input.documentId}/states/claim`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: input.token,
        revokeLinkToken: input.revokeLinkToken ?? true,
        overwrite: input.overwrite ?? false,
      }),
    },
  );
}

export function createDocument(input: {
  title: string;
  filename: string;
  html: string;
  visibility?: DocumentVisibility;
}): Promise<DocumentMetadata> {
  return apiFetch<DocumentMetadata>("/v1/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function replaceDocumentContent(input: {
  id: string;
  version: number;
  html: string;
}): Promise<DocumentMetadata> {
  return apiFetch<DocumentMetadata>(`/v1/documents/${input.id}/content`, {
    method: "PUT",
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "If-Match": `"${input.version}"`,
    },
    body: input.html,
  });
}

export function updateDocumentDetails(input: {
  id: string;
  version: number;
  title?: string;
  filename?: string;
  visibility?: DocumentVisibility;
}): Promise<DocumentMetadata> {
  const payload: Record<string, unknown> = {};
  if (input.title !== undefined) payload.title = input.title;
  if (input.filename !== undefined) payload.filename = input.filename;
  if (input.visibility !== undefined) payload.visibility = input.visibility;
  return apiFetch<DocumentMetadata>(`/v1/documents/${input.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${input.version}"`,
    },
    body: JSON.stringify(payload),
  });
}

export function deleteDocument(input: {
  id: string;
  version: number;
}): Promise<void> {
  return apiFetch<void>(`/v1/documents/${input.id}`, {
    method: "DELETE",
    headers: { "If-Match": `"${input.version}"` },
  });
}

export function deleteDocumentState(input: {
  documentId: string;
  stateId: string;
  version: number;
}): Promise<void> {
  return apiFetch<void>(
    `/v1/documents/${input.documentId}/states/${input.stateId}`,
    {
      method: "DELETE",
      headers: { "If-Match": `"${input.version}"` },
    },
  );
}
