import {
  D1_BOOKMARK_HEADER,
  PASSCODE_HEADER,
  WORKSPACE_ID_HEADER,
  type ApiKeyList,
  type AttemptWorkAttachment,
  type AuthIdentifyResponse,
  type BillingStatusResponse,
  type ChangePasswordResponse,
  type CheckoutPlanId,
  type CheckoutSessionResponse,
  type CloneDocumentResponse,
  type CloneExamPackResponse,
  type ConfirmCheckoutResponse,
  type CreatedApiKey,
  type DeckDocumentResponse,
  type DeckPatchOperation,
  type StagedDeckImportRecord,
  type DeleteAccountResponse,
  type DocumentKind,
  type DocumentList,
  type DocumentMetadata,
  type DocumentStateList,
  type DocumentTextResponse,
  type DocumentVersionList,
  type DocumentVisibility,
  type DueFlashcardsResponse,
  type ExamDetail,
  type ExamListResponse,
  type ExamStatus,
  type FileAnnotationColor,
  type FileAnnotationKind,
  type FileAnnotationListResponse,
  type FileAnnotationRecord,
  type FlashcardMissReason,
  type FlashcardRating,
  type FolderList,
  type FolderRecord,
  type GrowthSummaryResponse,
  type MistakeBankResponse,
  type NormalizedAnnotationRect,
  type OAuthAuthorizeInfoResponse,
  type OAuthConnectedTokenList,
  type PdfExportAllowanceResponse,
  type PortalSessionResponse,
  type PublicSharedDocumentResponse,
  type PublicSharedExamPackResponse,
  type QuestionConfidence,
  type QuizAttemptDetail,
  type QuizAttemptList,
  type QuizAttemptSummary,
  type QuizDocumentResponse,
  type QuizMode,
  type QuizPatchOperation,
  type ReviewFlashcardResponse,
  type SeedStarterSpaceResponse,
  type SessionResponse,
  type UpdateProfileResponse,
  type UserSettingsPatch,
  type UserSettingsResponse,
  type ViewerMode,
  type ViewerTokenResponse,
  type WorkspaceMembershipSummary,
  type WorkspaceSummary,
  type WorkspaceTagList,
} from "../../../../../packages/contracts/src/index";
import { notifyFirstValueAchieved } from "./first-value";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

let latestD1Bookmark: string | null = null;
let activeWorkspaceId: string | null = null;

export function setActiveWorkspaceId(workspaceId: string | null) {
  activeWorkspaceId = workspaceId;
}

export function getActiveWorkspaceId(): string | null {
  return activeWorkspaceId;
}

export const PREFERRED_AI_PROVIDER_STORAGE_KEY =
  "bonsai:preferred-ai-provider";
export const PREFERRED_AI_PROVIDER_CHANGE_EVENT =
  "bonsai:preferred-ai-provider-change";

export function resetApiClientState() {
  latestD1Bookmark = null;
  activeWorkspaceId = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(PREFERRED_AI_PROVIDER_STORAGE_KEY);
    } catch {
      // Ignore storage errors in private mode
    }
    window.dispatchEvent(new Event(PREFERRED_AI_PROVIDER_CHANGE_EVENT));
  }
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
      error?: {
        code?: string;
        message?: string;
        details?: Record<string, unknown>;
      };
      code?: string;
      message?: string;
    } | null;
    throw new ApiClientError(
      response.status,
      data?.error?.code ?? data?.code ?? "REQUEST_FAILED",
      data?.error?.message ??
        data?.message ??
        `Request failed (${response.status}).`,
      data?.error?.details,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const documentKeys = {
  all: ["documents"] as const,
  session: () => ["session"] as const,
  workspace: () => ["workspace"] as const,
  billing: () => ["billing"] as const,
  apiKeys: () => ["api-keys"] as const,
  oauthTokens: () => ["oauth-tokens"] as const,
  folders: () => ["folders"] as const,
  tags: () => ["tags"] as const,
  tagSearches: () => [...documentKeys.all, "tag-search"] as const,
  tagSearch: (params: {
    tags?: string[];
    search?: string;
    kind?: DocumentKind;
    folderId?: string | null;
  }) =>
    [
      ...documentKeys.tagSearches(),
      params.tags && params.tags.length > 0
        ? [...params.tags].map((t) => t.toLowerCase()).sort().join(",")
        : "all",
      params.search?.trim() ?? "",
      params.kind ?? "all",
      params.folderId ?? "all",
    ] as const,
  exams: (spaceId?: string) =>
    spaceId ? (["exams", spaceId] as const) : (["exams"] as const),
  examDetail: (examId: string) => ["exams", "detail", examId] as const,
  lists: () => [...documentKeys.all, "list"] as const,
  list: (
    search: string,
    folderId?: string | null,
    includeSubfolders = false,
  ) =>
    includeSubfolders
      ? ([...documentKeys.lists(), search, folderId ?? "all", "recursive"] as const)
      : ([...documentKeys.lists(), search, folderId ?? "all"] as const),
  details: () => [...documentKeys.all, "detail"] as const,
  detail: (id: string) => [...documentKeys.details(), id] as const,
  text: (id: string, version?: number) =>
    version !== undefined
      ? ([...documentKeys.detail(id), "text", version] as const)
      : ([...documentKeys.detail(id), "text"] as const),
  blob: (id: string, version?: number) =>
    version !== undefined
      ? ([...documentKeys.detail(id), "blob", version] as const)
      : ([...documentKeys.detail(id), "blob"] as const),
  annotations: (id: string) =>
    [...documentKeys.detail(id), "annotations"] as const,
  quiz: (id: string) => [...documentKeys.detail(id), "quiz"] as const,
  quizAuthor: (id: string) =>
    [...documentKeys.detail(id), "quiz", "author"] as const,
  deck: (id: string) => [...documentKeys.detail(id), "deck"] as const,
  dueDecks: () => ["decks", "due"] as const,
  publicQuiz: (id: string) => ["public-quiz", id] as const,
  publicDocument: (id: string) => ["public-document", id] as const,
  publicExamPack: (id: string) => ["public-exam-pack", id] as const,
  attempts: (documentId?: string) =>
    documentId
      ? (["attempts", "doc", documentId] as const)
      : (["attempts"] as const),
  attemptDetail: (attemptId: string) =>
    ["attempts", "detail", attemptId] as const,
  growth: (days = 30) => ["analytics", "growth", days] as const,
  mistakes: (filters?: {
    topic?: string;
    subject?: string;
    tags?: string[];
    limit?: number;
  }) =>
    filters
      ? ([
          "analytics",
          "mistakes",
          filters.subject ?? "all",
          filters.tags && filters.tags.length > 0
            ? [...filters.tags].sort().join(",")
            : "all",
          filters.topic ?? "all",
        ] as const)
      : (["analytics", "mistakes"] as const),
  viewerToken: (id: string) =>
    [...documentKeys.detail(id), "viewer-token"] as const,
  previewToken: (id: string, version?: number) =>
    version !== undefined
      ? ([...documentKeys.detail(id), "preview-token", version] as const)
      : ([...documentKeys.detail(id), "preview-token"] as const),
  states: (id: string) => [...documentKeys.detail(id), "states"] as const,
  versions: (id: string) => [...documentKeys.detail(id), "versions"] as const,
};

// --- Auth & Session ---

export function getSession(signal?: AbortSignal): Promise<SessionResponse> {
  return apiFetch<SessionResponse>("/v1/session", { signal });
}

export function identifyAuthEmail(
  email: string,
): Promise<AuthIdentifyResponse> {
  return apiFetch<AuthIdentifyResponse>("/v1/auth/identify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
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
}): Promise<{
  user: { id?: string; email?: string; emailVerified?: boolean };
  token?: string | null;
}> {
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

export function verifyEmailOtp(input: {
  email: string;
  otp: string;
}): Promise<{ status: boolean; token: string | null; user: unknown }> {
  return apiFetch("/api/auth/email-otp/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      otp: input.otp,
    }),
  });
}

export function sendEmailVerificationOtp(
  email: string,
): Promise<{ success: boolean }> {
  return apiFetch("/api/auth/email-otp/send-verification-otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      type: "email-verification",
    }),
  });
}

export function requestPasswordResetOtp(
  email: string,
): Promise<{ success: boolean }> {
  return apiFetch("/api/auth/email-otp/request-password-reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

export function checkPasswordResetOtp(input: {
  email: string;
  otp: string;
}): Promise<{ success: boolean }> {
  return apiFetch("/api/auth/email-otp/check-verification-otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      type: "forget-password",
      otp: input.otp,
    }),
  });
}

export function resetPasswordWithOtp(input: {
  email: string;
  otp: string;
  password: string;
}): Promise<{ success: boolean }> {
  return apiFetch("/api/auth/email-otp/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      otp: input.otp,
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

export function getAccountSettings(
  signal?: AbortSignal,
): Promise<UserSettingsResponse> {
  return apiFetch<UserSettingsResponse>("/v1/account/settings", { signal });
}

export function updateAccountSettings(
  patch: UserSettingsPatch,
): Promise<UserSettingsResponse> {
  return apiFetch<UserSettingsResponse>("/v1/account/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export function seedStarterSpace(
  input: {
    spaceId?: string | null;
    spaceName?: string | null;
    spaceIcon?: string | null;
  } = {},
): Promise<SeedStarterSpaceResponse> {
  return apiFetch<SeedStarterSpaceResponse>("/v1/onboarding/seed-starter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function updateAccountProfile(input: {
  name: string;
}): Promise<UpdateProfileResponse> {
  return apiFetch<UpdateProfileResponse>("/v1/account/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function changeAccountPassword(input: {
  currentPassword?: string;
  newPassword: string;
  revokeOtherSessions?: boolean;
}): Promise<ChangePasswordResponse> {
  return apiFetch<ChangePasswordResponse>("/v1/account/password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function deleteAccount(input: {
  confirmation: string;
  password?: string;
}): Promise<DeleteAccountResponse> {
  const result = await apiFetch<DeleteAccountResponse>("/v1/account/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  resetApiClientState();
  return result;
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

export function createFolder(input: {
  name: string;
  parentId?: string | null;
  icon?: string | null;
}): Promise<FolderRecord> {
  return apiFetch<FolderRecord>("/v1/folders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function updateFolder(input: {
  id: string;
  name?: string;
  parentId?: string | null;
  icon?: string | null;
}): Promise<FolderRecord> {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name;
  if ("parentId" in input) payload.parentId = input.parentId;
  if ("icon" in input) payload.icon = input.icon;
  return apiFetch<FolderRecord>(`/v1/folders/${input.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteFolder(
  id: string,
  mode?: "unlink" | "reparent",
): Promise<void> {
  const qs = mode ? `?mode=${encodeURIComponent(mode)}` : "";
  return apiFetch<void>(`/v1/folders/${id}${qs}`, {
    method: "DELETE",
  });
}

export function listDocumentVersions(
  id: string,
  signal?: AbortSignal,
): Promise<DocumentVersionList> {
  return apiFetch<DocumentVersionList>(`/v1/documents/${id}/versions`, {
    signal,
  });
}

export function restoreDocumentVersion(input: {
  id: string;
  targetVersion: number;
  expectedVersion: number;
  changeSummary?: string;
}): Promise<DocumentMetadata> {
  return apiFetch<DocumentMetadata>(
    `/v1/documents/${input.id}/versions/${input.targetVersion}/restore`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "If-Match": `"${input.expectedVersion}"`,
      },
      body: JSON.stringify(
        input.changeSummary ? { changeSummary: input.changeSummary } : {},
      ),
    },
  );
}

export function listDocuments(
  search: string,
  cursor?: string | null,
  signal?: AbortSignal,
  folderId?: string | null,
  options?: {
    includeSubfolders?: boolean;
    kind?: DocumentKind;
    limit?: number;
    tags?: string[];
  },
): Promise<DocumentList> {
  const params = new URLSearchParams({
    limit: String(options?.limit ?? 25),
    search,
  });
  if (cursor) params.set("cursor", cursor);
  if (folderId) params.set("folderId", folderId);
  if (options?.includeSubfolders) params.set("includeSubfolders", "true");
  if (options?.kind) params.set("kind", options.kind);
  if (options?.tags && options.tags.length > 0) {
    params.set("tag", options.tags.join(","));
  }
  return apiFetch<DocumentList>(`/v1/documents?${params}`, { signal });
}

export function listWorkspaceTags(
  signal?: AbortSignal,
): Promise<WorkspaceTagList> {
  return apiFetch<WorkspaceTagList>("/v1/tags", { signal });
}

export function uploadFile(input: {
  file: File;
  title?: string;
  folderId?: string | null;
  subject?: string;
  tags?: string[];
  description?: string;
  visibility?: DocumentVisibility;
}): Promise<DocumentMetadata> {
  const form = new FormData();
  form.append("file", input.file, input.file.name);
  if (input.title) form.append("title", input.title);
  if (input.folderId) form.append("folderId", input.folderId);
  if (input.subject) form.append("subject", input.subject);
  if (input.tags && input.tags.length > 0) {
    form.append("tags", JSON.stringify(input.tags));
  }
  if (input.description) form.append("description", input.description);
  if (input.visibility) form.append("visibility", input.visibility);
  return apiFetch<DocumentMetadata>("/v1/files", {
    method: "POST",
    body: form,
  });
}

export function replaceFileContent(input: {
  id: string;
  version: number;
  file: File;
  changeSummary?: string;
}): Promise<DocumentMetadata> {
  const form = new FormData();
  form.append("file", input.file, input.file.name);
  if (input.changeSummary) form.append("changeSummary", input.changeSummary);
  return apiFetch<DocumentMetadata>(`/v1/documents/${input.id}/content`, {
    method: "PUT",
    headers: {
      "If-Match": `"${input.version}"`,
    },
    body: form,
  });
}

export function getDocumentText(
  id: string,
  options?: { maxChars?: number; offset?: number },
  signal?: AbortSignal,
): Promise<DocumentTextResponse> {
  const params = new URLSearchParams();
  if (options?.maxChars) params.set("maxChars", String(options.maxChars));
  if (options?.offset) params.set("offset", String(options.offset));
  const qs = params.toString();
  return apiFetch<DocumentTextResponse>(
    `/v1/documents/${id}/text${qs ? `?${qs}` : ""}`,
    { signal },
  );
}

export function reextractDocumentText(
  id: string,
): Promise<DocumentTextResponse> {
  return apiFetch<DocumentTextResponse>(`/v1/documents/${id}/reextract`, {
    method: "POST",
  });
}

export async function fetchDocumentBlob(
  id: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const headers = new Headers();
  if (latestD1Bookmark) {
    headers.set(D1_BOOKMARK_HEADER, latestD1Bookmark);
  }
  if (activeWorkspaceId) {
    headers.set(WORKSPACE_ID_HEADER, activeWorkspaceId);
  }
  const response = await fetch(`/v1/documents/${id}/content?inline=1`, {
    credentials: "same-origin",
    headers,
    signal,
  });
  const nextBookmark = response.headers.get(D1_BOOKMARK_HEADER);
  if (nextBookmark) {
    latestD1Bookmark = nextBookmark;
  }
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      "REQUEST_FAILED",
      `Failed to load file content (${response.status}).`,
    );
  }
  return response.blob();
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

export function createDocument(input: {
  title: string;
  filename: string;
  html: string;
  visibility?: DocumentVisibility;
  folderId?: string | null;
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
  description?: string | null;
  subject?: string | null;
  tags?: string[];
  visibility?: DocumentVisibility;
  passcode?: string | null;
  expiresAt?: string | null;
  folderId?: string | null;
}): Promise<DocumentMetadata> {
  const payload: Record<string, unknown> = {};
  if (input.title !== undefined) payload.title = input.title;
  if (input.filename !== undefined) payload.filename = input.filename;
  if ("description" in input) payload.description = input.description;
  if ("subject" in input) payload.subject = input.subject;
  if ("tags" in input) payload.tags = input.tags;
  if (input.visibility !== undefined) payload.visibility = input.visibility;
  if ("passcode" in input) payload.passcode = input.passcode;
  if ("expiresAt" in input) payload.expiresAt = input.expiresAt;
  if ("folderId" in input) payload.folderId = input.folderId;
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

export function consumeDocumentPdfExport(
  documentId: string,
): Promise<PdfExportAllowanceResponse> {
  return apiFetch<PdfExportAllowanceResponse>(
    `/v1/documents/${documentId}/export-pdf`,
    {
      method: "POST",
    },
  );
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

// --- Stage 3: Quizzes, Attempts, Analytics & OAuth ---

export function createQuiz(input: {
  quiz: unknown;
  title?: string;
  filename?: string;
  folderId?: string | null;
}): Promise<QuizDocumentResponse> {
  return apiFetch<QuizDocumentResponse>("/v1/quizzes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function getQuizDocument(
  id: string,
  options?:
    | QuizMode
    | "author"
    | { mode?: QuizMode | "author"; includeAttempts?: boolean },
  signal?: AbortSignal,
): Promise<QuizDocumentResponse> {
  const mode = typeof options === "string" ? options : options?.mode;
  const includeAttempts =
    typeof options === "object" && Boolean(options?.includeAttempts);
  const params = new URLSearchParams();
  if (mode) params.set("mode", mode);
  if (includeAttempts) params.set("includeAttempts", "1");
  const qs = params.toString();
  return apiFetch<QuizDocumentResponse>(
    `/v1/quizzes/${id}${qs ? `?${qs}` : ""}`,
    {
      signal,
    },
  );
}

export function replaceQuiz(input: {
  id: string;
  version: number;
  quiz: unknown;
  changeSummary?: string;
}): Promise<QuizDocumentResponse> {
  return apiFetch<QuizDocumentResponse>(`/v1/quizzes/${input.id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${input.version}"`,
    },
    body: JSON.stringify({
      quiz: input.quiz,
      ...(input.changeSummary ? { changeSummary: input.changeSummary } : {}),
    }),
  });
}

export function patchQuiz(
  documentId: string,
  version: number,
  operations: QuizPatchOperation[],
  changeSummary?: string,
): Promise<QuizDocumentResponse> {
  return apiFetch<QuizDocumentResponse>(`/v1/quizzes/${documentId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${version}"`,
    },
    body: JSON.stringify({
      operations,
      ...(changeSummary ? { changeSummary } : {}),
    }),
  });
}

export function getPublicQuizDocument(
  id: string,
  signal?: AbortSignal,
  passcode?: string,
): Promise<QuizDocumentResponse> {
  return apiFetch<QuizDocumentResponse>(`/v1/public/quizzes/${id}`, {
    signal,
    ...(passcode ? { headers: { [PASSCODE_HEADER]: passcode } } : {}),
  });
}

export function getPublicSharedDocument(
  id: string,
  signal?: AbortSignal,
  passcode?: string,
): Promise<PublicSharedDocumentResponse> {
  return apiFetch<PublicSharedDocumentResponse>(`/v1/public/documents/${id}`, {
    signal,
    ...(passcode ? { headers: { [PASSCODE_HEADER]: passcode } } : {}),
  });
}

export function cloneSharedDocument(input: {
  sourceDocumentId: string;
  folderId?: string | null;
  title?: string;
  passcode?: string;
}): Promise<CloneDocumentResponse> {
  const payload: Record<string, unknown> = {};
  if (input.folderId !== undefined) payload.folderId = input.folderId;
  if (input.title !== undefined && input.title.trim().length > 0) {
    payload.title = input.title.trim();
  }
  return apiFetch<CloneDocumentResponse>(
    `/v1/documents/${encodeURIComponent(input.sourceDocumentId)}/clone`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(input.passcode ? { [PASSCODE_HEADER]: input.passcode } : {}),
      },
      body: JSON.stringify(payload),
    },
  );
}

export function gradePublicQuiz(input: {
  documentId: string;
  answers: Record<string, unknown>;
  mode: QuizMode;
  durationSec?: number;
  passcode?: string;
}): Promise<QuizAttemptDetail> {
  return apiFetch<QuizAttemptDetail>(
    `/v1/public/quizzes/${input.documentId}/grade`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(input.passcode ? { [PASSCODE_HEADER]: input.passcode } : {}),
      },
      body: JSON.stringify({
        answers: input.answers,
        mode: input.mode,
        ...(input.durationSec !== undefined
          ? { durationSec: input.durationSec }
          : {}),
      }),
    },
  );
}

export function startQuizAttempt(input: {
  documentId: string;
  mode: QuizMode;
}): Promise<QuizAttemptDetail> {
  return apiFetch<QuizAttemptDetail>(
    `/v1/quizzes/${input.documentId}/attempts`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: input.mode }),
    },
  );
}

export function listAttempts(
  documentId?: string,
  signal?: AbortSignal,
): Promise<QuizAttemptList> {
  const params = new URLSearchParams({ limit: "30" });
  if (documentId) params.set("documentId", documentId);
  return apiFetch<QuizAttemptList>(`/v1/attempts?${params}`, { signal });
}

export function getAttemptDetail(
  attemptId: string,
  signal?: AbortSignal,
): Promise<QuizAttemptDetail> {
  return apiFetch<QuizAttemptDetail>(`/v1/attempts/${attemptId}`, { signal });
}

export function saveAttemptProgress(input: {
  attemptId: string;
  version: number;
  answers: Record<string, unknown>;
  confidence?: Record<string, QuestionConfidence>;
  durationSec?: number;
  keepalive?: boolean;
}): Promise<QuizAttemptSummary> {
  return apiFetch<QuizAttemptSummary>(`/v1/attempts/${input.attemptId}`, {
    method: "PATCH",
    keepalive: input.keepalive,
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${input.version}"`,
    },
    body: JSON.stringify({
      answers: input.answers,
      ...(input.confidence !== undefined
        ? { confidence: input.confidence }
        : {}),
      ...(input.durationSec !== undefined
        ? { durationSec: input.durationSec }
        : {}),
    }),
  });
}

export async function submitQuizAttempt(input: {
  attemptId: string;
  version: number;
  answers: Record<string, unknown>;
  confidence?: Record<string, QuestionConfidence>;
  durationSec?: number;
}): Promise<QuizAttemptDetail> {
  const result = await apiFetch<QuizAttemptDetail>(
    `/v1/attempts/${input.attemptId}/submit`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "If-Match": `"${input.version}"`,
      },
      body: JSON.stringify({
        answers: input.answers,
        ...(input.confidence !== undefined
          ? { confidence: input.confidence }
          : {}),
        ...(input.durationSec !== undefined
          ? { durationSec: input.durationSec }
          : {}),
      }),
    },
  );
  notifyFirstValueAchieved("quiz_attempt");
  return result;
}

export function uploadAttemptWorkAttachment(input: {
  attemptId: string;
  questionId: string;
  file: File;
}): Promise<{
  attachment: AttemptWorkAttachment;
  attachments: Record<string, AttemptWorkAttachment[]>;
}> {
  const form = new FormData();
  form.set("questionId", input.questionId);
  form.set("file", input.file, input.file.name || "handwritten-work.png");
  return apiFetch<{
    attachment: AttemptWorkAttachment;
    attachments: Record<string, AttemptWorkAttachment[]>;
  }>(`/v1/attempts/${input.attemptId}/attachments`, {
    method: "POST",
    body: form,
  });
}

export function deleteAttemptWorkAttachment(input: {
  attemptId: string;
  attachmentId: string;
}): Promise<{
  attachments: Record<string, AttemptWorkAttachment[]>;
}> {
  return apiFetch<{
    attachments: Record<string, AttemptWorkAttachment[]>;
  }>(`/v1/attempts/${input.attemptId}/attachments/${input.attachmentId}`, {
    method: "DELETE",
  });
}

export function selfGradeAttemptItem(input: {
  attemptId: string;
  version: number;
  questionId: string;
  pointsAwarded: number;
  feedback?: string;
}): Promise<QuizAttemptDetail> {
  return apiFetch<QuizAttemptDetail>(
    `/v1/attempts/${input.attemptId}/self-grade`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "If-Match": `"${input.version}"`,
      },
      body: JSON.stringify({
        questionId: input.questionId,
        pointsAwarded: input.pointsAwarded,
        ...(input.feedback !== undefined ? { feedback: input.feedback } : {}),
      }),
    },
  );
}

export function getGrowthSummary(
  days = 30,
  signal?: AbortSignal,
): Promise<GrowthSummaryResponse> {
  return apiFetch<GrowthSummaryResponse>(`/v1/analytics/growth?days=${days}`, {
    signal,
  });
}

export function getMistakeBank(
  filters?: { topic?: string; subject?: string; tags?: string[]; limit?: number },
  signal?: AbortSignal,
): Promise<MistakeBankResponse> {
  const params = new URLSearchParams({ limit: String(filters?.limit ?? 60) });
  if (filters?.topic) params.set("topic", filters.topic);
  if (filters?.subject) params.set("subject", filters.subject);
  if (filters?.tags && filters.tags.length > 0) {
    params.set("tag", filters.tags.join(","));
  }
  return apiFetch<MistakeBankResponse>(`/v1/analytics/mistakes?${params}`, {
    signal,
  });
}

export function createRetryMissedQuiz(input: {
  topic?: string;
  subject?: string;
  tags?: string[];
  limit?: number;
}): Promise<QuizDocumentResponse> {
  return apiFetch<QuizDocumentResponse>("/v1/analytics/mistakes/retry-quiz", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function getOAuthAuthorizeInfo(
  search: string,
  signal?: AbortSignal,
): Promise<OAuthAuthorizeInfoResponse> {
  return apiFetch<OAuthAuthorizeInfoResponse>(
    `/v1/oauth/authorize/info${search}`,
    { signal },
  );
}

export function submitOAuthAuthorizeDecision(input: {
  decision: "approve" | "deny";
  workspaceId?: string;
  response_type: string | null;
  client_id: string | null;
  redirect_uri: string | null;
  scope: string | null;
  state: string | null;
  code_challenge: string | null;
  code_challenge_method: string | null;
  resource: string | null;
}): Promise<{ redirectTo: string }> {
  return apiFetch<{ redirectTo: string }>("/v1/oauth/authorize/decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function listConnectedOAuthTokens(
  signal?: AbortSignal,
): Promise<OAuthConnectedTokenList> {
  return apiFetch<OAuthConnectedTokenList>("/v1/oauth/tokens", { signal });
}

export function revokeConnectedOAuthToken(tokenId: string): Promise<void> {
  return apiFetch<void>(`/v1/oauth/tokens/${tokenId}`, {
    method: "DELETE",
  });
}

// --- Stage 4: Billing & Subscriptions ---

export function getBillingStatus(
  signal?: AbortSignal,
): Promise<BillingStatusResponse> {
  return apiFetch<BillingStatusResponse>("/v1/billing", { signal });
}

export function createBillingCheckout(input: {
  planId: CheckoutPlanId;
  seats?: number;
  successPath?: string;
  cancelPath?: string;
}): Promise<CheckoutSessionResponse> {
  return apiFetch<CheckoutSessionResponse>("/v1/billing/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function confirmBillingCheckout(input: {
  sessionId: string;
}): Promise<ConfirmCheckoutResponse> {
  return apiFetch<ConfirmCheckoutResponse>("/v1/billing/checkout/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function createBillingPortal(
  input: {
    returnPath?: string;
  } = {},
): Promise<PortalSessionResponse> {
  return apiFetch<PortalSessionResponse>("/v1/billing/portal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

// --- Native Flashcard Decks ---

export function createDeck(input: {
  deck: unknown;
  title?: string;
  filename?: string;
  folderId?: string;
  subject?: string;
  tags?: string[];
  visibility?: DocumentVisibility;
  changeSummary?: string;
}): Promise<DeckDocumentResponse> {
  return apiFetch<DeckDocumentResponse>("/v1/decks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function getDeck(
  documentId: string,
  signal?: AbortSignal,
): Promise<DeckDocumentResponse> {
  return apiFetch<DeckDocumentResponse>(`/v1/decks/${documentId}`, { signal });
}

export function getStagedDeckImport(
  token: string,
  signal?: AbortSignal,
): Promise<StagedDeckImportRecord> {
  return apiFetch<StagedDeckImportRecord>(
    `/v1/public/deck-imports/${encodeURIComponent(token)}`,
    { signal },
  );
}

export function patchDeck(
  documentId: string,
  version: number,
  operations: DeckPatchOperation[],
  changeSummary?: string,
): Promise<DeckDocumentResponse> {
  return apiFetch<DeckDocumentResponse>(`/v1/decks/${documentId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${version}"`,
    },
    body: JSON.stringify({
      operations,
      ...(changeSummary ? { changeSummary } : {}),
    }),
  });
}

export async function reviewFlashcard(
  documentId: string,
  input: {
    cardId: string;
    rating: FlashcardRating;
    missReason?: FlashcardMissReason | null;
    missReasons?: FlashcardMissReason[];
    userNote?: string | null;
  },
): Promise<ReviewFlashcardResponse> {
  const result = await apiFetch<ReviewFlashcardResponse>(
    `/v1/decks/${documentId}/review`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  notifyFirstValueAchieved("flashcard_review");
  return result;
}

export function resetDeckProgress(
  documentId: string,
): Promise<DeckDocumentResponse> {
  return apiFetch<DeckDocumentResponse>(`/v1/decks/${documentId}/reset`, {
    method: "POST",
  });
}

export function getDueFlashcards(
  filters?: {
    documentId?: string;
    subject?: string;
    topic?: string;
    folderId?: string;
    includeNew?: boolean;
    limit?: number;
    summaryOnly?: boolean;
    cram?: boolean;
  },
  signal?: AbortSignal,
): Promise<DueFlashcardsResponse> {
  const params = new URLSearchParams();
  if (filters?.documentId) params.set("documentId", filters.documentId);
  if (filters?.subject) params.set("subject", filters.subject);
  if (filters?.topic) params.set("topic", filters.topic);
  if (filters?.folderId) params.set("folderId", filters.folderId);
  if (filters?.includeNew === false) params.set("includeNew", "false");
  if (filters?.limit) params.set("limit", String(filters.limit));
  if (filters?.summaryOnly) params.set("summaryOnly", "1");
  if (filters?.cram) params.set("cram", "1");
  const qs = params.toString();
  return apiFetch<DueFlashcardsResponse>(`/v1/decks/due${qs ? `?${qs}` : ""}`, {
    signal,
  });
}

// --- Space Exams, Rubrics & Syllabus Checklists ---

export function listExams(
  filters?: { spaceId?: string; status?: ExamStatus },
  signal?: AbortSignal,
): Promise<ExamListResponse> {
  const params = new URLSearchParams();
  if (filters?.spaceId) params.set("spaceId", filters.spaceId);
  if (filters?.status) params.set("status", filters.status);
  const qs = params.toString();
  return apiFetch<ExamListResponse>(`/v1/exams${qs ? `?${qs}` : ""}`, {
    signal,
  });
}

export function getExam(
  examId: string,
  signal?: AbortSignal,
): Promise<ExamDetail> {
  return apiFetch<ExamDetail>(`/v1/exams/${examId}`, { signal });
}

export function createExam(input: {
  spaceId: string;
  title: string;
  examDate?: string | null;
  totalMarks?: number | null;
  weightPercent?: number | null;
  rubricNotes?: string | null;
  rubricDocumentId?: string | null;
  status?: ExamStatus;
  topics?: Array<{
    title: string;
    description?: string | null;
    marksWeight?: number | null;
    isCovered?: boolean;
  }>;
}): Promise<ExamDetail> {
  return apiFetch<ExamDetail>("/v1/exams", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function updateExam(
  examId: string,
  input: {
    title?: string;
    examDate?: string | null;
    totalMarks?: number | null;
    weightPercent?: number | null;
    rubricNotes?: string | null;
    rubricDocumentId?: string | null;
    visibility?: DocumentVisibility;
    sharedDocumentIds?: string[];
    status?: ExamStatus;
    addTopics?: Array<{
      title: string;
      description?: string | null;
      marksWeight?: number | null;
      isCovered?: boolean;
    }>;
    updateTopics?: Array<{
      id: string;
      title?: string;
      description?: string | null;
      marksWeight?: number | null;
      isCovered?: boolean;
      sortOrder?: number;
    }>;
    removeTopicIds?: string[];
  },
): Promise<ExamDetail> {
  return apiFetch<ExamDetail>(`/v1/exams/${examId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function deleteExam(examId: string): Promise<void> {
  return apiFetch<void>(`/v1/exams/${examId}`, {
    method: "DELETE",
  });
}

export function getPublicSharedExamPack(
  examId: string,
  signal?: AbortSignal,
): Promise<PublicSharedExamPackResponse> {
  return apiFetch<PublicSharedExamPackResponse>(
    `/v1/public/exams/${encodeURIComponent(examId)}`,
    { signal },
  );
}

export function getPublicExamPackDocument(
  examId: string,
  documentId: string,
  signal?: AbortSignal,
): Promise<
  | ({ kind: "quiz" } & QuizDocumentResponse)
  | ({ kind: "deck" | "file" | "html" } & PublicSharedDocumentResponse)
> {
  return apiFetch(
    `/v1/public/exams/${encodeURIComponent(examId)}/documents/${encodeURIComponent(documentId)}`,
    { signal },
  );
}

export function gradePublicExamPackQuiz(input: {
  examId: string;
  documentId: string;
  answers: Record<string, unknown>;
  mode: QuizMode;
  durationSec?: number;
}): Promise<QuizAttemptDetail> {
  return apiFetch<QuizAttemptDetail>(
    `/v1/public/exams/${encodeURIComponent(input.examId)}/quizzes/${encodeURIComponent(input.documentId)}/grade`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        answers: input.answers,
        mode: input.mode,
        ...(input.durationSec !== undefined
          ? { durationSec: input.durationSec }
          : {}),
      }),
    },
  );
}

export function cloneSharedExamPack(input: {
  sourceExamId: string;
  targetSpaceId?: string | null;
  newSpaceName?: string;
}): Promise<CloneExamPackResponse> {
  const payload: Record<string, unknown> = {};
  if (input.targetSpaceId) payload.targetSpaceId = input.targetSpaceId;
  if (input.newSpaceName?.trim()) {
    payload.newSpaceName = input.newSpaceName.trim();
  }
  return apiFetch<CloneExamPackResponse>(
    `/v1/exams/${encodeURIComponent(input.sourceExamId)}/clone`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

export function addExamTopic(
  examId: string,
  input: {
    title: string;
    description?: string | null;
    marksWeight?: number | null;
    isCovered?: boolean;
  },
): Promise<ExamDetail> {
  return apiFetch<ExamDetail>(`/v1/exams/${examId}/topics`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function updateExamTopic(
  examId: string,
  topicId: string,
  input: {
    title?: string;
    description?: string | null;
    marksWeight?: number | null;
    isCovered?: boolean;
    sortOrder?: number;
  },
): Promise<ExamDetail> {
  return apiFetch<ExamDetail>(`/v1/exams/${examId}/topics/${topicId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function deleteExamTopic(
  examId: string,
  topicId: string,
): Promise<ExamDetail> {
  return apiFetch<ExamDetail>(`/v1/exams/${examId}/topics/${topicId}`, {
    method: "DELETE",
  });
}

export interface CreateFileAnnotationInput {
  kind: FileAnnotationKind;
  pageNumber?: number | null;
  label?: string | null;
  quote?: string | null;
  note?: string | null;
  color?: FileAnnotationColor;
  charStart?: number | null;
  charEnd?: number | null;
  rects?: NormalizedAnnotationRect[];
  tags?: string[];
}

export interface UpdateFileAnnotationInput {
  kind?: FileAnnotationKind;
  pageNumber?: number | null;
  label?: string | null;
  quote?: string | null;
  note?: string | null;
  color?: FileAnnotationColor;
  tags?: string[];
}

export function listFileAnnotations(
  documentId: string,
  signal?: AbortSignal,
): Promise<FileAnnotationListResponse> {
  return apiFetch<FileAnnotationListResponse>(
    `/v1/documents/${documentId}/annotations`,
    { signal },
  );
}

export function createFileAnnotation(
  documentId: string,
  input: CreateFileAnnotationInput,
): Promise<FileAnnotationRecord> {
  return apiFetch<FileAnnotationRecord>(
    `/v1/documents/${documentId}/annotations`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function updateFileAnnotation(
  documentId: string,
  annotationId: string,
  input: UpdateFileAnnotationInput,
): Promise<FileAnnotationRecord> {
  return apiFetch<FileAnnotationRecord>(
    `/v1/documents/${documentId}/annotations/${annotationId}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function deleteFileAnnotation(
  documentId: string,
  annotationId: string,
): Promise<void> {
  return apiFetch<void>(
    `/v1/documents/${documentId}/annotations/${annotationId}`,
    {
      method: "DELETE",
    },
  );
}
