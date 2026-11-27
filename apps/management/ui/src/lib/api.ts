import type {
  DocumentList,
  DocumentMetadata,
  DocumentStateList,
} from "../../../../../packages/contracts/src/index";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(
      data?.error?.message ?? `Request failed (${response.status}).`,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const documentKeys = {
  all: ["documents"] as const,
  lists: () => [...documentKeys.all, "list"] as const,
  list: (search: string) => [...documentKeys.lists(), search] as const,
  details: () => [...documentKeys.all, "detail"] as const,
  detail: (id: string) => [...documentKeys.details(), id] as const,
  states: (id: string) => [...documentKeys.detail(id), "states"] as const,
};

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
  title: string;
  filename: string;
}): Promise<DocumentMetadata> {
  return apiFetch<DocumentMetadata>(`/v1/documents/${input.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${input.version}"`,
    },
    body: JSON.stringify({
      title: input.title,
      filename: input.filename,
    }),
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
