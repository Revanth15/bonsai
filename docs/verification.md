# Verification

Validated on 2026-11-16.

- TypeScript checks pass for both Workers, shared packages and the admin UI.
- Six Workers-runtime API tests pass, covering exact UTF-8 round trips, BOM preservation, maximum-size documents, streamed size enforcement, malformed input, origin restrictions, cursor pagination, concurrent updates, stale versions, deletion, and the custom-domain URL and frame policies.
- Two Chromium browser tests pass, covering upload, inline CSS and JavaScript, localStorage across preview reloads and replacement, escaping titles, renaming, download, standalone viewing, deletion, blocked external fetches and blocked top navigation.
- The bundled Python skill client was exercised against live staging and production: create, list, get, download, rename, replace and delete. Upload and replacement checksums matched downloaded HTML.
- Chromium checks on live staging and production confirmed the admin iframe, inline JavaScript and localStorage behavior. Each smoke fixture was deleted after the check.
- Skill validation passes for the repository copy and installed copy at `~/.codex/skills/html-daemon`.

Run `npm run check` for local checks. Run `node scripts/smoke.mjs https://staging.111416.xyz` to repeat the deployed-service check. The smoke script creates a uniquely named fixture and deletes only that fixture. The smoke test requires Python 3 and Playwright's Chromium installation.

Known limits: 1 MiB per document; no authentication; shared content-origin browser storage; browser privacy settings may restrict or partition storage. Cross-document storage isolation and other browser engines were not validated or promised for this release.

## Viewer regression fix

On 2026-11-16, the configured custom content domain returned an SSL protocol error while Cloudflare reported its zone as pending. At the time of this fix, metadata was temporarily restored to the working account-subdomain origin. That workaround was superseded by the custom-domain migration after zone activation. Viewer responses explicitly use `Content-Disposition: inline`; the management download route retains its attachment header. The browser regression test now clicks the actual Open page control and checks that a rendered tab opens without a download.

After production deployment, the existing COR-IS1704 report rendered in the live admin iframe and in the new tab created by Open page. The browser reported text/html and no downloads for those viewer navigations. Its stored HTML and document version were not modified.

## Custom-domain migration

Production now uses `admin.111416.xyz` for management and `111416.xyz` for HTML. Staging uses `staging.111416.xyz` and `staging-content.111416.xyz`. Public DNS and HTTPS were verified for all four hosts. Cloudflare's API reports both account-subdomain and preview routes disabled for all four Workers.

The custom zone's automatic analytics injection initially changed downloaded HTML. Both Workers now send `Cache-Control: no-store, no-transform`; verified uploads through the skill client match the original SHA-256 in both environments. An initial DNS propagation delay affected new hostnames; the installed client subsequently resolved and used both API hostnames normally. All disposable verification documents were deleted.

The existing production report rendered in the admin iframe from the new content origin without modifying its version or stored checksum. A temporary counter page ran inline JavaScript and retained localStorage after navigation; the admin iframe read the persisted value after refresh. Six API tests and two browser tests pass locally. The repository and installed skill both point to the custom-domain API.
