export const MAX_HTML_BYTES = 1024 * 1024;
export const MAX_STATE_BYTES = 512 * 1024;
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const STATE_TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
export const STATE_TOKEN_HEADER = "X-State-Token";
export const STATE_ID_HEADER = "X-State-Id";
export type StateMode = "link" | "account";
export interface DocumentMetadata {
  id: string;
  title: string;
  filename: string;
  sizeBytes: number;
  contentSha256: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  viewUrl: string;
  downloadUrl: string;
}
export interface DocumentList {
  documents: DocumentMetadata[];
  nextCursor: string | null;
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
  ) {
    super(message);
  }
}
export function viewUrl(template: string, id: string): string {
  return template.replace("{id}", id);
}
export function contentOriginFor(template: string, id: string): string {
  return new URL(viewUrl(template, id)).origin;
}
