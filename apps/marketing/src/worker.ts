interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Permanent 301 redirect http:// and www.mybonsai.space -> https://mybonsai.space
    const isProdHost =
      url.hostname === "mybonsai.space" ||
      url.hostname === "www.mybonsai.space";
    if (
      isProdHost &&
      (url.protocol === "http:" || url.hostname === "www.mybonsai.space")
    ) {
      url.protocol = "https:";
      url.hostname = "mybonsai.space";
      return Response.redirect(url.toString(), 301);
    }

    if (
      url.pathname === "/health" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(
        request.method === "HEAD" ? null : JSON.stringify({ status: "ok" }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    return env.ASSETS.fetch(request);
  },
};
