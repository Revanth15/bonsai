# HTML Daemon

A Cloudflare Workers + D1 library for self-contained HTML documents, with a small admin UI.

- Admin/API: https://admin.111416.xyz
- Content: https://111416.xyz/d/DOCUMENT_ID
- Staging admin/API: https://staging.111416.xyz

## Use it

Upload a UTF-8 `.html` file through the admin UI, or use the agent skill in [skills/html-daemon](skills/html-daemon/SKILL.md):

```sh
python3 skills/html-daemon/scripts/html_daemon.py upload ./page.html --title "My page"
```

Files can contain inline HTML, CSS, JavaScript, data-URL images and fonts. Maximum size is 1 MiB. Original bytes are preserved in D1 and downloads, including a UTF-8 BOM and line endings. The viewer allows scripts, localStorage, and automatic daemon-managed D1 state sync (`/__hd/storage.js` and `/api/v1/documents/:id/state`), while blocking external resources, external network requests, form submissions, nested frames, workers, popups and top navigation.

There is no authentication in this personal-use release. Anyone who can reach the endpoints can read or modify saved documents. The admin and executable content have separate origins. Documents on the content hostname share localStorage; namespace keys by document ID. This prevents collisions but does not provide isolation between uploaded documents. Only run HTML you trust.

Page state defaults to browser localStorage with zero custom sync code needed in the HTML. Every served page automatically includes a compact `</>` badge (expandable on hover or click) to switch between localStorage and a Cloudflare D1-backed unique sync link (`#s=<token>`, up to 512 KiB JSON), writing keystrokes to localStorage immediately and syncing to D1 every 30 seconds. Document updates keep the same viewing URL. Deleting a document removes both the server document and its D1 cloud state rows.

## Develop

Requires Node.js 22 or later with npm, and Python 3 for the optional client.

```sh
npm ci
npm run dev
```

Open http://localhost:8787. The content Worker is served at http://localhost:8788. The dev runner uses one Miniflare runtime so both Workers safely share a local D1 database under `.wrangler/local`. It applies migrations before announcing readiness. Stop and restart the runner after changing source files. It never connects local requests to remote D1.

```sh
npm run types
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
```

`npm run check` runs build, type checks, API tests and browser tests. Browser tests create and remove their own local fixture documents. API tests use an isolated database. Stop the dev runner before browser tests because they own the local ports.

## Deploy

Wrangler uses your existing Cloudflare login. Resources and environment-specific variables are in the two `apps/*/wrangler.jsonc` files. See [docs/deployment.md](docs/deployment.md) for database IDs, deployment and recovery.

```sh
npm run deploy -- staging
npm run deploy -- production
```

Deploy explicitly to an environment. The script builds assets, dry-runs both Workers, applies D1 migrations to that environment and deploys content before management. A code rollback does not roll back the database.

See [docs/openapi.yaml](docs/openapi.yaml) for the API contract and [docs/architecture.md](docs/architecture.md) for boundaries and future changes.
