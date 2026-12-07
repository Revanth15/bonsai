-- Store normalized page-relative highlight rectangles (0..1 coordinates) so PDF highlights
-- paint accurately onto pages at any zoom level and survive reloads.

ALTER TABLE file_annotations ADD COLUMN rects_json TEXT;
