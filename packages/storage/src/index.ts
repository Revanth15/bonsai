export interface DocumentRow {
  id: string;
  title: string;
  filename: string;
  html: string;
  size_bytes: number;
  content_sha256: string;
  version: number;
  created_at: string;
  updated_at: string;
}
export type MetadataRow = Omit<DocumentRow, "html">;
const columns =
  "id,title,filename,size_bytes,content_sha256,version,created_at,updated_at";
export function getMetadata(db: D1Database, id: string) {
  return db
    .prepare(`SELECT ${columns} FROM documents WHERE id=?`)
    .bind(id)
    .first<MetadataRow>();
}
export function getContent(db: D1Database, id: string) {
  return db
    .prepare(
      "SELECT html,filename,version,content_sha256 FROM documents WHERE id=?",
    )
    .bind(id)
    .first<
      Pick<DocumentRow, "html" | "filename" | "version" | "content_sha256">
    >();
}
export async function insertDocument(db: D1Database, row: DocumentRow) {
  await db
    .prepare(
      "INSERT INTO documents (id,title,filename,html,size_bytes,content_sha256,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .bind(
      row.id,
      row.title,
      row.filename,
      row.html,
      row.size_bytes,
      row.content_sha256,
      row.version,
      row.created_at,
      row.updated_at,
    )
    .run();
}
export async function listDocuments(
  db: D1Database,
  limit: number,
  search: string,
  cursor?: { date: string; id: string },
) {
  const conditions = ["instr(lower(title), lower(?)) > 0"];
  const bindings: (string | number)[] = [search];
  if (cursor) {
    conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
    bindings.push(cursor.date, cursor.date, cursor.id);
  }
  return (
    await db
      .prepare(
        `SELECT ${columns} FROM documents WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC,id DESC LIMIT ?`,
      )
      .bind(...bindings, limit + 1)
      .all<MetadataRow>()
  ).results;
}
export async function replaceContent(
  db: D1Database,
  id: string,
  version: number,
  html: string,
  size: number,
  sha: string,
) {
  return db
    .prepare(
      `UPDATE documents SET html=?,size_bytes=?,content_sha256=?,updated_at=?,version=version+1 WHERE id=? AND version=? RETURNING ${columns}`,
    )
    .bind(html, size, sha, new Date().toISOString(), id, version)
    .first<MetadataRow>();
}
export async function updateMetadata(
  db: D1Database,
  id: string,
  version: number,
  title: string | undefined,
  filename: string | undefined,
) {
  return db
    .prepare(
      `UPDATE documents SET title=COALESCE(?,title),filename=COALESCE(?,filename),updated_at=?,version=version+1 WHERE id=? AND version=? RETURNING ${columns}`,
    )
    .bind(
      title ?? null,
      filename ?? null,
      new Date().toISOString(),
      id,
      version,
    )
    .first<MetadataRow>();
}
export async function deleteDocument(
  db: D1Database,
  id: string,
  version: number,
) {
  return db
    .prepare("DELETE FROM documents WHERE id=? AND version=? RETURNING id")
    .bind(id, version)
    .first<{ id: string }>();
}
