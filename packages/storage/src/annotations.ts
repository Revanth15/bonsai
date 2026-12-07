import type {
  FileAnnotationColor,
  FileAnnotationKind,
} from "../../contracts/src/index";
import type { D1Queryable } from "./session";

export interface FileAnnotationRow {
  id: string;
  workspace_id: string;
  document_id: string;
  user_id: string;
  kind: FileAnnotationKind;
  page_number: number | null;
  label: string | null;
  quote: string | null;
  note: string | null;
  color: FileAnnotationColor;
  char_start: number | null;
  char_end: number | null;
  rects_json: string | null;
  tags_json: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceAnnotationRow extends FileAnnotationRow {
  document_title: string;
  filename: string;
  folder_id: string | null;
  subject: string | null;
}

const annotationColumns =
  "id,workspace_id,document_id,user_id,kind,page_number,label,quote,note,color,char_start,char_end,rects_json,tags_json,created_at,updated_at";

export async function insertFileAnnotation(
  db: D1Queryable,
  row: FileAnnotationRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO file_annotations (${annotationColumns})
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.workspace_id,
      row.document_id,
      row.user_id,
      row.kind,
      row.page_number,
      row.label,
      row.quote,
      row.note,
      row.color,
      row.char_start,
      row.char_end,
      row.rects_json,
      row.tags_json,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export function getFileAnnotation(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  annotationId: string,
  userId: string,
): Promise<FileAnnotationRow | null> {
  return db
    .prepare(
      `SELECT ${annotationColumns}
       FROM file_annotations
       WHERE id = ? AND workspace_id = ? AND document_id = ? AND user_id = ?`,
    )
    .bind(annotationId, workspaceId, documentId, userId)
    .first<FileAnnotationRow>();
}

export function findPageBookmark(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  userId: string,
  pageNumber: number,
): Promise<FileAnnotationRow | null> {
  return db
    .prepare(
      `SELECT ${annotationColumns}
       FROM file_annotations
       WHERE workspace_id = ?
         AND document_id = ?
         AND user_id = ?
         AND kind = 'bookmark'
         AND page_number = ?
       ORDER BY created_at ASC
       LIMIT 1`,
    )
    .bind(workspaceId, documentId, userId, pageNumber)
    .first<FileAnnotationRow>();
}

export async function countDocumentAnnotations(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  userId: string,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM file_annotations
       WHERE workspace_id = ? AND document_id = ? AND user_id = ?`,
    )
    .bind(workspaceId, documentId, userId)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

export async function countAnnotationsByDocuments(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
  documentIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (documentIds.length === 0) return map;

  // Chunk IN clauses to stay well within SQLite's bind parameter limit.
  const chunkSize = 80;
  for (let i = 0; i < documentIds.length; i += chunkSize) {
    const chunk = documentIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => "?").join(",");
    const rows = (
      await db
        .prepare(
          `SELECT document_id, COUNT(*) AS cnt
           FROM file_annotations
           WHERE workspace_id = ? AND user_id = ? AND document_id IN (${placeholders})
           GROUP BY document_id`,
        )
        .bind(workspaceId, userId, ...chunk)
        .all<{ document_id: string; cnt: number }>()
    ).results;
    for (const r of rows) {
      map.set(r.document_id, Number(r.cnt ?? 0));
    }
  }
  return map;
}

export async function listDocumentAnnotations(
  db: D1Queryable,
  params: {
    workspaceId: string;
    documentId: string;
    userId: string;
    kind?: FileAnnotationKind;
    pageNumber?: number;
    limit?: number;
  },
): Promise<FileAnnotationRow[]> {
  const conditions = [
    "workspace_id = ?",
    "document_id = ?",
    "user_id = ?",
  ];
  const bindings: (string | number)[] = [
    params.workspaceId,
    params.documentId,
    params.userId,
  ];
  if (params.kind) {
    conditions.push("kind = ?");
    bindings.push(params.kind);
  }
  if (params.pageNumber !== undefined) {
    conditions.push("page_number = ?");
    bindings.push(params.pageNumber);
  }
  const limit = Math.min(Math.max(params.limit ?? 200, 1), 200);
  bindings.push(limit);

  const sql = `SELECT ${annotationColumns}
               FROM file_annotations
               WHERE ${conditions.join(" AND ")}
               ORDER BY
                 CASE WHEN page_number IS NULL THEN 1 ELSE 0 END ASC,
                 page_number ASC,
                 CASE WHEN char_start IS NULL THEN 1 ELSE 0 END ASC,
                 char_start ASC,
                 created_at ASC
               LIMIT ?`;
  return (
    await db
      .prepare(sql)
      .bind(...bindings)
      .all<FileAnnotationRow>()
  ).results;
}

export async function listWorkspaceAnnotations(
  db: D1Queryable,
  params: {
    workspaceId: string;
    userId: string;
    documentId?: string;
    folderIds?: string[];
    kind?: FileAnnotationKind;
    pageNumber?: number;
    limit?: number;
  },
): Promise<WorkspaceAnnotationRow[]> {
  const conditions = ["a.workspace_id = ?", "a.user_id = ?"];
  const bindings: (string | number)[] = [params.workspaceId, params.userId];

  if (params.documentId) {
    conditions.push("a.document_id = ?");
    bindings.push(params.documentId);
  }
  if (params.folderIds && params.folderIds.length > 0) {
    const placeholders = params.folderIds.map(() => "?").join(",");
    conditions.push(`d.folder_id IN (${placeholders})`);
    bindings.push(...params.folderIds);
  }
  if (params.kind) {
    conditions.push("a.kind = ?");
    bindings.push(params.kind);
  }
  if (params.pageNumber !== undefined) {
    conditions.push("a.page_number = ?");
    bindings.push(params.pageNumber);
  }

  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
  bindings.push(limit);

  const sql = `SELECT
                 a.id,
                 a.workspace_id,
                 a.document_id,
                 a.user_id,
                 a.kind,
                 a.page_number,
                 a.label,
                 a.quote,
                 a.note,
                 a.color,
                 a.char_start,
                 a.char_end,
                 a.rects_json,
                 a.tags_json,
                 a.created_at,
                 a.updated_at,
                 d.title AS document_title,
                 d.filename AS filename,
                 d.folder_id AS folder_id,
                 d.subject AS subject
               FROM file_annotations a
               INNER JOIN documents d
                 ON d.id = a.document_id AND d.workspace_id = a.workspace_id
               WHERE ${conditions.join(" AND ")}
               ORDER BY
                 a.updated_at DESC,
                 CASE WHEN a.page_number IS NULL THEN 1 ELSE 0 END ASC,
                 a.page_number ASC
               LIMIT ?`;
  return (
    await db
      .prepare(sql)
      .bind(...bindings)
      .all<WorkspaceAnnotationRow>()
  ).results;
}

export async function updateFileAnnotation(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  annotationId: string,
  userId: string,
  patch: {
    kind?: FileAnnotationKind;
    page_number?: number | null;
    label?: string | null;
    quote?: string | null;
    note?: string | null;
    color?: FileAnnotationColor;
    char_start?: number | null;
    char_end?: number | null;
    rects_json?: string | null;
    tags_json?: string;
    updated_at: string;
  },
): Promise<FileAnnotationRow | null> {
  const sets: string[] = [];
  const bindings: (string | number | null)[] = [];

  if (patch.kind !== undefined) {
    sets.push("kind = ?");
    bindings.push(patch.kind);
  }
  if (patch.page_number !== undefined) {
    sets.push("page_number = ?");
    bindings.push(patch.page_number);
  }
  if (patch.label !== undefined) {
    sets.push("label = ?");
    bindings.push(patch.label);
  }
  if (patch.quote !== undefined) {
    sets.push("quote = ?");
    bindings.push(patch.quote);
  }
  if (patch.note !== undefined) {
    sets.push("note = ?");
    bindings.push(patch.note);
  }
  if (patch.color !== undefined) {
    sets.push("color = ?");
    bindings.push(patch.color);
  }
  if (patch.char_start !== undefined) {
    sets.push("char_start = ?");
    bindings.push(patch.char_start);
  }
  if (patch.char_end !== undefined) {
    sets.push("char_end = ?");
    bindings.push(patch.char_end);
  }
  if (patch.rects_json !== undefined) {
    sets.push("rects_json = ?");
    bindings.push(patch.rects_json);
  }
  if (patch.tags_json !== undefined) {
    sets.push("tags_json = ?");
    bindings.push(patch.tags_json);
  }
  sets.push("updated_at = ?");
  bindings.push(patch.updated_at);

  bindings.push(annotationId, workspaceId, documentId, userId);

  return db
    .prepare(
      `UPDATE file_annotations
       SET ${sets.join(", ")}
       WHERE id = ? AND workspace_id = ? AND document_id = ? AND user_id = ?
       RETURNING ${annotationColumns}`,
    )
    .bind(...bindings)
    .first<FileAnnotationRow>();
}

export async function deleteFileAnnotation(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  annotationId: string,
  userId: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `DELETE FROM file_annotations
       WHERE id = ? AND workspace_id = ? AND document_id = ? AND user_id = ?`,
    )
    .bind(annotationId, workspaceId, documentId, userId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}
