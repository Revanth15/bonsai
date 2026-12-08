interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Permanent redirect www.mybonsai.space -> apex mybonsai.space
    if (url.hostname === "www.mybonsai.space") {
      url.hostname = "mybonsai.space";
      return Response.redirect(url.toString(), 301);
    }

    return env.ASSETS.fetch(request);
  },
};
