CREATE INDEX documents_list_covering ON documents(
  created_at DESC,
  id DESC,
  title,
  filename,
  size_bytes,
  content_sha256,
  version,
  updated_at
);
DROP INDEX IF EXISTS documents_created;
