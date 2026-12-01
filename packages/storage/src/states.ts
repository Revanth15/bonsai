import type { D1Queryable } from "./session";

export interface DocumentStateRow {
  id: string;
  document_id: string;
  owner_id: string | null;
  token_hash: string | null;
  data: string;
  size_bytes: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export type DocumentStateSummaryRow = Omit<
  DocumentStateRow,
  "data" | "token_hash"
>;

export type StateAccess =
  | { kind: "token"; tokenHash: string }
  | { kind: "owner"; ownerId: string }
  | { kind: "id"; id: string };

const stateColumns =
  "id,document_id,owner_id,token_hash,data,size_bytes,version,created_at,updated_at";
const stateSummaryColumns =
  "id,document_id,owner_id,size_bytes,version,created_at,updated_at";

function accessClause(access: StateAccess): [string, string] {
  if (access.kind === "token") return ["token_hash=?", access.tokenHash];
  if (access.kind === "owner") return ["owner_id=?", access.ownerId];
  return ["id=? AND owner_id IS NULL", access.id];
}

export async function insertDocumentState(
  db: D1Queryable,
  row: DocumentStateRow,
) {
  await db
    .prepare(
      "INSERT INTO document_states (id,document_id,owner_id,token_hash,data,size_bytes,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .bind(
      row.id,
      row.document_id,
      row.owner_id,
      row.token_hash,
      row.data,
      row.size_bytes,
      row.version,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export async function listDocumentStates(
  db: D1Queryable,
  documentId: string,
  limit = 100,
) {
  return (
    await db
      .prepare(
        `SELECT ${stateSummaryColumns} FROM document_states WHERE document_id=? AND owner_id IS NULL ORDER BY updated_at DESC, id DESC LIMIT ?`,
      )
      .bind(documentId, limit)
      .all<DocumentStateSummaryRow>()
  ).results;
}

export function getDocumentState(
  db: D1Queryable,
  documentId: string,
  access: StateAccess,
) {
  const [clause, key] = accessClause(access);
  return db
    .prepare(
      `SELECT ${stateColumns} FROM document_states WHERE document_id=? AND ${clause}`,
    )
    .bind(documentId, key)
    .first<DocumentStateRow>();
}

export async function documentStateExists(
  db: D1Queryable,
  documentId: string,
  access: StateAccess,
) {
  const [clause, key] = accessClause(access);
  return Boolean(
    await db
      .prepare(
        `SELECT 1 AS ok FROM document_states WHERE document_id=? AND ${clause}`,
      )
      .bind(documentId, key)
      .first<{ ok: number }>(),
  );
}

export function updateDocumentState(
  db: D1Queryable,
  documentId: string,
  access: StateAccess,
  version: number,
  data: string,
  sizeBytes: number,
) {
  const [clause, key] = accessClause(access);
  return db
    .prepare(
      `UPDATE document_states SET data=?,size_bytes=?,updated_at=?,version=version+1 WHERE document_id=? AND ${clause} AND version=? RETURNING ${stateColumns}`,
    )
    .bind(data, sizeBytes, new Date().toISOString(), documentId, key, version)
    .first<DocumentStateRow>();
}

export function deleteDocumentState(
  db: D1Queryable,
  documentId: string,
  access: StateAccess,
  version: number,
) {
  const [clause, key] = accessClause(access);
  return db
    .prepare(
      `DELETE FROM document_states WHERE document_id=? AND ${clause} AND version=? RETURNING id`,
    )
    .bind(documentId, key, version)
    .first<{ id: string }>();
}

export function claimDocumentState(
  db: D1Queryable,
  documentId: string,
  tokenHash: string,
  ownerId: string,
  revokeLinkToken = false,
) {
  return db
    .prepare(
      `UPDATE document_states SET owner_id=?,token_hash=CASE WHEN ? THEN NULL ELSE token_hash END,updated_at=?,version=version+1 WHERE document_id=? AND token_hash=? AND owner_id IS NULL RETURNING ${stateColumns}`,
    )
    .bind(
      ownerId,
      revokeLinkToken ? 1 : 0,
      new Date().toISOString(),
      documentId,
      tokenHash,
    )
    .first<DocumentStateRow>();
}
