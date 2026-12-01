export const DEFAULT_WORKSPACE_ID = "ws_default";
export const DEFAULT_WORKSPACE_SLUG = "default";

export const MAX_HTML_BYTES = 1024 * 1024;
export const MAX_DEMON_HTML_BYTES = 10 * 1024 * 1024;
export const MAX_STATE_BYTES = 512 * 1024;
export const MAX_DEMON_STATE_BYTES = 1024 * 1024;
export const MAX_TAGS_PER_DOCUMENT = 20;
export const MAX_TAG_LENGTH = 40;
export const MAX_SUBJECT_LENGTH = 80;
export const MAX_FOLDER_NAME_LENGTH = 100;
export const MAX_CHANGE_SUMMARY_LENGTH = 200;

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const STATE_TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
export const STATE_TOKEN_HEADER = "X-State-Token";
export const STATE_ID_HEADER = "X-State-Id";
export const D1_BOOKMARK_HEADER = "X-D1-Bookmark";
export const WORKSPACE_ID_HEADER = "X-Workspace-Id";
export const VIEWER_TOKEN_PARAM = "vt";
export const API_KEY_PREFIX = "hd_live_";
export const MAX_API_KEY_NAME_LENGTH = 80;
export const VIEWER_JWT_TTL_SECONDS = 30 * 60; // 30 minutes (15-60 min guardrail)

export type StateMode = "link" | "account";
export type WorkspaceType = "personal" | "organization";
export type PlanTier = "free" | "demon" | "centre";
export type WorkspaceRole = "owner" | "admin" | "teacher" | "student";
export type DocumentKind = "html" | "quiz";
export type DocumentVisibility =
  "private" | "unlisted" | "workspace" | "assigned";
export type ViewerMode = "view" | "preview" | "exam";

export const ALL_SCOPES = [
  "workspace:read",
  "workspace:manage",
  "documents:read",
  "documents:write",
  "documents:delete",
  "folders:write",
  "states:read",
  "states:write",
  "states:delete",
  "attempts:read",
  "attempts:write",
  "grades:write",
  "classes:manage",
] as const;

export type Scope = (typeof ALL_SCOPES)[number];

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
}

export interface WorkspaceMembershipSummary extends WorkspaceSummary {
  role: WorkspaceRole;
}

export interface AuthProvidersInfo {
  emailPassword: boolean;
  google: boolean;
}

export interface SessionResponse {
  authenticated: boolean;
  user: UserProfile | null;
  activeWorkspace: WorkspaceMembershipSummary | null;
  workspaces: WorkspaceMembershipSummary[];
  providers: AuthProvidersInfo;
}

export interface ViewerTokenClaims {
  iss: "html-daemon-management";
  aud: "html-daemon-content";
  sub: string;
  workspaceId: string;
  docId: string;
  version: number;
  mode: ViewerMode;
  canWriteState: boolean;
  iat: number;
  exp: number;
  jti: string;
}

export interface ViewerTokenResponse {
  token: string;
  expiresAt: string;
  viewerUrl: string;
}

export interface ApiKeySummary {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedApiKey extends ApiKeySummary {
  key: string;
}

export interface ApiKeyList {
  apiKeys: ApiKeySummary[];
}

export interface ClaimStateResponse {
  claimed: boolean;
  state: DocumentStateRecord;
}

export interface EdgeInitialStatePayload {
  mode: "account";
  documentId: string;
  canWriteState: boolean;
  state: DocumentStateRecord | null;
}

export interface WorkspaceSummary {
  id: string;
  type: WorkspaceType;
  name: string;
  slug: string | null;
  planTier: PlanTier;
  storageUsedBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface FolderRecord {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface FolderList {
  folders: FolderRecord[];
}

export interface DocumentMetadata {
  id: string;
  workspaceId: string;
  ownerId: string | null;
  kind: DocumentKind;
  schemaVersion: number | null;
  title: string;
  filename: string;
  sizeBytes: number;
  contentSha256: string;
  version: number;
  visibility: DocumentVisibility;
  folderId: string | null;
  subject: string | null;
  tags: string[];
  questionCount: number | null;
  expiresAt: string | null;
  hasPasscode: boolean;
  createdAt: string;
  updatedAt: string;
  viewUrl: string;
  downloadUrl: string;
}

export interface DocumentList {
  documents: DocumentMetadata[];
  nextCursor: string | null;
}

export interface DocumentVersionSummary {
  id: string;
  documentId: string;
  version: number;
  kind: DocumentKind;
  sizeBytes: number;
  contentSha256: string;
  createdBy: string | null;
  changeSummary: string | null;
  createdAt: string;
}

export interface DocumentVersionList {
  versions: DocumentVersionSummary[];
}

export interface DocumentStateRecord {
  id: string;
  documentId: string;
  mode: StateMode;
  data: unknown;
  sizeBytes: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatedDocumentStateRecord extends DocumentStateRecord {
  token: string;
}

export interface DocumentStateSummary {
  id: string;
  documentId: string;
  mode: StateMode;
  sizeBytes: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  viewUrl: string;
}

export interface DocumentStateList {
  states: DocumentStateSummary[];
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function viewUrl(template: string, id: string): string {
  return template.replace("{id}", id);
}

export function contentOriginFor(template: string, id: string): string {
  return new URL(viewUrl(template, id)).origin;
}

export function htmlObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.html`;
}

export function quizObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.quiz.json`;
}

export function quizPublicObjectKey(
  workspaceId: string,
  documentId: string,
  version: number,
): string {
  return `w/${workspaceId}/d/${documentId}/v${version}.quiz.public.json`;
}

export function attemptAttachmentKey(
  workspaceId: string,
  attemptId: string,
  itemId: string,
): string {
  return `w/${workspaceId}/a/${attemptId}/${itemId}`;
}
