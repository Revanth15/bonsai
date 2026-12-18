import type {
  DocumentKind,
  DocumentVisibility,
} from "../../contracts/src/index";
import { collectAttemptAttachmentsStorage } from "./attempts";
import type { D1Queryable } from "./session";

export interface DocumentRow {
  id: string;
  workspace_id: string;
  owner_id: string | null;
  kind: DocumentKind;
  schema_version: number | null;
  title: string;
  filename: string;
  mime_type: string | null;
  description: string | null;
  r2_key: string | null;
  extracted_text_r2_key: string | null;
  html: string | null;
  size_bytes: number;
  content_sha256: string;
  version: number;
  visibility: DocumentVisibility;
  passcode_hash: string | null;
  expires_at: string | null;
  folder_id: string | null;
  subject: string | null;
  tags_json: string;
  question_count: number | null;
  cloned_from_document_id?: string | null;
  clone_count?: number;
  created_at: string;
  updated_at: string;
}

export type DocumentMetadataRow = Omit<DocumentRow, "html">;

export interface DocumentContentPointerRow {
  id: string;
  workspace_id: string;
  kind: DocumentKind;
  title: string;
  filename: string;
  mime_type: string | null;
  r2_key: string | null;
  extracted_text_r2_key: string | null;
  size_bytes: number;
  version: number;
  content_sha256: string;
  visibility: DocumentVisibility;
  passcode_hash: string | null;
  expires_at: string | null;
}

export interface DocumentVersionRow {
  id: string;
  document_id: string;
  version: number;
  kind: DocumentKind;
  r2_key: string;
  size_bytes: number;
  content_sha256: string;
  created_by: string | null;
  change_summary: string | null;
  created_at: string;
}

export interface LegacyBackfillRow {
  id: string;
  workspace_id: string;
  kind: DocumentKind;
  title: string;
  filename: string;
  html: string;
  size_bytes: number;
  content_sha256: string;
  version: number;
  subject: string | null;
  tags_json: string;
  owner_id: string | null;
  created_at: string;
}

export interface ListDocumentsQuery {
  workspaceId: string;
  limit: number;
  search?: string;
  kind?: DocumentKind;
  folderId?: string | "root";
  includeSubfolders?: boolean;
  subject?: string;
  tags?: string[];
  cursor?: { date: string; id: string };
}

export interface DocumentTagRow {
  kind: DocumentKind;
  tags_json: string;
  updated_at: string;
}

export const metadataColumns =
  "id,workspace_id,owner_id,kind,schema_version,title,filename,mime_type,description,r2_key,extracted_text_r2_key,size_bytes,content_sha256,version,visibility,passcode_hash,expires_at,folder_id,subject,tags_json,question_count,cloned_from_document_id,clone_count,created_at,updated_at";

const metadataColumnsAliased = metadataColumns
  .split(",")
  .map((c) => `d.${c}`)
  .join(",");

const versionColumns =
  "id,document_id,version,kind,r2_key,size_bytes,content_sha256,created_by,change_summary,created_at";

export function parseTagsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function formatTagsForFts(tags: readonly string[]): string {
  return tags.join(" ");
}

/**
 * Converts arbitrary user search text into a safe FTS5 MATCH expression.
 * Returns null if the search string contains no indexable Unicode word tokens
 * (e.g., pure punctuation like "%" or "<?>"), signaling a literal substring fallback.
 */
export function buildFtsMatchQuery(rawSearch: string): {
  ftsQuery: string | null;
  requiresLiteralCheck: boolean;
} {
  const trimmed = rawSearch.trim();
  if (!trimmed) return { ftsQuery: null, requiresLiteralCheck: false };

  const tokens = trimmed.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (tokens.length === 0) {
    return { ftsQuery: null, requiresLiteralCheck: true };
  }

  // If the query contains non-whitespace, non-word symbols (e.g. "100% <script>"),
  // FTS5 narrows candidates by word tokens while an exact substring check preserves literal semantics.
  const hasSignificantPunctuation = /[^\p{L}\p{N}\s]/u.test(trimmed);
  const ftsQuery = tokens
    .slice(0, 12)
    .map((token) => `"${token.replace(/"/g, '""')}"*`)
    .join(" ");

  return { ftsQuery, requiresLiteralCheck: hasSignificantPunctuation };
}

export function getDocumentMetadata(
  db: D1Queryable,
  workspaceId: string,
  id: string,
) {
  return db
    .prepare(
      `SELECT ${metadataColumns} FROM documents WHERE id=? AND workspace_id=?`,
    )
    .bind(id, workspaceId)
    .first<DocumentMetadataRow>();
}

export async function getDocumentsMetadataByIds(
  db: D1Queryable,
  workspaceId: string,
  ids: ReadonlyArray<string>,
): Promise<DocumentMetadataRow[]> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const rows = (
    await db
      .prepare(
        `SELECT ${metadataColumns} FROM documents WHERE workspace_id=? AND id IN (${placeholders})`,
      )
      .bind(workspaceId, ...ids)
      .all<DocumentMetadataRow>()
  ).results;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered: DocumentMetadataRow[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (row) ordered.push(row);
  }
  return ordered;
}

export function getDocumentMetadataById(db: D1Queryable, id: string) {
  return db
    .prepare(`SELECT ${metadataColumns} FROM documents WHERE id=?`)
    .bind(id)
    .first<DocumentMetadataRow>();
}

export async function documentExists(
  db: D1Queryable,
  id: string,
  workspaceId?: string,
) {
  const query = workspaceId
    ? db
        .prepare("SELECT 1 AS ok FROM documents WHERE id=? AND workspace_id=?")
        .bind(id, workspaceId)
    : db.prepare("SELECT 1 AS ok FROM documents WHERE id=?").bind(id);
  return Boolean(await query.first<{ ok: number }>());
}

export function getDocumentContentPointer(
  db: D1Queryable,
  id: string,
  workspaceId?: string,
) {
  const cols =
    "id,workspace_id,kind,title,filename,mime_type,r2_key,extracted_text_r2_key,size_bytes,version,content_sha256,visibility,passcode_hash,expires_at";
  const query = workspaceId
    ? db
        .prepare(`SELECT ${cols} FROM documents WHERE id=? AND workspace_id=?`)
        .bind(id, workspaceId)
    : db.prepare(`SELECT ${cols} FROM documents WHERE id=?`).bind(id);
  return query.first<DocumentContentPointerRow>();
}

export async function getLegacyInlineHtml(
  db: D1Queryable,
  id: string,
): Promise<string | null> {
  const row = await db
    .prepare("SELECT html FROM documents WHERE id=?")
    .bind(id)
    .first<{ html: string | null }>();
  return row?.html ?? null;
}

export async function countWorkspaceDocuments(
  db: D1Queryable,
  workspaceId: string,
): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM documents WHERE workspace_id=?")
    .bind(workspaceId)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function findDocumentsByFilenames(
  db: D1Queryable,
  workspaceId: string,
  filenames: readonly string[],
): Promise<DocumentMetadataRow[]> {
  if (filenames.length === 0) return [];
  const placeholders = filenames.map(() => "?").join(", ");
  const result = await db
    .prepare(
      `SELECT ${metadataColumns} FROM documents WHERE workspace_id=? AND filename IN (${placeholders})`,
    )
    .bind(workspaceId, ...filenames)
    .all<DocumentMetadataRow>();
  return result.results ?? [];
}

const MAX_CONTENT_FTS_CHARS = 200_000;

export async function incrementDocumentCloneCount(
  db: D1Queryable,
  id: string,
): Promise<void> {
  await db
    .prepare("UPDATE documents SET clone_count = clone_count + 1 WHERE id = ?")
    .bind(id)
    .run();
}

export async function insertDocumentWithVersion(
  db: D1Queryable,
  params: {
    doc: DocumentRow;
    version: DocumentVersionRow;
    ftsTags: string;
    contentText?: string | null;
  },
) {
  const { doc, version, ftsTags, contentText } = params;
  const statements = [
    db
      .prepare(
        `INSERT INTO documents (
          id,workspace_id,owner_id,kind,schema_version,title,filename,mime_type,description,r2_key,extracted_text_r2_key,html,
          size_bytes,content_sha256,version,visibility,passcode_hash,expires_at,
          folder_id,subject,tags_json,question_count,cloned_from_document_id,created_at,updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        doc.id,
        doc.workspace_id,
        doc.owner_id,
        doc.kind,
        doc.schema_version,
        doc.title,
        doc.filename,
        doc.mime_type,
        doc.description,
        doc.r2_key,
        doc.extracted_text_r2_key,
        doc.html,
        doc.size_bytes,
        doc.content_sha256,
        doc.version,
        doc.visibility,
        doc.passcode_hash,
        doc.expires_at,
        doc.folder_id,
        doc.subject,
        doc.tags_json,
        doc.question_count,
        doc.cloned_from_document_id ?? null,
        doc.created_at,
        doc.updated_at,
      ),
    db
      .prepare(
        `INSERT INTO document_versions (
          id,document_id,version,kind,r2_key,size_bytes,content_sha256,created_by,change_summary,created_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        version.id,
        version.document_id,
        version.version,
        version.kind,
        version.r2_key,
        version.size_bytes,
        version.content_sha256,
        version.created_by,
        version.change_summary,
        version.created_at,
      ),
    db
      .prepare(
        "INSERT INTO documents_fts (document_id,workspace_id,title,subject,tags,filename,description) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        doc.id,
        doc.workspace_id,
        doc.title,
        doc.subject ?? "",
        ftsTags,
        doc.filename,
        doc.description ?? "",
      ),
    db
      .prepare(
        "UPDATE workspaces SET storage_used_bytes = storage_used_bytes + ?, updated_at = ? WHERE id = ?",
      )
      .bind(doc.size_bytes, doc.updated_at, doc.workspace_id),
  ];

  const normalizedContent = contentText?.trim();
  if (normalizedContent) {
    statements.push(
      db
        .prepare(
          "INSERT INTO document_content_fts (document_id,workspace_id,content) VALUES (?,?,?)",
        )
        .bind(
          doc.id,
          doc.workspace_id,
          normalizedContent.slice(0, MAX_CONTENT_FTS_CHARS),
        ),
    );
  }

  await db.batch(statements);
}

export async function listDocuments(
  db: D1Queryable,
  query: ListDocumentsQuery,
): Promise<DocumentMetadataRow[]> {
  const {
    workspaceId,
    limit,
    search = "",
    kind,
    folderId,
    includeSubfolders = false,
    subject,
    tags,
    cursor,
  } = query;
  const trimmedSearch = search.trim();
  const { ftsQuery, requiresLiteralCheck } = buildFtsMatchQuery(trimmedSearch);

  let ctePrefix = "";
  const cteBindings: (string | number)[] = [];
  if (folderId && folderId !== "root" && includeSubfolders) {
    ctePrefix =
      "WITH RECURSIVE folder_tree(id) AS (SELECT id FROM folders WHERE id = ? AND workspace_id = ? UNION ALL SELECT cf.id FROM folders cf JOIN folder_tree ft ON cf.parent_id = ft.id WHERE cf.workspace_id = ?) ";
    cteBindings.push(folderId, workspaceId, workspaceId);
  }

  const conditions: string[] = ["d.workspace_id = ?"];
  const bindings: (string | number)[] = [...cteBindings, workspaceId];

  let fromClause = "FROM documents d";

  if (ftsQuery) {
    fromClause =
      "FROM documents_fts f JOIN documents d ON d.id = f.document_id";
    conditions.push("f.workspace_id = ?");
    bindings.push(workspaceId);
    conditions.push("documents_fts MATCH ?");
    bindings.push(ftsQuery);
  }

  if (trimmedSearch.length > 0 && requiresLiteralCheck) {
    conditions.push(
      "(instr(lower(d.title), lower(?)) > 0 OR instr(lower(d.filename), lower(?)) > 0 OR instr(lower(COALESCE(d.subject, '')), lower(?)) > 0 OR instr(lower(d.tags_json), lower(?)) > 0 OR instr(lower(COALESCE(d.description, '')), lower(?)) > 0)",
    );
    bindings.push(
      trimmedSearch,
      trimmedSearch,
      trimmedSearch,
      trimmedSearch,
      trimmedSearch,
    );
  }

  if (kind) {
    conditions.push("d.kind = ?");
    bindings.push(kind);
  }

  if (folderId === "root") {
    conditions.push("d.folder_id IS NULL");
  } else if (folderId && includeSubfolders) {
    conditions.push("d.folder_id IN (SELECT id FROM folder_tree)");
  } else if (folderId) {
    conditions.push("d.folder_id = ?");
    bindings.push(folderId);
  }

  if (subject) {
    conditions.push("lower(COALESCE(d.subject, '')) = lower(?)");
    bindings.push(subject);
  }

  if (tags && tags.length > 0) {
    for (const tag of tags) {
      conditions.push(
        "EXISTS (SELECT 1 FROM json_each(COALESCE(d.tags_json, '[]')) WHERE lower(json_each.value) = lower(?))",
      );
      bindings.push(tag);
    }
  }

  if (cursor) {
    conditions.push("(d.created_at, d.id) < (?, ?)");
    bindings.push(cursor.date, cursor.id);
  }

  const sql = `${ctePrefix}SELECT ${metadataColumnsAliased} ${fromClause} WHERE ${conditions.join(" AND ")} ORDER BY d.created_at DESC, d.id DESC LIMIT ?`;

  return (
    await db
      .prepare(sql)
      .bind(...bindings, limit + 1)
      .all<DocumentMetadataRow>()
  ).results;
}

export interface ContentSearchMatchRow extends DocumentMetadataRow {
  match_snippet: string | null;
}

export async function searchDocumentContent(
  db: D1Queryable,
  query: Omit<ListDocumentsQuery, "cursor"> & { search: string },
): Promise<ContentSearchMatchRow[]> {
  const {
    workspaceId,
    limit,
    search,
    kind,
    folderId,
    includeSubfolders = false,
    subject,
  } = query;
  const trimmedSearch = search.trim();
  if (!trimmedSearch) return [];

  const { ftsQuery, requiresLiteralCheck } = buildFtsMatchQuery(trimmedSearch);

  let ctePrefix = "";
  const cteBindings: (string | number)[] = [];
  if (folderId && folderId !== "root" && includeSubfolders) {
    ctePrefix =
      "WITH RECURSIVE folder_tree(id) AS (SELECT id FROM folders WHERE id = ? AND workspace_id = ? UNION ALL SELECT cf.id FROM folders cf JOIN folder_tree ft ON cf.parent_id = ft.id WHERE cf.workspace_id = ?) ";
    cteBindings.push(folderId, workspaceId, workspaceId);
  }

  const conditions: string[] = ["d.workspace_id = ?", "cf.workspace_id = ?"];
  const bindings: (string | number)[] = [...cteBindings, workspaceId, workspaceId];

  let snippetExpr = "substr(cf.content, 1, 240) AS match_snippet";
  let orderBy = "d.updated_at DESC, d.id DESC";

  if (ftsQuery) {
    conditions.push("document_content_fts MATCH ?");
    bindings.push(ftsQuery);
    snippetExpr =
      "snippet(document_content_fts, 2, '', '', '…', 24) AS match_snippet";
    orderBy = "bm25(document_content_fts) ASC, d.updated_at DESC";
  }

  if (requiresLiteralCheck || !ftsQuery) {
    conditions.push("instr(lower(cf.content), lower(?)) > 0");
    bindings.push(trimmedSearch);
  }

  if (kind) {
    conditions.push("d.kind = ?");
    bindings.push(kind);
  }

  if (folderId === "root") {
    conditions.push("d.folder_id IS NULL");
  } else if (folderId && includeSubfolders) {
    conditions.push("d.folder_id IN (SELECT id FROM folder_tree)");
  } else if (folderId) {
    conditions.push("d.folder_id = ?");
    bindings.push(folderId);
  }

  if (subject) {
    conditions.push("lower(COALESCE(d.subject, '')) = lower(?)");
    bindings.push(subject);
  }

  const sql = `${ctePrefix}SELECT ${metadataColumnsAliased}, ${snippetExpr} FROM document_content_fts cf JOIN documents d ON d.id = cf.document_id WHERE ${conditions.join(" AND ")} ORDER BY ${orderBy} LIMIT ?`;

  return (
    await db
      .prepare(sql)
      .bind(...bindings, limit)
      .all<ContentSearchMatchRow>()
  ).results;
}

export async function listWorkspaceDocumentTags(
  db: D1Queryable,
  workspaceId: string,
): Promise<DocumentTagRow[]> {
  return (
    await db
      .prepare(
        "SELECT kind, tags_json, updated_at FROM documents WHERE workspace_id = ? AND tags_json IS NOT NULL AND tags_json != '[]'",
      )
      .bind(workspaceId)
      .all<DocumentTagRow>()
  ).results;
}

export async function replaceDocumentContentVersion(
  db: D1Queryable,
  params: {
    workspaceId: string;
    documentId: string;
    expectedVersion: number;
    kind: DocumentKind;
    r2Key: string;
    hasExtractedTextR2Key?: boolean;
    extractedTextR2Key?: string | null;
    mimeType?: string | null;
    sizeBytes: number;
    contentSha256: string;
    versionId: string;
    createdBy: string | null;
    changeSummary: string | null;
    questionCount?: number | null;
    title?: string;
    hasSubject?: boolean;
    subject?: string | null;
    hasTags?: boolean;
    tagsJson?: string;
    hasContentText?: boolean;
    contentText?: string | null;
    now: string;
  },
): Promise<DocumentMetadataRow | null> {
  const nextVersion = params.expectedVersion + 1;
  const results = await db.batch([
    db
      .prepare(
        `UPDATE documents
         SET r2_key = ?,
             extracted_text_r2_key = CASE WHEN ? THEN ? ELSE extracted_text_r2_key END,
             mime_type = COALESCE(?, mime_type),
             html = NULL,
             size_bytes = ?,
             content_sha256 = ?,
             question_count = CASE WHEN ? THEN ? ELSE question_count END,
             title = COALESCE(?, title),
             subject = CASE WHEN ? THEN ? ELSE subject END,
             tags_json = CASE WHEN ? THEN ? ELSE tags_json END,
             updated_at = ?,
             version = version + 1
         WHERE id = ? AND workspace_id = ? AND version = ?
         RETURNING ${metadataColumns}`,
      )
      .bind(
        params.r2Key,
        params.hasExtractedTextR2Key ? 1 : 0,
        params.extractedTextR2Key ?? null,
        params.mimeType ?? null,
        params.sizeBytes,
        params.contentSha256,
        params.questionCount !== undefined ? 1 : 0,
        params.questionCount ?? null,
        params.title ?? null,
        params.hasSubject ? 1 : 0,
        params.subject ?? null,
        params.hasTags ? 1 : 0,
        params.tagsJson ?? "[]",
        params.now,
        params.documentId,
        params.workspaceId,
        params.expectedVersion,
      ),
    db
      .prepare(
        `INSERT INTO document_versions (
          id,document_id,version,kind,r2_key,size_bytes,content_sha256,created_by,change_summary,created_at
        )
        SELECT ?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS (
          SELECT 1 FROM documents
          WHERE id = ? AND workspace_id = ? AND version = ? AND r2_key = ?
        )`,
      )
      .bind(
        params.versionId,
        params.documentId,
        nextVersion,
        params.kind,
        params.r2Key,
        params.sizeBytes,
        params.contentSha256,
        params.createdBy,
        params.changeSummary,
        params.now,
        params.documentId,
        params.workspaceId,
        nextVersion,
        params.r2Key,
      ),
    db
      .prepare(
        `UPDATE workspaces
         SET storage_used_bytes = storage_used_bytes + ?, updated_at = ?
         WHERE id = ? AND EXISTS (
           SELECT 1 FROM documents
           WHERE id = ? AND workspace_id = ? AND version = ? AND r2_key = ?
         )`,
      )
      .bind(
        params.sizeBytes,
        params.now,
        params.workspaceId,
        params.documentId,
        params.workspaceId,
        nextVersion,
        params.r2Key,
      ),
  ]);

  const updated =
    (results[0]?.results?.[0] as DocumentMetadataRow | undefined) ?? null;
  if (
    updated &&
    (params.title !== undefined || params.hasSubject || params.hasTags)
  ) {
    await syncDocumentFts(db, updated);
  }
  if (updated && params.hasContentText) {
    await syncDocumentContentFts(db, {
      documentId: updated.id,
      workspaceId: updated.workspace_id,
      content: params.contentText ?? null,
    });
  }
  return updated;
}

export async function updateDocumentMetadataRow(
  db: D1Queryable,
  params: {
    workspaceId: string;
    documentId: string;
    expectedVersion: number;
    title?: string;
    filename?: string;
    hasDescription?: boolean;
    description?: string | null;
    hasFolderId?: boolean;
    folderId?: string | null;
    hasSubject?: boolean;
    subject?: string | null;
    hasTags?: boolean;
    tagsJson?: string;
    visibility?: DocumentVisibility;
    hasPasscodeHash?: boolean;
    passcodeHash?: string | null;
    hasExpiresAt?: boolean;
    expiresAt?: string | null;
    now: string;
  },
): Promise<DocumentMetadataRow | null> {
  const updated = await db
    .prepare(
      `UPDATE documents
       SET title = COALESCE(?, title),
           filename = COALESCE(?, filename),
           description = CASE WHEN ? THEN ? ELSE description END,
           folder_id = CASE WHEN ? THEN ? ELSE folder_id END,
           subject = CASE WHEN ? THEN ? ELSE subject END,
           tags_json = CASE WHEN ? THEN ? ELSE tags_json END,
           visibility = COALESCE(?, visibility),
           passcode_hash = CASE WHEN ? THEN ? ELSE passcode_hash END,
           expires_at = CASE WHEN ? THEN ? ELSE expires_at END,
           updated_at = ?,
           version = version + 1
       WHERE id = ? AND workspace_id = ? AND version = ?
       RETURNING ${metadataColumns}`,
    )
    .bind(
      params.title ?? null,
      params.filename ?? null,
      params.hasDescription ? 1 : 0,
      params.description ?? null,
      params.hasFolderId ? 1 : 0,
      params.folderId ?? null,
      params.hasSubject ? 1 : 0,
      params.subject ?? null,
      params.hasTags ? 1 : 0,
      params.tagsJson ?? "[]",
      params.visibility ?? null,
      params.hasPasscodeHash ? 1 : 0,
      params.passcodeHash ?? null,
      params.hasExpiresAt ? 1 : 0,
      params.expiresAt ?? null,
      params.now,
      params.documentId,
      params.workspaceId,
      params.expectedVersion,
    )
    .first<DocumentMetadataRow>();

  if (!updated) return null;

  await syncDocumentFts(db, updated);
  return updated;
}

export async function syncDocumentFts(
  db: D1Queryable,
  doc: Pick<
    DocumentMetadataRow,
    | "id"
    | "workspace_id"
    | "title"
    | "subject"
    | "tags_json"
    | "filename"
    | "description"
  >,
) {
  const ftsTags = formatTagsForFts(parseTagsJson(doc.tags_json));
  await db.batch([
    db.prepare("DELETE FROM documents_fts WHERE document_id = ?").bind(doc.id),
    db
      .prepare(
        "INSERT INTO documents_fts (document_id,workspace_id,title,subject,tags,filename,description) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        doc.id,
        doc.workspace_id,
        doc.title,
        doc.subject ?? "",
        ftsTags,
        doc.filename,
        doc.description ?? "",
      ),
  ]);
}

export async function syncDocumentContentFts(
  db: D1Queryable,
  params: {
    documentId: string;
    workspaceId: string;
    content: string | null | undefined;
  },
) {
  const normalized = params.content?.trim();
  const statements = [
    db
      .prepare("DELETE FROM document_content_fts WHERE document_id = ?")
      .bind(params.documentId),
  ];
  if (normalized) {
    statements.push(
      db
        .prepare(
          "INSERT INTO document_content_fts (document_id,workspace_id,content) VALUES (?,?,?)",
        )
        .bind(
          params.documentId,
          params.workspaceId,
          normalized.slice(0, MAX_CONTENT_FTS_CHARS),
        ),
    );
  }
  await db.batch(statements);
}

export async function listDocumentVersions(
  db: D1Queryable,
  documentId: string,
  limit = 50,
): Promise<DocumentVersionRow[]> {
  return (
    await db
      .prepare(
        `SELECT ${versionColumns} FROM document_versions WHERE document_id=? ORDER BY version DESC LIMIT ?`,
      )
      .bind(documentId, limit)
      .all<DocumentVersionRow>()
  ).results;
}

export function getDocumentVersion(
  db: D1Queryable,
  documentId: string,
  version: number,
) {
  return db
    .prepare(
      `SELECT ${versionColumns} FROM document_versions WHERE document_id=? AND version=?`,
    )
    .bind(documentId, version)
    .first<DocumentVersionRow>();
}

export async function deleteDocumentRow(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  expectedVersion: number,
  now: string,
): Promise<{ deleted: boolean; r2Keys: string[]; freedBytes: number }> {
  // Read version keys & byte footprint before deleting (versions cascade on document delete).
  const existing = await getDocumentMetadata(db, workspaceId, documentId);
  if (!existing) {
    return { deleted: false, r2Keys: [], freedBytes: 0 };
  }

  const versions = await listDocumentVersions(db, documentId, 1000);
  const r2Keys = new Set<string>();
  const addKeyWithCompanion = (key: string) => {
    r2Keys.add(key);
    if (key.endsWith(".quiz.json")) {
      r2Keys.add(key.slice(0, -".quiz.json".length) + ".quiz.public.json");
    }
    const verMatch = /^(.*\/v\d+)\.[a-z0-9]+$/i.exec(key);
    if (verMatch) {
      r2Keys.add(`${verMatch[1]}.extracted.txt`);
    }
  };
  if (existing.r2_key) addKeyWithCompanion(existing.r2_key);
  if (existing.extracted_text_r2_key) {
    r2Keys.add(existing.extracted_text_r2_key);
  }
  let versionBytes = 0;
  for (const v of versions) {
    addKeyWithCompanion(v.r2_key);
    versionBytes += v.size_bytes;
  }
  let attachmentBytes = 0;
  if (existing.kind === "quiz") {
    const attemptRows = (
      await db
        .prepare(
          "SELECT attachments_json FROM quiz_attempts WHERE workspace_id = ? AND document_id = ? AND attachments_json != '{}'",
        )
        .bind(workspaceId, documentId)
        .all<{ attachments_json: string }>()
    ).results;
    for (const row of attemptRows) {
      const collected = collectAttemptAttachmentsStorage(row.attachments_json);
      for (const key of collected.r2Keys) {
        r2Keys.add(key);
      }
      attachmentBytes += collected.totalBytes;
    }
  }
  const freedBytes =
    (versionBytes > 0 ? versionBytes : existing.size_bytes) + attachmentBytes;

  const deleted = await db
    .prepare(
      "DELETE FROM documents WHERE id=? AND workspace_id=? AND version=? RETURNING id",
    )
    .bind(documentId, workspaceId, expectedVersion)
    .first<{ id: string }>();

  if (!deleted) {
    return { deleted: false, r2Keys: [], freedBytes: 0 };
  }

  await db.batch([
    db
      .prepare("DELETE FROM documents_fts WHERE document_id = ?")
      .bind(documentId),
    db
      .prepare("DELETE FROM document_content_fts WHERE document_id = ?")
      .bind(documentId),
    db
      .prepare(
        "UPDATE workspaces SET storage_used_bytes = MAX(0, storage_used_bytes - ?), updated_at = ? WHERE id = ?",
      )
      .bind(freedBytes, now, workspaceId),
  ]);

  return {
    deleted: true,
    r2Keys: Array.from(r2Keys),
    freedBytes,
  };
}

export async function listLegacyInlineDocuments(
  db: D1Queryable,
  limit: number,
): Promise<LegacyBackfillRow[]> {
  return (
    await db
      .prepare(
        `SELECT id,workspace_id,kind,title,filename,html,size_bytes,content_sha256,version,subject,tags_json,owner_id,created_at
         FROM documents
         WHERE r2_key IS NULL AND html IS NOT NULL
         ORDER BY created_at ASC, id ASC
         LIMIT ?`,
      )
      .bind(limit)
      .all<LegacyBackfillRow>()
  ).results;
}

export async function markDocumentBackfilledToR2(
  db: D1Queryable,
  params: {
    documentId: string;
    workspaceId: string;
    version: number;
    kind: DocumentKind;
    r2Key: string;
    sizeBytes: number;
    contentSha256: string;
    versionId: string;
    createdBy: string | null;
    createdAt: string;
  },
): Promise<boolean> {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE documents
         SET r2_key = ?, html = NULL
         WHERE id = ? AND workspace_id = ? AND version = ? AND r2_key IS NULL
         RETURNING id`,
      )
      .bind(
        params.r2Key,
        params.documentId,
        params.workspaceId,
        params.version,
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO document_versions (
          id,document_id,version,kind,r2_key,size_bytes,content_sha256,created_by,change_summary,created_at
        )
        SELECT ?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS (
          SELECT 1 FROM documents
          WHERE id = ? AND workspace_id = ? AND version = ? AND r2_key = ?
        )`,
      )
      .bind(
        params.versionId,
        params.documentId,
        params.version,
        params.kind,
        params.r2Key,
        params.sizeBytes,
        params.contentSha256,
        params.createdBy,
        "Backfilled from D1 inline HTML to R2",
        params.createdAt,
        params.documentId,
        params.workspaceId,
        params.version,
        params.r2Key,
      ),
  ]);

  return (results[0]?.results?.length ?? 0) > 0;
}
