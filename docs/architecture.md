# Architecture

The management Worker handles CRUD and serves a small static admin interface. The content Worker only reads D1 and returns executable HTML on a separate origin. They share one D1 database per environment. All uploaded JavaScript executes in browsers, never on Cloudflare servers.

## Storage and updates

The documents table holds the full HTML, title, filename, UTF-8 byte count, SHA-256, version and UTC timestamps. Metadata listings do not select HTML bodies. SQL uses bound parameters. Body reading is bounded and UTF-8 validation is strict. Creation accepts JSON up to the worst-case escaped size of a 1 MiB document plus metadata. Replacement accepts a raw HTML body capped at 1 MiB. D1's row limit is 2,000,000 bytes, so the application cap leaves headroom.

List results use descending creation time and ID, with an opaque cursor. Search uses literal case-insensitive substring matching on titles. Metadata and content updates increment the same version. SQL conditional updates and deletion use `WHERE id=? AND version=?`, so simultaneous writes cannot silently overwrite each other. POST creation is not idempotent. There is no revision history, owner table, API key store or visibility flag in this release.

## Execution and storage

The content Worker serves `/d/:uuid` on its configured origin, a built-in opt-in client helper at `/__hd/storage.js`, and same-origin D1 state endpoints at `/api/v1/documents/:uuid/state`. It validates the ID and full URL/origin. Stored content is returned with no-store caching, no-transform, no-referrer, nosniff and a response-level sandbox CSP. The no-transform directive prevents custom-domain edge features such as analytics injection from rewriting document downloads or executable HTML. Inline CSS and JavaScript, the same-origin `/__hd/storage.js` helper (`script-src 'self' 'unsafe-inline'`), same-origin state API requests (`connect-src 'self'`), embedded images/fonts/media, client-side downloads (`allow-downloads`, `frame-src blob:`), and native modal dialogs (`allow-modals`) are supported. External resource dependencies, eval, workers, external child frames and external requests remain blocked. Content may navigate its own frame, so browser isolation also relies on the parent iframe sandbox; top navigation and popups remain disallowed.

## Automatic daemon-managed D1 state persistence

HTML files only need to use ordinary browser `localStorage`—no custom sync code is required. Stored bytes in D1 and `/v1/documents/:id/content` downloads remain untouched. When serving `/d/:uuid`, the content Worker injects `<script src="/__hd/storage.js"></script>` at the start of `<head>` (or immediately after `<!doctype ...>`).

The runtime wraps `window.localStorage` transparently and mounts a compact, collapsed `</>` corner badge that expands on hover or click:

- **Local mode (default):** Reads and writes go directly to browser `localStorage` while recording the keys touched by that document.
- **Cloud sync mode (`#s=<token>`):** Clicking **Sync to cloud** snapshots the document's touched/namespaced `localStorage` keys into Cloudflare D1 and updates `location.hash` to `#s=<token>`. Opening that link on another device synchronously hydrates an isolated per-token `localStorage` map from D1 before the document's scripts execute, writes every subsequent edit immediately to a token-scoped `localStorage` write-through cache, and batches D1 `PUT` syncs on a 30-second interval (plus flush on tab hide/unload or manual **Sync now**).

The capability token lives in the URL fragment (`#s=`) so browsers do not transmit it in page-load request URLs or logs; client scripts send it in the `X-State-Token` header. D1 stores only the SHA-256 hash (`token_hash`) in `document_states`, never the raw token. Payloads are valid UTF-8 JSON capped at 512 KiB and use conditional `If-Match` version checks to prevent silent cross-device overwrites. Deleting a document cascades (`ON DELETE CASCADE`) to remove its `document_states` rows.

The `document_states` table already includes a nullable `owner_id` column and a partial unique index on `(document_id, owner_id) WHERE owner_id IS NOT NULL`, and the storage layer accesses state through a `StateAccess` (`token` | `owner`) union plus `claimDocumentState(...)`. When student logins and CLI authentication are added later, authenticated requests can resolve directly to `{ kind: "owner", ownerId }` and optionally claim existing `#s=<token>` links into the signed-in user's account without a schema rewrite.

The admin uses a cross-origin iframe with `sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"`. The admin DOM never receives uploaded markup. Titles, filenames and source-derived labels are assigned as text. Content cannot read the admin DOM because the origins differ. Browser mutation requests from another origin or another same-site hostname are rejected. These checks are not authentication, and arbitrary HTTP clients can call the API.

Production serves documents at `https://111416.xyz/d/:id`, with management at `https://admin.111416.xyz`. Staging uses `staging-content.111416.xyz` and `staging.111416.xyz`. All documents in one environment share the content origin's storage and can read one another's storage. Prefix keys with `html-daemon:<document-id>:`. This is collision avoidance only. Trust all uploaded scripts. Embedded and standalone storage can differ under browser partitioning. Never store credentials in content-origin storage.

For stronger isolation later, configure wildcard document hostnames with DNS/TLS and change CONTENT_BASE_URL to `https://{id}.content.example/` in both Workers. The content route parser already supports hostname IDs. Each document's hostname must remain stable. Changing existing viewer origins changes their browser storage namespace; old localStorage does not migrate automatically. Ensure content-domain cookie and same-site policies remain isolated from management.

## Future access

There is no authentication by explicit scope choice. Add authentication at the management request boundary before allowing other users. Before a multi-user launch, migrate existing records to an owner, scope every list/read/write/delete, and add equivalent authorization for content delivery. Content visibility must be enforced by the content Worker, not merely hidden in the UI. Do not place management credentials in viewer URLs or JavaScript.

## Future larger files

If files exceed 1 MiB, introduce R2 bodies with D1 metadata while retaining the API shape. Define write failure recovery and orphan cleanup because D1 and R2 writes do not share a transaction. Keep D1-only for this release.

## References

- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/workers/testing/vitest-integration/
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe
- https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage
