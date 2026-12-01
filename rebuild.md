# Bonsai — Rebuild & Scaling Blueprint (`rebuild.md`)

> **Interactive visual version (ER diagram, flows, SQL DDL, stage roadmap):** open [docs/rebuild-plan.html](docs/rebuild-plan.html) in a browser.

This document is the single source of truth for evolving **Bonsai** from an unauthenticated, single-bucket D1 HTML library into a fast, scalable, multi-tenant **study, quiz, and interactive document platform**—executed in **5 incremental stages**, supporting **Free vs. Demon** paid tiers first and **Teachers / Tuition Centres** in Stage 5.

---

## 1. Product Vision & Core Positioning

Bonsai serves two complementary document formats inside one unified library:

1. **Structured Quiz JSON (`kind: "quiz"`, `quiz-v1`)** — Rendered by our first-party React Quiz Player (responsive, dark-mode, KaTeX math, timers, print-to-PDF).
   - **~85% fewer LLM output tokens** than generating raw HTML/CSS/JS quizzes (faster generation, far less Claude/ChatGPT usage burn, surgical question edits).
   - **Closed-loop AI Tutor via Remote MCP + 1-Click Prefill Deep Links:** Unlike stateless Claude Artifacts or ChatGPT Canvas, Bonsai stores structured attempt history, topic mastery, and missed questions—and lets users click **"Review & Grade in Claude / ChatGPT"** straight from the results screen using their own existing subscription ($0 LLM cost to us).
   - **Zero sandbox friction & anti-cheat ready:** Runs on the trusted app origin (sanitized Markdown + KaTeX + sanitized SVG, no untrusted `<script>`) and strips `solution` server-side before serving formal exams.
2. **Standalone Interactive HTML (`kind: "html"`)** — Arbitrary self-contained HTML/CSS/JS documents stored in R2 and served in a sandboxed viewer with automatic cloud sync (`/__hd/storage.js`). Remains the power-user escape hatch for custom simulations, visualizers, dashboards, and mini-apps.

---

## 2. Current Codebase Audit & Target Upgrades

### Strong existing seams we keep
- **Cloudflare Workers + React 19 + Vite + TanStack Query + Tailwind v4 + D1** (~$0.05–$0.15/mo COGS per active user).
- **Two-Worker trust boundary:** `apps/management` (API + UI + Auth + MCP) vs `apps/content` (HTML delivery + state sync).
- **Optimistic concurrency (`If-Match` / `version`)** on documents and state records.
- **Account-sync schema hooks already present:** `migrations/0002_document_states.sql` (`owner_id`, partial unique index `document_states_owner`) and `packages/storage/src/index.ts` (`StateAccess`, `claimDocumentState()`).
- **Hostname UUID parser already wired** in `apps/content/src/index.ts` for future per-document subdomains.

### Bottlenecks & gaps fixed in this rebuild
| Area | Current State | Rebuild Target |
| :--- | :--- | :--- |
| **Blob Storage** | Full HTML stored inside D1 `documents.html` (10 GB hard DB cap) | Move HTML & Quiz JSON payloads to **Cloudflare R2** (immutable per version, $0 egress, unlimited scale). Keep D1 strictly for relational data. |
| **Read Latency** | Single D1 primary, `no-store` on HTML reads | Enable **D1 Read Replication** (Sessions API) + **Cloudflare Cache API** for immutable `(docId, version)` R2 objects. |
| **Sync Hydration** | Synchronous `XMLHttpRequest` blocks page parse in `apps/content/client/sync.ts`; synchronized 30s intervals | Remove sync XHR (edge-injected or async hydration) + add **±20% timer jitter** to prevent classroom write storms. |
| **Search** | `instr(lower(title), lower(?)) > 0` full scan | Scope every query by `workspace_id` + add SQLite **FTS5** virtual table (`documents_fts`). |
| **Business Logic** | Inline inside route handlers in `apps/management/src/index.ts` | Extract into shared **`packages/core/`** domain services called identically by REST API, Remote MCP, CLI, and Webhooks. |
| **Auth & Isolation** | None (shared open bucket on `111416.xyz`) | **Better Auth** (D1 + KV), workspace RBAC, host-only cookies on `admin.`/`app.`, Ed25519 document-scoped Viewer JWTs for `apps/content`. |

---

## 3. Target System Architecture

```mermaid
flowchart TB
  subgraph Clients["Clients & Integrations"]
    WebApp["Web App + First-Party Quiz Player\napp.111416.xyz (React 19 + TanStack Query)"]
    HtmlViewer["Sandboxed HTML Viewer\n111416.xyz/d/:id\n(Future: {id}.content-domain)"]
    McpClients["ChatGPT / Claude.ai / Claude Desktop\nRemote MCP (OAuth 2.1) + 1-Click Prefill (?q=)"]
    CliSkill["Claude Code / Codex / Antigravity / CLI\nPublic Skill (Bearer hd_live_...)"]
  end

  subgraph Edge["Cloudflare Workers Edge"]
    MgmtWorker["Management Worker (apps/management)\nREST API · Better Auth · Remote /mcp · Stripe Webhooks"]
    ContentWorker["Content Worker (apps/content)\nScoped JWT Verify · R2 Stream · Edge Cache · State API"]
    ExamDO["Durable Objects (Stage 5)\nLive Exam Clocks & Roster State"]
    Queues["Cloudflare Queues (Stage 5)\nAsync Grading, Notifications, Backfills"]
  end

  subgraph Core["Shared Monorepo Packages"]
    PkgContracts["packages/contracts\nZod Schemas (quiz-v1, API, HTTP)"]
    PkgCore["packages/core\nAuthz · Entitlements · Docs · Quiz Grader · Analytics"]
    PkgStorage["packages/storage\nD1 Sessions · R2 Object Store · KV Cache"]
  end

  subgraph Data["Cloudflare Data Layer"]
    KV["Cloudflare KV\nSession Cache · Entitlements · Rate Limits"]
    D1["Cloudflare D1 (Primary + Read Replicas)\nUsers · Workspaces · Metadata · Attempts · Grades"]
    R2["Cloudflare R2\nImmutable HTML & Quiz JSON Versions · Attachments"]
  end

  subgraph External["External Services"]
    Stripe["Stripe\nCheckout · Billing · Customer Portal"]
    Email["Transactional Email\nResend / Postmark"]
  end

  WebApp --> MgmtWorker
  McpClients --> MgmtWorker
  CliSkill --> MgmtWorker
  HtmlViewer --> ContentWorker

  MgmtWorker --> PkgCore
  ContentWorker --> PkgCore
  PkgCore --> PkgContracts
  PkgCore --> PkgStorage

  PkgStorage --> KV
  PkgStorage --> D1
  PkgStorage --> R2

  MgmtWorker --> Stripe
  MgmtWorker --> Email
  MgmtWorker --> Queues
  ContentWorker --> ExamDO
```

### Golden Architectural Rule
**Never put business logic, authorization, or quota checks directly inside HTTP route handlers.**
Every operation lives in `packages/core/`:
- `REST route` → authenticate session/API key → call `core.<action>(ctx, input)` → HTTP response
- `MCP tool` → authenticate OAuth 2.1 token → call `core.<action>(ctx, input)` → MCP tool result
- `Webhook / Queue` → verify signature → call `core.<action>(ctx, input)`

---

## 4. Security & Origin Isolation Guardrails

We are **deferring** a separate wildcard sandbox domain (`https://{docId}.second-domain.xyz`) until public untrusted HTML signups or formal tuition-centre HTML exams. Enforce these **3 non-negotiable guardrails** from Stage 2 onward:

1. **Strict host-only auth cookies (never `Domain=.111416.xyz`):**
   - Better Auth session cookies are bound exclusively to `admin.111416.xyz` (or `app.111416.xyz`) with `HttpOnly; Secure; SameSite=Lax` and **no `Domain` attribute**.
2. **Document-scoped Viewer Capability Tokens (Ed25519 JWT):**
   - Management mints short-lived (15–60 min) JWTs scoped to `{ sub, workspaceId, docId, version, mode, canWriteState }`.
   - `apps/content` verifies the JWT locally with the public key (zero DB round-trip). Malicious HTML can only ever touch its own state record.
3. **Cloud-first state + config-driven `CONTENT_BASE_URL`:**
   - Signed-in users sync state to D1/R2 automatically, so migrating raw HTML to `{id}.second-domain.xyz` later causes **zero state loss** for signed-in users.

For **`kind: "quiz"`**, all prompts, choices, and explanations are rendered by our first-party React renderer using sanitized Markdown + KaTeX + sanitized SVG—never executing untrusted `<script>`.

---

## 5. Complete Database & Storage Schema Blueprint (D1 + R2)

### R2 Immutable Object Key Layout
- HTML body: `w/{workspaceId}/d/{documentId}/v{version}.html`
- Full Quiz JSON (with `solution`): `w/{workspaceId}/d/{documentId}/v{version}.quiz.json`
- Student-safe Quiz JSON (solutions stripped, edge-cacheable): `w/{workspaceId}/d/{documentId}/v{version}.quiz.public.json`
- Optional large attempt answers / future handwritten uploads: `w/{workspaceId}/a/{attemptId}/{itemId}`

### Entity-Relationship Overview

```mermaid
erDiagram
  users ||--o{ workspace_members : joins
  workspaces ||--o{ workspace_members : has
  workspaces ||--o| subscriptions : billed_via
  workspaces ||--o{ folders : organizes
  workspaces ||--o{ documents : owns
  folders ||--o{ documents : contains
  documents ||--o{ document_versions : snapshots
  documents ||--o{ document_states : html_cloud_sync
  documents ||--o{ quiz_attempts : tracks
  quiz_attempts ||--o{ quiz_attempt_items : records
  workspaces ||--o{ classes : manages
  classes ||--o{ class_enrollments : enrolls
  classes ||--o{ assignments : schedules
  document_versions ||--o{ assignments : pins
  assignments ||--o{ quiz_attempts : collects
  quiz_attempts ||--o{ grade_audit_log : audits
```

### Potential SQL DDL by Stage (Cloudflare D1 / SQLite `STRICT`)

#### Stage 1 — `0004_workspaces_r2_versions.sql`
```sql
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('personal', 'organization')),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  slug TEXT UNIQUE,
  plan_tier TEXT NOT NULL DEFAULT 'free' CHECK(plan_tier IN ('free', 'demon', 'centre')),
  storage_used_bytes INTEGER NOT NULL DEFAULT 0 CHECK(storage_used_bytes >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX folders_workspace ON folders(workspace_id, parent_id, name);

-- Evolve documents (rebuild or ALTER + backfill in migration):
-- New columns on documents:
--   workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE
--   owner_id TEXT
--   kind TEXT NOT NULL DEFAULT 'html' CHECK(kind IN ('html', 'quiz'))
--   schema_version INTEGER
--   r2_key TEXT
--   html TEXT NULL  -- nullable once bodies live in R2; dropped after backfill
--   visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private', 'unlisted', 'workspace', 'assigned'))
--   passcode_hash TEXT
--   expires_at TEXT
--   folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL
--   subject TEXT
--   tags_json TEXT NOT NULL DEFAULT '[]'
--   question_count INTEGER
CREATE INDEX documents_workspace_list ON documents(workspace_id, created_at DESC, id DESC);
CREATE INDEX documents_workspace_folder ON documents(workspace_id, folder_id, created_at DESC);

CREATE TABLE document_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version > 0),
  kind TEXT NOT NULL CHECK(kind IN ('html', 'quiz')),
  r2_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  content_sha256 TEXT NOT NULL,
  created_by TEXT,
  change_summary TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(document_id, version)
) STRICT;
CREATE INDEX document_versions_doc ON document_versions(document_id, version DESC);

CREATE VIRTUAL TABLE documents_fts USING fts5(
  document_id UNINDEXED,
  workspace_id UNINDEXED,
  title,
  subject,
  tags,
  filename
);
```

#### Stage 2 — `0005_auth_members_apikeys.sql`
*(Managed alongside Better Auth's D1 schema: `user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`, `apikey`, plus `@better-auth/mcp` OAuth client/token tables.)*
```sql
CREATE TABLE workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner', 'admin', 'teacher', 'student')),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
) STRICT;
CREATE INDEX workspace_members_user ON workspace_members(user_id, workspace_id);

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '["documents:write","attempts:write"]',
  last_used_at TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX api_keys_workspace ON api_keys(workspace_id, user_id);
```

#### Stage 3 — `0006_quiz_attempts_analytics.sql`
```sql
CREATE TABLE quiz_attempts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  document_version INTEGER NOT NULL CHECK(document_version > 0),
  user_id TEXT NOT NULL,
  assignment_id TEXT, -- NULL for self-study; populated in Stage 5
  mode TEXT NOT NULL CHECK(mode IN ('practice', 'exam')),
  status TEXT NOT NULL CHECK(status IN ('in_progress', 'submitted', 'ai_draft', 'graded', 'returned')),
  started_at TEXT NOT NULL,
  submitted_at TEXT,
  duration_sec INTEGER CHECK(duration_sec >= 0),
  auto_score REAL NOT NULL DEFAULT 0,
  manual_score REAL NOT NULL DEFAULT 0,
  final_score REAL NOT NULL DEFAULT 0,
  max_score REAL NOT NULL DEFAULT 0,
  answers_json TEXT NOT NULL DEFAULT '{}',
  overall_feedback TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX quiz_attempts_user_doc ON quiz_attempts(user_id, document_id, started_at DESC);
CREATE INDEX quiz_attempts_user_time ON quiz_attempts(user_id, submitted_at DESC);
CREATE INDEX quiz_attempts_assignment ON quiz_attempts(assignment_id, status) WHERE assignment_id IS NOT NULL;

CREATE TABLE quiz_attempt_items (
  attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL,
  topic TEXT,
  difficulty TEXT CHECK(difficulty IN ('easy', 'medium', 'hard')),
  response_json TEXT NOT NULL DEFAULT 'null',
  is_correct INTEGER CHECK(is_correct IN (0, 1)), -- NULL while pending manual/AI grading
  points_awarded REAL NOT NULL DEFAULT 0,
  max_points REAL NOT NULL DEFAULT 0,
  graded_by TEXT NOT NULL DEFAULT 'pending' CHECK(graded_by IN ('pending', 'auto', 'self', 'mcp_ai_draft', 'teacher')),
  feedback TEXT,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
) STRICT;
CREATE INDEX attempt_items_mistakes ON quiz_attempt_items(user_id, is_correct, answered_at DESC);
CREATE INDEX attempt_items_topic ON quiz_attempt_items(user_id, topic, answered_at DESC);
```

#### Stage 4 — `0007_billing_subscriptions.sql`
```sql
CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('stripe', 'paddle', 'polar')),
  provider_customer_id TEXT NOT NULL,
  provider_sub_id TEXT UNIQUE,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('free', 'demon', 'centre')),
  billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly', 'annual', 'semester_pass')),
  status TEXT NOT NULL CHECK(status IN ('active', 'trialing', 'past_due', 'canceled', 'expired')),
  seat_limit INTEGER NOT NULL DEFAULT 1 CHECK(seat_limit >= 1),
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_period_end IN (0, 1)),
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE billing_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL
) STRICT;
```

#### Stage 5 — `0008_tuition_centres_lms.sql`
```sql
CREATE TABLE classes (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  subject TEXT,
  join_code TEXT NOT NULL UNIQUE,
  archived_at TEXT,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX classes_workspace ON classes(workspace_id, archived_at);

CREATE TABLE class_enrollments (
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('teacher', 'student')),
  student_code TEXT,
  enrolled_at TEXT NOT NULL,
  PRIMARY KEY (class_id, user_id)
) STRICT;
CREATE INDEX class_enrollments_user ON class_enrollments(user_id, class_id);

CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
  document_version INTEGER NOT NULL CHECK(document_version > 0),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
  instructions TEXT,
  opens_at TEXT,
  due_at TEXT,
  time_limit_sec INTEGER CHECK(time_limit_sec > 0),
  max_attempts INTEGER NOT NULL DEFAULT 1 CHECK(max_attempts >= 1),
  grading_mode TEXT NOT NULL DEFAULT 'hybrid' CHECK(grading_mode IN ('auto', 'manual', 'hybrid')),
  show_results_policy TEXT NOT NULL DEFAULT 'manual_release' CHECK(show_results_policy IN ('immediate', 'after_due', 'manual_release')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX assignments_class_due ON assignments(class_id, due_at DESC);

CREATE TABLE grade_audit_log (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id TEXT,
  actor_user_id TEXT NOT NULL,
  actor_source TEXT NOT NULL CHECK(actor_source IN ('web', 'mcp', 'auto')),
  previous_score REAL,
  new_score REAL NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX grade_audit_attempt ON grade_audit_log(attempt_id, created_at DESC);
```

---

## 6. Structured Quiz JSON Specification (`quiz-v1`)

Validated strictly with Zod in `packages/contracts/src/quiz.ts`.

### Tier 1 Question Types (Launch v1 — 9 Types + `stimulus_group`)
1. **`mcq_single`** — Single choice (`options[]`, `shuffle?`, per-option `explanation?`). Auto-graded ($0).
2. **`mcq_multi`** — Multi-select (`options[]`, `scoring: 'all_or_nothing' | 'partial'`). Auto-graded ($0).
3. **`true_false`** — Boolean (`allowNotGiven?: boolean` for reading comprehension). Auto-graded ($0).
4. **`fill_blank`** — Inline template (`"The {{b1}} is the powerhouse of the {{b2}}."`) with per-blank `mode: 'text' | 'select'` (`wordBank?` / `options?`). Auto-graded ($0).
5. **`short_answer`** — Short text (`acceptedAnswers[]`, `caseSensitive?`, `trim?`, `regex?`, or `grading: 'manual'`). Auto ($0) or manual.
6. **`numeric`** — Number (`value`, `tolerance?`, `toleranceType?: 'abs' | 'percent'`, `unit?`, `allowFractions?: boolean`). Auto-graded ($0).
7. **`matching`** — Left/right pairs (`left[]`, `right[]` with optional distractors, `pairs: Record<leftId, rightId>`). Auto-graded ($0).
8. **`ordering`** — Reorderable sequence (`items[]`, `correctOrder: string[]`). Auto-graded ($0).
9. **`free_response`** — Multi-line open answer (`placeholder?`, `maxLength?`, `solution: { modelAnswer, rubric: [{ criterion, points }], keywords? }`). Self-graded in Practice mode; **1-Click Claude/ChatGPT MCP grading**, Teacher grading, or optional low-cost in-app AI grading in Exam/Review mode.

### Structural Wrapper: `stimulus_group`
Groups multi-part exam questions (`Q1(a), Q1(b), Q1(c)`) under one shared reading passage, math scenario, diagram, data table, or code snippet.

### Anti-Cheat `solution` Isolation
Every question keeps its grading truth inside a single `solution` object. Serving a quiz in `exam` mode strips `solution` recursively (`stripQuizSolutions(quiz)`) on the Worker before bytes leave the edge.

### Tier 2 Question Types (Post-v1 / Stage 5 Specialties)
`math_expression`, `categorize`, `image_label` / `hotspot`, `handwriting_upload` (photo/canvas math working), `code_response`, `listening`.

---

## 7. Grading Flows, 1-Click Claude/ChatGPT Deep Links & Remote MCP

### Three-Layer Grading Strategy (Fast, Cheap, Flexible)
1. **Deterministic Edge Grading ($0, <10ms):** 8 of 9 Tier-1 types are graded automatically on our Worker immediately upon submission.
2. **1-Click "Grade & Review in Claude / ChatGPT" via Prefill Deep Link + MCP ($0 API cost to us):**
   - Third-party apps cannot silently invoke a user's consumer Claude Pro / ChatGPT Plus subscription in the background.
   - Instead, the quiz results screen offers one-click buttons that open a prefilled chat URL referencing only the short `attemptId`:
     - **Claude:** `https://claude.ai/new?q=Use+HTML+Daemon+MCP+to+fetch+attempt+att_8f92a1,+grade+my+open-ended+answers+against+the+rubric,+save+feedback,+and+coach+me+on+my+mistakes.`
     - **ChatGPT:** `https://chatgpt.com/?q=Use+HTML+Daemon+MCP+to+fetch+attempt+att_8f92a1,+grade+my+open-ended+answers+against+the+rubric,+save+feedback,+and+coach+me+on+my+mistakes.`
     - **Fallback:** "Copy prompt" button for Gemini or any other LLM.
   - User presses **Enter** → their LLM calls our Remote MCP `get_attempt_detail(attemptId)` → grades `free_response` against the rubric → calls `save_attempt_feedback` → Bonsai results view updates automatically on focus/poll!
3. **Optional In-App Native AI Grading (Future Demon / Tuition Centre perk):**
   - For teachers/students wanting zero-tab grading of `free_response`, a fast API model (Gemini Flash / Haiku / mini) costs ~$0.001/submission (~10¢ per 100 quizzes), easily fitting inside paid margins.

### Remote MCP Server (`/mcp` — Streamable HTTP + Better Auth OAuth 2.1)

#### Stage 3 Tools (Students & Creators)
- `list_documents` / `search_documents`
- `get_document`
- `create_quiz` / `patch_quiz`
- `upload_html` / `replace_html`
- `rename_document` / `delete_document`
- `list_attempts` / `get_attempt_detail`
- `save_attempt_feedback` *(for self-study `free_response` grading & coaching notes on the user's own attempt; never allowed on teacher-assigned exams!)*
- `get_growth_summary` *(compact ~1–2 KB SQL-aggregated score trajectory, topic mastery %, deltas, weak topics)*
- `get_missed_questions` *(targeted drill generator input)*

#### Stage 5 Tools (Teachers & Tuition Centres)
- `list_ungraded_submissions`
- `grade_submission` / `update_marks` *(writes `status = 'ai_draft'` by default, logged in `grade_audit_log`, with `If-Match` version check)*
- `get_class_growth`
- `assign_quiz`

#### MCP Resources & Security Guardrails
- Resource `hd://schemas/quiz-v1`: exposes Tier-1 JSON Schema & concise examples so any connected LLM generates valid quizzes without a local skill.
- **Strict RBAC:** Students can only mutate their own self-study attempts, never teacher-assigned submissions.
- **Prompt-injection defense:** Student `free_response` text returned by `get_attempt_detail` is explicitly wrapped as untrusted data separate from rubric instructions.

### Public User CLI & Shareable Agent Skill (`skills/html-daemon`)
Distributable public skill (downloadable from **Account → Integrations**):
- Auth via `hd login` (browser PKCE/token flow) or `HTML_DAEMON_API_KEY` stored in `~/.config/html-daemon/credentials.json` (`0600`).
- Commands: `validate-quiz`, `upload-quiz`, `patch-quiz`, `upload-html`, `replace`, `list`, `get`, `rename`, `delete`, `attempts`, `growth`.

---

## 8. Monetization, Tier Limits & Billing (`Free` vs. `Demon`)

### Pricing (Student-Calibrated, ~90% Gross Margin on Cloudflare)
- **Free ($0):** 20 docs/quizzes, 1 MiB HTML, 25 MiB storage, **Remote MCP + 1-Click Claude/ChatGPT Deep Links + Public CLI Skill included**, 3 cloud-synced docs (128 KiB state), Practice mode, 1 API key.
- **Demon ($3.99/mo · $24–$29/yr hero · optional $9.99 4-month Semester Pass):** Unlimited docs/quizzes (soft cap 2,000), 10 MiB HTML, 5 GiB R2 storage, unlimited automatic cloud sync (1 MiB state), **Mistake Bank & "Retry Missed Questions"**, **Topic Mastery + MCP Growth Tools**, **Exam Simulation Mode + PDF export**, 30-version history & restore, passcode/expiring share links, 10 API keys.
- **Centre / Tuition (Stage 5):** Seat-based org workspaces, classes, version-pinned assignments, anti-cheat exam timers, grading queue, gradebook exports.

### Payment Provider: **Stripe** (Behind a `BillingProvider` Adapter)
- Lower fixed fee ($0.30 vs $0.50 MoRs) preserves margin on $3.99 monthly & $9.99 semester passes (~4.5% on $24/yr annual).
- Native one-time Semester Passes + recurring Billing + Customer Portal + B2B PDF invoices & local rails (**PayNow, GrabPay, FPX, SEPA**) for future tuition centres.
- Workers read cached `WorkspaceEntitlements` from D1/KV—never call Stripe on hot request paths.

---

## 9. Five-Stage Completion Plan & Exit Gates

| Stage | Focus | Key Migrations & Artifacts | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Stage 1** | **Scale, R2, Schema & `packages/core`** | R2 `CONTENT_BUCKET`, `0004_workspaces_r2_versions.sql`, `packages/core/`, dual-read/R2-write + `scripts/backfill-r2.mjs`, Cache API, D1 Read Replication | `npm run check` passes 100%; R2 + version history + FTS5 verified in local & staging |
| **Stage 2** | **Auth, Workspaces & Cloud Sync** | KV `AUTH_KV`, Better Auth (`organization`, `apiKey`, `@better-auth/mcp`, `jwt`), `0005_auth_members_apikeys.sql`, host-only cookies, Ed25519 Viewer JWTs, async hydration + jitter | Multi-user isolation tests pass; zero cookie leakage to content origin; legacy `#s=` claim works |
| **Stage 3** | **Quiz JSON v1, Player, MCP & 1-Click Grading** | Zod `quiz-v1`, `0006_quiz_attempts_analytics.sql`, React Quiz Player (9 Tier-1 types + `stimulus_group`), deterministic grader, 1-click Claude/ChatGPT prefill links, Remote `/mcp`, Public CLI skill | E2E create quiz via MCP/CLI → take in browser → auto-grade + MCP `save_attempt_feedback` + Mistake Bank + `get_growth_summary` |
| **Stage 4** | **Monetization (`Free` vs. `Demon`)** | `0007_billing_subscriptions.sql`, Stripe Checkout/Portal/Webhooks, KV entitlements, quota middleware, Version Restore & Pricing UI | Stripe webhook idempotency tests (sub, annual, semester pass, cancel) + quota enforcement tests pass |
| **Stage 5** | **Teachers & Tuition Centres (LMS)** | `0008_tuition_centres_lms.sql`, org workspaces, Classes & join codes, version-pinned Assignments, Durable Objects timed exams, Queues, Teacher grading queue & MCP tools, revisit wildcard sandbox domain | End-to-end teacher assign → timed student exam → locked submit → `ai_draft` review → grade release & audit log |

---

## 10. Future Backlog (Post-MCP Launch)

- **Official Agent Connector Directory Submissions (ChatGPT, Claude, Gemini):**
  - Once Stage 3 Remote MCP (`/mcp` + OAuth 2.1) is live and battle-tested, submit Bonsai to the official connector/app directories for **OpenAI (ChatGPT)**, **Anthropic (Claude)**, and **Google (Gemini)** so users can connect in 1 click without enabling Developer Mode or seeing "unverified custom connector" warnings.
  - Prepare required verification assets: privacy policy, terms of service, tool descriptions & safety review notes, OAuth review test account, and logo/branding.
