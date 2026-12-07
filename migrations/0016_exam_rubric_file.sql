-- Allow attaching an optional Study Drive file (PDF, DOCX, image, etc.) as an exam's official rubric.
ALTER TABLE space_exams
  ADD COLUMN rubric_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL;
