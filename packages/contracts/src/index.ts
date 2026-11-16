export const MAX_HTML_BYTES = 1024 * 1024;
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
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
