ALTER TABLE documents ADD COLUMN cloned_from_document_id TEXT;
ALTER TABLE documents ADD COLUMN clone_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_documents_cloned_from
  ON documents(cloned_from_document_id)
  WHERE cloned_from_document_id IS NOT NULL;
