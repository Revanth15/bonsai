# API & Remote MCP Reference

Base URL: `https://app.mybonsai.space` (local: `http://localhost:8787`).
Authentication:

- REST API (`/v1/*`): Host-only Better Auth session cookie OR `Authorization: Bearer hd_live_...` API key.
- Remote MCP (`POST /mcp`): OAuth 2.1 access token (`Authorization: Bearer hd_mcp_...`, strictly audience-bound to `{origin}/mcp`) OR scoped `hd_live_...` API key.

## Documents & Quizzes

| Method | Path                        | Behavior                                                                 |
| ------ | --------------------------- | ------------------------------------------------------------------------ |
| POST   | `/v1/documents`             | Upload HTML document (`{title, filename, html, ...}`)                    |
| GET    | `/v1/documents`             | List/search (`limit`, `search`, `kind`, `folderId`, `subject`, `cursor`) |
| GET    | `/v1/documents/:id`         | Metadata + `ETag`                                                        |
| GET    | `/v1/documents/:id/content` | Exact stored bytes (attachment)                                          |
| PUT    | `/v1/documents/:id/content` | Replace HTML content (`If-Match`)                                        |
| PATCH  | `/v1/documents/:id`         | Update metadata (`If-Match`)                                             |
| DELETE | `/v1/documents/:id`         | Delete document & versions (`If-Match`)                                  |
| POST   | `/v1/quizzes`               | Create structured `quiz-v1` quiz                                         |
| GET    | `/v1/quizzes/:id`           | Fetch quiz (`?mode=practice\|exam&version=N`; `exam` strips solutions)   |
| PUT    | `/v1/quizzes/:id`           | Replace full quiz JSON (`If-Match`)                                      |
| PATCH  | `/v1/quizzes/:id`           | Surgical quiz patch (`operations[]`, `If-Match`)                         |

## Quiz Attempts & Study Analytics

| Method | Path                                | Behavior                                                            |
| ------ | ----------------------------------- | ------------------------------------------------------------------- |
| POST   | `/v1/quizzes/:id/attempts`          | Start pinned-version attempt (`{mode: "practice" \| "exam"}`)       |
| GET    | `/v1/attempts`                      | List caller's attempts (`documentId`, `status`, `limit`)            |
| GET    | `/v1/attempts/:id`                  | Attempt detail, items, pinned quiz & 1-click AI tutor deep links    |
| PATCH  | `/v1/attempts/:id`                  | Autosave in-progress answers (`If-Match`)                           |
| POST   | `/v1/attempts/:id/submit`           | Submit & run deterministic edge grader (`If-Match`)                 |
| POST   | `/v1/attempts/:id/self-grade`       | Self-grade open-ended item in practice mode (`If-Match`)            |
| POST   | `/v1/attempts/:id/feedback`         | Save self-study AI grading & coaching feedback (`If-Match`)         |
| GET    | `/v1/analytics/mistakes`            | Unresolved Mistake Bank (`topic`, `subject`, `documentId`, `limit`) |
| POST   | `/v1/analytics/mistakes/retry-quiz` | Build targeted practice drill quiz from Mistake Bank                |
| GET    | `/v1/analytics/growth`              | Compact SQL growth summary (`days`, `subject`)                      |

## OAuth 2.1 & Remote MCP (`/mcp`)

- `GET /.well-known/oauth-protected-resource` (RFC 9728)
- `GET /.well-known/oauth-authorization-server` (RFC 8414)
- `POST /oauth/register` (RFC 7591 Dynamic Client Registration; HTTPS or loopback redirect URIs only)
- `GET /oauth/authorize` (PKCE `S256` mandatory, interactive consent UI)
- `POST /oauth/token` (`authorization_code` + rotated `refresh_token` with family reuse detection)
- `POST /oauth/revoke` (RFC 7009)
- `POST /mcp` (Streamable HTTP JSON-RPC 2.0; 14 Stage 3 tools + resource `hd://schemas/quiz-v1`)
