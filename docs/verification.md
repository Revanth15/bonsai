# Verification

Validated on 2026-11-16.

- TypeScript checks pass for both Workers, shared packages and the admin UI.
- Five Workers-runtime API tests pass, covering exact UTF-8 round trips, BOM preservation, maximum-size documents, streamed size enforcement, malformed input, origin restrictions, cursor pagination, concurrent updates, stale versions and deletion.
- Two Chromium browser tests pass, covering upload, inline CSS and JavaScript, localStorage across preview reloads and replacement, escaping titles, renaming, download, standalone viewing, deletion, blocked external fetches and blocked top navigation.
- The bundled Python skill client was exercised against live staging and production: create, list, get, download, rename, replace and delete. Upload and replacement checksums matched downloaded HTML.
- Chromium checks on live staging and production confirmed the admin iframe, inline JavaScript and localStorage behavior. Each smoke fixture was deleted after the check.
- Skill validation passes for the repository copy and installed copy at `~/.codex/skills/html-daemon`.

Run `npm run check` for local checks. Run `node scripts/smoke.mjs https://html-daemon-staging.bussingappsg.workers.dev` to repeat the deployed-service check. The smoke script creates a uniquely named fixture and deletes only that fixture. The smoke test requires Python 3 and Playwright's Chromium installation.

Known limits: 1 MiB per document; no authentication; shared content-origin browser storage on free workers.dev hosting; browser privacy settings may restrict or partition storage. Cross-document storage isolation and other browser engines were not validated or promised for this release.

## Viewer regression fix

On 2026-11-16, the configured custom content domain returned an SSL protocol error while Cloudflare reported its zone as pending. Production metadata now uses the working workers.dev content origin, while the custom-domain binding remains configured as an alternate. Viewer responses explicitly use `Content-Disposition: inline`; the management download route retains its attachment header. The browser regression test now clicks the actual Open page control and checks that a rendered tab opens without a download.

After production deployment, the existing COR-IS1704 report rendered in the live admin iframe and in the new tab created by Open page. The browser reported text/html and no downloads for those viewer navigations. Its stored HTML and document version were not modified.
