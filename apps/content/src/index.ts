import { UUID, viewUrl } from "../../../packages/contracts/src/index";
import { getContent } from "../../../packages/storage/src/index";
export function contentHeaders(adminOrigin: string) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Disposition": "inline",
    "Cache-Control": "no-store, no-transform",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Origin-Agent-Cluster": "?1",
    "Content-Security-Policy": `sandbox allow-scripts allow-same-origin allow-downloads; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${adminOrigin}`,
  };
}
export default {
  async fetch(request: Request, env: ContentEnv): Promise<Response> {
    const headers = contentHeaders(env.ADMIN_ORIGIN);
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, {
        status: 405,
        headers: { ...headers, Allow: "GET, HEAD" },
      });
    const url = new URL(request.url);
    const candidate =
      url.pathname.match(/^\/d\/([^/]+)$/)?.[1] ?? url.hostname.split(".")[0];
    if (
      !UUID.test(candidate) ||
      url.href !== viewUrl(env.CONTENT_BASE_URL, candidate)
    )
      return new Response("Document not found.", { status: 404, headers });
    const id = candidate;
    try {
      const row = await getContent(env.DB, id);
      if (!row)
        return new Response("Document not found.", { status: 404, headers });
      return new Response(request.method === "HEAD" ? null : row.html, {
        headers: { ...headers, ETag: `"${row.version}"` },
      });
    } catch {
      console.error(JSON.stringify({ event: "content_read_failed", id }));
      return new Response("Unable to load document.", { status: 500, headers });
    }
  },
} satisfies ExportedHandler<ContentEnv>;
