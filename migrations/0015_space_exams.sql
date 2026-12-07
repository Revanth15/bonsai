-- Exams, Rubrics & Syllabus Checklists per Space:
-- Allows students to define upcoming exams inside a Space (root folder), attach exam dates,
-- total marks, grade weights, rubric/format notes, and weighted syllabus topics so Growth & MCP
-- can compute exam readiness and highest-ROI marks to gain.

CREATE TABLE space_exams (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
  exam_date TEXT,
  total_marks REAL CHECK(total_marks IS NULL OR total_marks > 0),
  weight_percent REAL CHECK(weight_percent IS NULL OR (weight_percent >= 0 AND weight_percent <= 100)),
  rubric_notes TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming', 'completed', 'archived')),
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_space_exams_workspace_folder
  ON space_exams(workspace_id, folder_id, status, exam_date);

CREATE TABLE exam_syllabus_topics (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES space_exams(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  description TEXT,
  marks_weight REAL CHECK(marks_weight IS NULL OR marks_weight >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_covered INTEGER NOT NULL DEFAULT 0 CHECK(is_covered IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_exam_syllabus_topics_exam
  ON exam_syllabus_topics(exam_id, sort_order, created_at);
