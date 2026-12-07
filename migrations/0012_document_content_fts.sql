-- Full-text search index for document body content (extracted PDF/Office text,
-- plain text / Markdown notes, stripped HTML text, and quiz prompts/explanations).
-- Stored separately from documents_fts (metadata) so metadata queries stay fast
-- and content searches can return native FTS5 snippets and BM25 ranking.

CREATE VIRTUAL TABLE document_content_fts USING fts5(
  document_id UNINDEXED,
  workspace_id UNINDEXED,
  content,
  tokenize = 'unicode61'
);
