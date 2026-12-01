# HTML Daemon — Rebuild & Scaling Blueprint (`rebuild.md`)

This document is the single source of truth for evolving **HTML Daemon** from an unauthenticated, single-bucket D1 HTML library into a fast, scalable, multi-tenant **study, quiz, and interactive document platform**—ready for **Free vs. Demon** paid tiers now and **Teachers / Tuition Centres** in a future release.

---

## 1. Product Vision & Core Positioning

HTML Daemon serves two complementary document formats inside one unified library:

1. **Structured Quiz JSON (`kind: "quiz"`, `quiz-v1`)** — Rendered by our first-party React Quiz Player (responsive, dark-mode, KaTeX math, timers, print-to-PDF).
   - **~85% fewer LLM output tokens** than generating raw HTML/CSS/JS quizzes (faster generation, far less ChatGPT/Claude usage burn, surgical question edits).
   - **Closed-loop AI Tutor via Remote MCP:** Unlike stateless Claude Artifacts or ChatGPT Canvas, HTML Daemon stores structured attempt history, topic mastery, and missed questions—so Claude/ChatGPT can read a student's weak spots and generate targeted drills.
   - **Zero sandbox friction & anti-cheat ready:** Runs on the trusted app origin (sanitized Markdown + KaTeX, no untrusted scripts) and strips answer keys server-side before serving formal exams.
2. **Standalone Interactive HTML (`kind: "html"`)** — Arbitrary self-contained HTML/CSS/JS documents stored in R2 and served in a sandboxed viewer with automatic cloud sync (`/__hd/storage.js`). Remains the power-user escape hatch for custom simulations, visualizers, dashboards, and mini-apps.

**Growth engine:** Generous Free tier + instant Remote MCP / CLI Skill drives student & self-learner adoption → affordable **Demon** tier converts serious exam preppers → **Tuition Centres & Teachers** (Phase 5) monetize B2B seat & classroom workflows on the exact same foundation.

---

## 2. Current Codebase Audit & What Changes

### What we keep (strong existing seams)
- **Cloudflare Workers + React 19 + Vite + TanStack Query + Tailwind v4 + D1** — globally fast, ~$0.05–$0.15/mo COGS per active user.
- **Two-Worker separation** (`apps/management` vs `apps/content`) — clean trust boundary between APIs/auth and untrusted HTML execution.
- **Optimistic concurrency (`If-Match` / `version`)** across documents and state records.
- **Existing account-sync schema hooks** in `migrations/0002_document_states.sql` (`owner_id`, partial unique index `document_states_owner`) and `packages/storage/src/index.ts` (`StateAccess`, `claimDocumentState()`).
- **Existing hostname ID parser** in `apps/content/src/index.ts` (ready for per-document subdomains when needed).

### Bottlenecks & gaps we are fixing
| Area | Current State | Rebuild Target |
| :--- | :--- | :--- |
| **Blob Storage** | Full HTML stored in D1 `documents.html` (10 GB hard DB cap) | Move HTML & Quiz JSON payloads to **Cloudflare R2** (immutable per version, $0 egress, unlimited scale). Keep D1 strictly for relational data. |
| **Read Latency** | Single D1 primary, `no-store` on HTML reads | Enable **D1 Read Replication** (Sessions API) + **Cloudflare Cache API** for immutable `(docId, version)` R2 objects. |
| **Sync Hydration** | Synchronous `XMLHttpRequest` blocks page parse in `apps/content/client/sync.ts`; synchronized 30s intervals | Remove sync XHR (inline initial state or clean async hydration) and add **±20% timer jitter** to prevent classroom thundering herds. |
| **Search** | `instr(lower(title), lower(?)) > 0` full scan | Partition every query by `workspace_id` + add SQLite **FTS5** virtual table. |
| **Business Logic** | Inline inside route handlers in `apps/management/src/index.ts` | Extract into shared **`packages/core/`** domain services called identically by REST API, Remote MCP, and CLI/Webhooks. |
| **Auth & Isolation** | None (shared open bucket on `111416.xyz`) | **Better Auth** (D1 + KV), workspace-scoped RBAC, host-only cookies on `admin.`/`app.`, scoped Viewer JWTs for `apps/content`. |

---

## 3. Target System Architecture

```mermaid
flowchart TB
  subgraph Clients["Clients & Integrations"]
    WebApp["Web App + First-Party Quiz Player\napp.111416.xyz (React 19 + TanStack Query)"]
    HtmlViewer["Sandboxed HTML Viewer\n111416.xyz/d/:id\n(Future: {id}.content-domain)"]
    McpClients["ChatGPT / Claude.ai / Claude Desktop\nRemote MCP (OAuth 2.1)"]
    CliSkill["Claude Code / Codex / Antigravity / CLI\nPublic Skill (Bearer hd_live_...)"]
  end

  subgraph Edge["Cloudflare Workers Edge"]
    MgmtWorker["Management Worker (apps/management)\nREST API · Better Auth · Remote /mcp · Billing Webhooks"]
    ContentWorker["Content Worker (apps/content)\nScoped Token Verify · R2 Stream · Edge Cache · State API"]
    ExamDO["Durable Objects (Phase 5)\nLive Exam Clocks & Roster State"]
    Queues["Cloudflare Queues (Phase 5)\nAsync Grading, Notifications, Backfills"]
  end

  subgraph Core["Shared Monorepo Packages"]
    PkgContracts["packages/contracts\nZod Schemas (quiz-v1, API, HTTP)"]
    PkgCore["packages/core\nAuthz · Entitlements · Docs · Quiz Grader · Analytics"]
    PkgStorage["packages/storage\nD1 Queries · R2 Object Store · KV Cache"]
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

This guarantees zero drift between Web UI, CLI Skill, and Remote MCP.

---

## 4. Security & Origin Isolation Guardrails

We are **deferring** a separate wildcard sandbox domain (`https://{docId}.second-domain.xyz`) until public untrusted HTML signups or formal tuition-centre HTML exams. To keep this deferral safe and ensure a painless future switch, enforce these **3 non-negotiable guardrails** from Phase 2 onward:

1. **Strict host-only auth cookies (never `Domain=.111416.xyz`):**
   - Better Auth session cookies are set exclusively on `admin.111416.xyz` (or `app.111416.xyz`) with `HttpOnly; Secure; SameSite=Lax` and **no `Domain` attribute**.
   - Untrusted HTML on `111416.xyz/d/:id` never receives management session cookies.
2. **Document-scoped Viewer Capability Tokens (Ed25519 JWT):**
   - Management mints short-lived (15–60 min) JWTs scoped to `{ sub, workspaceId, docId, version, mode, canWriteState }`.
   - `apps/content` verifies the token locally with the public key (zero DB round-trip). Even malicious HTML can only touch its own state record, never the user's account or other documents.
3. **Cloud-first state + config-driven `CONTENT_BASE_URL`:**
   - Signed-in users sync state to D1/R2 automatically, so flipping raw HTML to `{id}.second-domain.xyz` later will **not** cause signed-in users to lose saved state when browser `localStorage` origins change.
   - Keep `111416.xyz/d/:id` as a permanent shareable entry URL that can later redirect to the isolated domain.

For **`kind: "quiz"`**, all prompts, choices, and explanations are rendered by our first-party React renderer using sanitized Markdown + KaTeX + sanitized SVG—**raw `<script>` / arbitrary HTML is never executed**, so quizzes run safely on the main app origin with zero sandbox friction.

---

## 5. Data Model & Storage Layout (D1 + R2)

Every user gets a `personal` workspace on signup. Later, a tuition centre is simply an `organization` workspace with member roles—**zero schema rewrites required**.

```mermaid
erDiagram
  users ||--o{ workspace_members : joins
  workspaces ||--o{ workspace_members : has
  workspaces ||--o| subscriptions : billed_via
  workspaces ||--o{ folders : organizes
  workspaces ||--o{ documents : owns
  documents ||--o{ document_versions : snapshots
  documents ||--o{ document_states : html_cloud_sync
  documents ||--o{ quiz_attempts : tracks
  quiz_attempts ||--o{ quiz_attempt_items : records
  workspaces ||--o{ classes : manages
  classes ||--o{ class_enrollments : enrolls
  classes ||--o{ assignments : schedules
  document_versions ||--o{ assignments : pins
  assignments ||--o{ submissions : collects
  submissions ||--o{ grade_audit_log : audits
```

### R2 Object Key Conventions (Immutable & Edge-Cacheable)
- HTML document body: `w/{workspaceId}/d/{documentId}/v{version}.html`
- Quiz JSON (full, including solutions): `w/{workspaceId}/d/{documentId}/v{version}.quiz.json`
- Quiz JSON (student-safe projection, solutions stripped): `w/{workspaceId}/d/{documentId}/v{version}.quiz.public.json` *(or stripped on read & cached at edge)*
- Large state snapshots / attachments (future): `w/{workspaceId}/s/{stateId}/v{version}.json`

### D1 Schema Evolution by Phase

#### Phase 1 — Storage, Workspaces & Dual Document Kind
- **`workspaces`**: `id`, `type ('personal'|'organization')`, `name`, `slug`, `plan_tier ('free'|'demon'|'centre')`, `created_at`, `updated_at`
- **`folders`**: `id`, `workspace_id`, `name`, `parent_id`, `created_at`, `updated_at`
- **`documents` (evolved)**:
  - Keep existing columns (`id`, `title`, `filename`, `size_bytes`, `content_sha256`, `version`, `created_at`, `updated_at`)
  - Add: `workspace_id`, `owner_id`, `kind ('html'|'quiz') DEFAULT 'html'`, `schema_version INTEGER`, `r2_key TEXT`, `visibility ('private'|'unlisted'|'workspace'|'assigned') DEFAULT 'private'`, `passcode_hash TEXT`, `expires_at TEXT`, `folder_id TEXT`, `tags_json TEXT DEFAULT '[]'`, `question_count INTEGER`, `subject TEXT`
  - Make `html` nullable during migration, backfill to R2, then stop storing new blobs in D1.
  - Replace covering index with workspace-scoped composite index: `(workspace_id, created_at DESC, id DESC)`.
- **`document_versions`**:
  - `id`, `document_id`, `version`, `kind`, `r2_key`, `size_bytes`, `content_sha256`, `created_by`, `change_summary`, `created_at`
  - Unique on `(document_id, version)`. Enables Demon 30-version rollback AND Phase 5 version-pinned assignments!
- **`documents_fts`**: SQLite FTS5 virtual table indexing `title`, `subject`, `tags_json`, `filename` (kept in sync via triggers or storage layer).

#### Phase 2 — Better Auth & Multi-Tenant Access
- Better Auth managed tables (`user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`, `apikey`, plus MCP OAuth client/token tables from `@better-auth/mcp`).
- Map `workspaces` directly to Better Auth personal/organization entities (or use `organization` + personal workspace ID convention so there is a single source of truth).
- Backfill all existing legacy `documents` to the founder's personal workspace before enforcing auth.
- Wire `document_states.owner_id` for logged-in account sync and expose `claimDocumentState()` for legacy `#s=<token>` links.

#### Phase 3 — Quiz Attempts & Growth Analytics
- **`quiz_attempts`**:
  - `id`, `workspace_id`, `document_id`, `document_version`, `user_id`, `assignment_id (NULL for self-study)`, `mode ('practice'|'exam')`, `status ('in_progress'|'submitted'|'graded')`, `started_at`, `submitted_at`, `duration_sec`, `auto_score`, `manual_score`, `final_score`, `max_score`, `answers_json` (or `answers_r2_key` if large), `version`
  - Indexes: `(user_id, document_id, started_at DESC)` and `(user_id, submitted_at DESC)`.
- **`quiz_attempt_items`** *(denormalized per-question rows for instant SQL analytics & Mistake Bank)*:
  - `attempt_id`, `user_id`, `document_id`, `question_id`, `question_type`, `topic`, `difficulty`, `is_correct (0|1|NULL)`, `points_awarded`, `max_points`, `graded_by ('auto'|'self'|'teacher'|'ai_draft')`, `feedback`, `answered_at`
  - Indexes: `(user_id, is_correct, answered_at DESC)` (Mistake Bank), `(user_id, topic, answered_at DESC)` (Topic Mastery & MCP `get_growth_summary`).

#### Phase 4 — Billing & Entitlements
- **`subscriptions`**: `id`, `workspace_id`, `provider ('stripe'|'paddle'|'polar')`, `provider_customer_id`, `provider_sub_id`, `plan_tier`, `billing_cycle ('monthly'|'annual'|'semester_pass')`, `status ('active'|'trialing'|'past_due'|'canceled'|'expired')`, `seat_limit`, `current_period_end`, `cancel_at_period_end`, `updated_at`
- **`billing_webhook_events`**: `event_id PRIMARY KEY`, `provider`, `event_type`, `processed_at` (strict webhook idempotency).

#### Phase 5 — Teachers & Tuition Centres (LMS Lite)
- **`classes`**: `id`, `workspace_id`, `name`, `subject`, `join_code UNIQUE`, `archived_at`, `created_at`
- **`class_enrollments`**: `class_id`, `user_id`, `role ('teacher'|'student')`, `student_code`, `enrolled_at`
- **`assignments`**: `id`, `workspace_id`, `class_id`, `document_id`, `document_version`, `title`, `instructions`, `opens_at`, `due_at`, `time_limit_sec`, `max_attempts`, `grading_mode ('auto'|'manual'|'hybrid')`, `show_results_policy ('immediate'|'after_due'|'manual_release')`, `created_by`, `created_at`
- **`submissions`**: extends/links to `quiz_attempts` (`assignment_id NOT NULL`, `grading_status ('ungraded'|'ai_draft'|'graded'|'returned')`, `locked_at`, `released_at`).
- **`grade_audit_log`**: `id`, `submission_id`, `question_id`, `actor_user_id`, `actor_source ('web'|'mcp'|'auto')`, `previous_score`, `new_score`, `reason`, `created_at`.

---

## 6. Structured Quiz JSON Specification (`quiz-v1`)

Validated strictly with Zod in `packages/contracts/src/quiz.ts`.

### Tier 1 Question Types (Launch v1 — 9 Types + `stimulus_group`)
1. **`mcq_single`** — Single choice (`options[]`, `shuffle?`, per-option `explanation?`). Auto-graded.
2. **`mcq_multi`** — Multi-select (`options[]`, `scoring: 'all_or_nothing' | 'partial'`). Auto-graded.
3. **`true_false`** — Boolean (`allowNotGiven?: boolean` for reading comprehension). Auto-graded.
4. **`fill_blank`** — Inline template (`"The {{b1}} is the powerhouse of the {{b2}}."`) with per-blank `mode: 'text' | 'select'` (`wordBank?` / `options?`). Auto-graded.
5. **`short_answer`** — Short text (`acceptedAnswers[]`, `caseSensitive?`, `trim?`, `regex?`, or `grading: 'manual'`). Auto or manual.
6. **`numeric`** — Numeric value (`value`, `tolerance?`, `toleranceType?: 'abs' | 'percent'`, `unit?`, `allowFractions?: boolean`). Auto-graded.
7. **`matching`** — Left/right pairs (`left[]`, `right[]` with optional distractors, `pairs: Record<leftId, rightId>`). Auto-graded (supports partial credit).
8. **`ordering`** — Reorderable sequence (`items[]`, `correctOrder: string[]`). Auto-graded.
9. **`free_response`** — Multi-line open answer (`placeholder?`, `maxLength?`, `solution: { modelAnswer, rubric: [{ criterion, points }], keywords? }`). Self-graded in Practice mode; Teacher/AI-draft graded in Exam mode.

### Structural Wrapper: `stimulus_group`
Groups multi-part exam questions (`Q1(a), Q1(b), Q1(c)`) under one shared reading passage, math scenario, diagram, data table, or code snippet (`stimulus: RichContent`, `questions: QuizQuestion[]`).

### Shared Rich Content & Anti-Cheat `solution` Contract
- Every `prompt`, `stimulus`, `option.text`, `hint`, and `explanation` accepts **Markdown + KaTeX (`$...$`, `$$...$$`) + fenced code blocks + R2 images / sanitized inline SVG**.
- **Single-field anti-cheat stripping:** Every question stores its answer key, rubric, and explanation inside a top-level `solution` property. Serving a quiz in `exam` mode strips `solution` recursively in one pure function (`stripQuizSolutions(quiz)`), guaranteeing answers never reach the student browser.

### Minimal `quiz-v1` Example
```json
{
  "schemaVersion": 1,
  "title": "Kinematics & Forces Check-In",
  "subject": "Physics",
  "tags": ["kinematics", "newtons-laws"],
  "settings": {
    "defaultMode": "practice",
    "shuffleQuestions": false,
    "timeLimitSec": 1200
  },
  "items": [
    {
      "id": "q1",
      "type": "mcq_single",
      "topic": "Newton's Second Law",
      "difficulty": "easy",
      "points": 2,
      "prompt": "A $4\\,\\text{kg}$ block accelerates at $3\\,\\text{m/s}^2$. What is the net force?",
      "options": [
        { "id": "a", "text": "$7\\,\\text{N}$" },
        { "id": "b", "text": "$12\\,\\text{N}$" },
        { "id": "c", "text": "$0.75\\,\\text{N}$" }
      ],
      "hint": "Use $F = ma$.",
      "solution": {
        "correctOptionId": "b",
        "explanation": "$F = ma = 4 \\times 3 = 12\\,\\text{N}$."
      }
    },
    {
      "id": "g1",
      "type": "stimulus_group",
      "title": "Section B — Projectile Launch",
      "stimulus": "A ball is launched horizontally from a $20\\,\\text{m}$ cliff at $15\\,\\text{m/s}$. Take $g = 9.81\\,\\text{m/s}^2$.",
      "questions": [
        {
          "id": "g1a",
          "type": "numeric",
          "topic": "Projectile Motion",
          "difficulty": "medium",
          "points": 3,
          "prompt": "Calculate the time of flight in seconds (to 2 d.p.).",
          "unit": "s",
          "solution": {
            "value": 2.02,
            "tolerance": 0.02,
            "toleranceType": "abs",
            "explanation": "$t = \\sqrt{2h/g} = \\sqrt{40/9.81} \\approx 2.02\\,\\text{s}$."
          }
        },
        {
          "id": "g1b",
          "type": "free_response",
          "topic": "Projectile Motion",
          "difficulty": "hard",
          "points": 3,
          "prompt": "Explain qualitatively how air resistance changes the landing distance and impact angle.",
          "solution": {
            "modelAnswer": "Air resistance opposes both horizontal and vertical motion, reducing horizontal velocity continuously and shortening range while making the trajectory steeper near impact.",
            "rubric": [
              { "criterion": "States horizontal range decreases due to horizontal drag", "points": 2 },
              { "criterion": "States impact angle becomes steeper", "points": 1 }
            ]
          }
        }
      ]
    }
  ]
}
```

### Tier 2 Question Types (Post-v1 / Phase 5 Specialties)
`math_expression` (symbolic algebraic equivalence), `categorize` (buckets/matrix), `image_label` / `hotspot`, `handwriting_upload` (photo/canvas working for math tuition), `code_response`, and `listening` (replay-capped audio).

---

## 7. Authentication, Remote MCP & Public User Skill

### Auth Stack: Better Auth on Cloudflare Workers + D1 + KV
- **Why Better Auth:** Runs natively in `workerd`, stores 100% of data in D1 with KV session caching (<10ms edge reads), has **zero per-MAU cost** (critical when tuition centres bring hundreds of free student accounts), and ships built-in plugins for:
  - Email/Password + Google OAuth + Magic Link
  - **`organization`** (Tuition Centres, roles: `owner | admin | teacher | student`)
  - **`apiKey`** (Personal Access Tokens `hd_live_...` for CLI/Skill)
  - **`@better-auth/mcp` + `jwt` + `@better-auth/cimd`** (OAuth 2.1 Authorization Server for Remote MCP!)

### Remote MCP Server (`https://admin.111416.xyz/mcp` or `https://mcp.111416.xyz/mcp`)
Enables **ChatGPT, Claude.ai, Claude Desktop, Cursor, and mobile chat users** to connect with one URL + OAuth login popup (no terminal or API keys needed).

#### Student & Creator MCP Tools (Phase 3)
| Tool | Purpose |
| :--- | :--- |
| `list_documents` / `search_documents` | Browse/filter library by `kind`, `subject`, `folder`, `query` |
| `get_document` | Fetch metadata + Quiz JSON or HTML for inspection/editing |
| `create_quiz` | Validate `quiz-v1` JSON via Zod, upload to R2/D1, return live `viewUrl` |
| `patch_quiz` | Add, update, or remove specific questions by `id` (surgical low-token edits) |
| `upload_html` / `replace_html` | Upload or update standalone HTML documents |
| `rename_document` / `delete_document` | Library management |
| `list_attempts` / `get_attempt_detail` | Retrieve student's own attempt history or inspect specific answers |
| `get_growth_summary` | Return compact (~1–2 KB) SQL-aggregated trajectory: score trend, per-topic accuracy & delta, top recurring weak topics |
| `get_missed_questions` | Return recently missed questions (filtered by subject/topic) so the agent can generate targeted remedial drills |

#### Teacher & Tuition Centre MCP Tools (Phase 5)
| Tool | Purpose |
| :--- | :--- |
| `list_ungraded_submissions` | Fetch submissions awaiting open-ended grading for a teacher's class/assignment |
| `grade_submission` / `update_marks` | Score `free_response` items against rubric + write constructive feedback |
| `get_class_growth` | Compact class-level mastery matrix, most-missed questions, and at-risk student flags |
| `assign_quiz` | Create a version-pinned assignment for a class with due date & timer |

#### MCP Resources
- `hd://schemas/quiz-v1` — Live JSON Schema & concise examples so any connected LLM generates valid Tier-1 quizzes without needing a local skill.

#### MCP Security & Grading Guardrails
1. **Strict RBAC on every tool:** Students can never invoke teacher grading tools or read another user's attempts.
2. **Deterministic objective grading:** Objective question types are always graded by Worker code, never the LLM.
3. **Prompt-injection defense:** Student `free_response` text returned to MCP is explicitly wrapped/delimited as untrusted student input alongside the rubric.
4. **Draft-by-default marks:** MCP `grade_submission` writes `grading_status = 'ai_draft'` on formal exams (one-click teacher review/publish in UI) and records every change in `grade_audit_log` with optimistic `If-Match` version checks.

### Public User CLI & Shareable Agent Skill
Upgrade `skills/html-daemon/` into a distributable public skill (installable via GitHub or downloaded from **Account → Integrations**):
- **Auth:** `hd login` (browser PKCE/token flow) or `HTML_DAEMON_API_KEY` stored in `~/.config/html-daemon/credentials.json` (`0600` permissions).
- **Commands:** `validate-quiz`, `upload-quiz`, `patch-quiz`, `upload-html`, `replace`, `list`, `get`, `rename`, `delete`, `attempts`, `growth`.
- **Bundled reference:** Compact `quiz-v1` schema guide for Claude Code / Codex / Antigravity.

---

## 8. Paid Tiers, Pricing & Billing Provider

### Student-Calibrated Pricing: **Free** vs. **Demon**
Cloudflare COGS is ~$0.05–$0.15/mo per active user, letting us price for student impulse conversion while maintaining ~90% margins:

- **Free ($0)**
  - Up to **20 saved documents / quizzes**
  - **1 MiB** max HTML size · **25 MiB** total storage
  - **Remote MCP + Public CLI Skill included** (primary viral acquisition channel!)
  - Up to **3 cloud-synced documents** (128 KiB state each)
  - Full Quiz Player (Practice mode, basic score & answer review)
  - 1 active API key
- **Demon** — **$3.99/mo** · **$24–$29/yr** *(hero plan, ~$2/mo)* · Optional **$9.99 one-time 4-month Semester / Exam Pass** *(zero subscription fatigue!)*
  - **Unlimited** documents & quizzes *(soft fair-use cap: 2,000)*
  - **10 MiB** max HTML size · **5 GiB** total R2 storage
  - **Unlimited automatic cross-device cloud sync** (1 MiB state each)
  - **Mistake Bank & "Retry Only Missed Questions"** across subjects/folders
  - **Topic Mastery Dashboard + MCP Growth & Weak-Spot Tools** (`get_growth_summary`, `get_missed_questions`)
  - **Exam Simulation Mode** (strict countdown timer, hidden answers until submit, clean PDF worksheet export)
  - **30-version history & 1-click rollback**
  - **Passcode-protected & expiring share links**
  - Up to **10 scoped API keys**

*(Phase 5 **Centre / Tuition** tier plugs into the same system later at e.g. $39–$99/mo + teacher seat packs, unlocking `organization` workspaces, classes, version-pinned assignments, anti-cheat exam locks, teacher grading queue, and gradebook exports.)*

### Entitlements Architecture (Zero Hardcoded Tier Checks)
```ts
export interface WorkspaceEntitlements {
  planTier: "free" | "demon" | "centre";
  maxDocuments: number;
  maxHtmlBytes: number;
  maxQuizBytes: number;
  maxStorageBytes: number;
  maxSyncedDocuments: number;
  maxStateBytes: number;
  maxVersionHistory: number;
  maxApiKeys: number;
  maxMembers: number;
  features: {
    autoAccountSync: boolean;
    mistakeBank: boolean;
    growthAnalyticsMcp: boolean;
    examSimulationMode: boolean;
    versionRestore: boolean;
    passcodeLinks: boolean;
    classroomAssignments: boolean;
  };
}
```
Workers read cached entitlements from D1/KV—never call the billing provider on hot paths.

### Payment Provider Decision: **Stripe** (with Provider-Agnostic Adapter)
| Factor | Why **Stripe** Wins Here |
| :--- | :--- |
| **Low-ticket student pricing** | 2.9% + **$0.30** beats Paddle/Polar's 5% + **$0.50** heavily on $3.99 monthly and $9.99 semester passes (~4.5% on $24/yr annual). |
| **One-time Semester Passes** | Native Stripe Checkout one-time payments alongside recurring Billing subscriptions + self-serve Customer Portal. |
| **Future Tuition Centres (B2B)** | Best-in-class PDF invoicing, seat proration, bank transfer, and regional rails (**PayNow, GrabPay, FPX, SEPA, Apple/Google Pay**). |
| **Edge compatibility** | Web Crypto HMAC webhook verification runs cleanly in Cloudflare Workers with zero Node-only dependencies. |

*Decoupling note:* All billing writes flow through a thin `BillingProvider` interface into D1 `subscriptions`. If global B2C VAT volume ever justifies a Merchant of Record (e.g., Paddle), swapping or running Paddle for global self-serve requires zero changes to app/entitlement logic.

---

## 9. Zero-Downtime Migration Strategy (Existing Data)

1. **R2 Migration (`documents.html` → R2):**
   - Step 1: Add `CONTENT_BUCKET` R2 binding to both `wrangler.jsonc` files (`staging` + `production`) and add `r2_key` column + `document_versions` table.
   - Step 2: Update writes (`POST`, `PUT`) to store bodies in R2 and populate `r2_key` + `document_versions` (leave `html` empty/null for new writes).
   - Step 3: Update reads (`getContent`) to fetch from R2 when `r2_key` is present, falling back cleanly to legacy D1 `html` column.
   - Step 4: Run a verified idempotent backfill script (`scripts/backfill-r2.mjs`) to migrate existing staging & production rows to R2 and verify SHA-256 parity.
   - Step 5: Once verified at 100%, null out legacy `documents.html` bodies to reclaim D1 storage.
2. **Unauthenticated Bucket → Multi-Tenant Ownership:**
   - Create founder account + personal workspace.
   - Backfill `workspace_id` and `owner_id` on all existing `documents`.
   - Enable auth middleware on `apps/management`; keep legacy `#s=<token>` state links readable and claimable via `claimDocumentState()`.

---

## 10. Phased Implementation Roadmap & Exit Criteria

### Phase 1 — Scale, R2 Storage, Schema & `packages/core` Foundation
- [ ] Provision R2 buckets (`html-daemon-content`, `html-daemon-content-staging`) and bind `CONTENT_BUCKET` in both `apps/*/wrangler.jsonc` files (plus local Miniflare R2 support in `scripts/dev.mjs`).
- [ ] Add D1 migrations: `workspaces`, `folders`, `document_versions`, `documents` upgrades (`workspace_id`, `owner_id`, `kind`, `schema_version`, `r2_key`, `visibility`, `folder_id`, `tags_json`, `subject`, `question_count`), `documents_fts` (FTS5).
- [ ] Extract shared business logic out of `apps/management/src/index.ts` into `packages/core/` with `WorkspaceEntitlements` scaffolding.
- [ ] Dual-read/R2-write implementation + `scripts/backfill-r2.mjs` + Cloudflare Cache API edge caching for immutable `(docId, version)` reads.
- [ ] Enable D1 Read Replication & Sessions API in `packages/storage`.
- [ ] **Exit gate:** `npm run check` (build, typecheck, Vitest API tests, Playwright browser tests) passes 100% with R2 + version history + FTS5 search verified locally and in staging.

### Phase 2 — Auth, Workspaces & Account-Bound Cloud Sync
- [ ] Provision KV namespace (`AUTH_KV`) and integrate **Better Auth** (D1 + KV cache, Email/Password + Google OAuth + Magic Link, `organization`, `apiKey`, `@better-auth/mcp`, `jwt`).
- [ ] Enforce host-only auth cookies on management origin; scope every `packages/core` query & mutation by authenticated `workspaceId` + role.
- [ ] Replace Guest UI placeholders in `apps/management/ui/src/components/account-menu.tsx` with full Sign In / Sign Up / Account / API Keys / Workspace Switcher screens.
- [ ] Mint Ed25519 document-scoped Viewer JWTs for `apps/content`; wire `document_states` to `{ kind: "owner", ownerId }` + one-click claim for legacy `#s=<token>` links.
- [ ] Replace synchronous XHR hydration in `apps/content/client/sync.ts` and add ±20% sync interval jitter.
- [ ] **Exit gate:** Full multi-user isolation tests (User A cannot read/edit/delete User B's private docs or states), API key auth verified, zero cookie leakage to content origin.

### Phase 3 — Quiz JSON v1, First-Party Quiz Player, Remote MCP & Public Skill
- [ ] Implement Zod `quiz-v1` schema (all 9 Tier-1 types + `stimulus_group`), `stripQuizSolutions()`, and deterministic server-side grader in `packages/contracts` & `packages/core`.
- [ ] Add `quiz_attempts` & `quiz_attempt_items` migrations + Mistake Bank & SQL Growth Analytics queries.
- [ ] Build the first-party React **Quiz Player** (Markdown + KaTeX + code highlighting + SVG support, Practice & Exam modes, instant auto-save, results & topic mastery breakdown, print-to-PDF stylesheet).
- [ ] Ship **Remote MCP endpoint** (`/mcp`) authenticated via Better Auth OAuth 2.1 with all Student/Creator tools + `hd://schemas/quiz-v1` resource.
- [ ] Publish updated **Public CLI & Agent Skill** (`skills/html-daemon`) with auth login, HTML & Quiz JSON CRUD, and local `validate-quiz`.
- [ ] **Exit gate:** End-to-end test creating a multi-part `quiz-v1` via MCP/CLI, completing it in Browser Playwright tests, verifying deterministic grading + Mistake Bank + `get_growth_summary`.

### Phase 4 — Monetization (`Free` vs. `Demon`)
- [ ] Add `subscriptions` & `billing_webhook_events` migrations + KV entitlement caching.
- [ ] Integrate **Stripe** (Monthly `$3.99`, Annual `$24–$29`, 4-month Semester Pass `$9.99`, Customer Portal, HMAC webhook verification).
- [ ] Enforce `WorkspaceEntitlements` across uploads (1 MiB vs 10 MiB), document counts, cloud sync caps, Mistake Bank, Exam Mode, version restore, and passcode links.
- [ ] Build Pricing, Upgrade, Billing Management, and Version History Restore UI.
- [ ] **Exit gate:** Stripe CLI webhook tests (checkout, renewal, semester expiry, cancellation, duplicate webhook idempotency) + quota enforcement tests passing.

### Phase 5 — Teachers & Tuition Centres (LMS Lite)
- [ ] Enable `organization` workspaces, seat billing (`centre` tier), and teacher/student RBAC.
- [ ] Add `classes`, `class_enrollments` (join codes + CSV roster import), version-pinned `assignments`, locked `submissions`, and `grade_audit_log`.
- [ ] Build Teacher Dashboard: assign quizzes with deadlines/timers, grading queue for `free_response` (with `ai_draft` review), class topic-mastery heatmap, CSV/PDF gradebook export.
- [ ] Add Teacher MCP tools (`list_ungraded_submissions`, `grade_submission`, `get_class_growth`, `assign_quiz`) with prompt-injection & audit guardrails.
- [ ] Add **Durable Objects** for authoritative live exam timers & classroom proctoring status, and **Cloudflare Queues** for async notifications/grading.
- [ ] Revisit dedicated wildcard content sandbox domain (`{id}.second-domain.xyz`) before opening untrusted public HTML uploads to tuition centres.
