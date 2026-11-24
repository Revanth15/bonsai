# Deployment and recovery

Account: `73f4acbc448db5d9ccf3b78c26120e0c`. All deployed endpoints use the active `111416.xyz` zone.

| Environment | Admin and API              | HTML viewer                                      |
| ----------- | -------------------------- | ------------------------------------------------ |
| Production  | https://admin.111416.xyz   | https://111416.xyz/d/DOCUMENT_ID                 |
| Staging     | https://staging.111416.xyz | https://staging-content.111416.xyz/d/DOCUMENT_ID |

Wrangler manages each hostname as a Worker Custom Domain, including DNS and certificates. Both Workers set `workers_dev: false` and `preview_urls: false` for each environment, so the former account-subdomain endpoints are disabled. The content Worker accepts only its configured viewing origin.

| Environment | D1 database         | ID                                   |
| ----------- | ------------------- | ------------------------------------ |
| Production  | html-daemon         | 09adda9a-09ad-4444-a27f-f7ccbe470b0b |
| Staging     | html-daemon-staging | 3e3a003a-2493-493f-a4d9-4b25b80af53f |

Production Workers: `html-daemon`, `html-daemon-content`. Staging Workers have `-staging` appended. Both configurations have explicit per-environment D1 bindings and URL variables. Top-level configuration is for local development. Use the deploy script with an explicit environment to avoid uploading localhost URLs.

## Deploy and check

```sh
npm ci
npm run check
npx wrangler whoami
npm run deploy -- staging
npm run deploy -- production
```

After deployment, confirm `/health`, upload a disposable document, open it, download and verify its checksum, replace with If-Match, and delete it. The bundled Python skill client supports these operations. Enable domain-wide authentication later if needed. This release has no access controls, including on the list/write endpoints. Preview version URLs are disabled. The old account-subdomain routes are disabled; use the custom-domain URLs above.

Workers logs and traces are enabled. Application error logs include a request ID, but do not intentionally log HTML bodies. Do not put confidential values in uploaded HTML. Request URLs may appear in platform telemetry.

## Backups

D1 Time Travel is available subject to the account's plan and retention window. Check current retention before relying on it. Keep periodic SQL exports for longer-lived recovery:

```sh
mkdir -p backups
npx wrangler d1 export DB --remote --config apps/management/wrangler.jsonc --env production --output backups/html-daemon.sql
```

Choose a new export filename for each backup. Backups contain complete HTML bodies and should be stored accordingly. To test an export, import it into a new disposable D1 database and bind a separate Worker to that database. Never test restoration by overwriting production.

For point-in-time recovery, inspect current Wrangler help before choosing a restore time or bookmark:

```sh
npx wrangler d1 time-travel --help
npx wrangler d1 time-travel info DB --config apps/management/wrangler.jsonc --env production
```

Restore affects every document and version in that database. Browser-local storage is outside D1 and cannot be recovered by restoring the database.

## Code rollback

Inspect Worker deployments and choose a known version using `wrangler deployments list` and `wrangler rollback --help` with the appropriate config and environment. Database state and migrations are not rolled back with Worker code. Prefer backward-compatible migrations and test them in staging first.

## Install the agent skill elsewhere

Copy `skills/html-daemon` into the destination agent's skill directory, such as `~/.codex/skills/html-daemon`. Invoke `$html-daemon`, or ask the agent to save a standalone HTML file to HTML Daemon. The helper uses Python 3's standard library and supports `--base-url` for staging or local use.
