const UPSTREAM = "https://drama-library-85735.app.workbuddy.host";

export async function onRequest(context) {
  const req = context.request;
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/.cloud/")) return context.next();

  const headers = new Headers(req.headers);
  headers.set("origin", UPSTREAM);
  headers.delete("referer");

  const init = { method: req.method, headers, redirect: "manual" };
  if (req.method !== "GET" && req.method !== "HEAD" && req.body) {
    init.body = req.body;
    init.duplex = "half";
  }
  const resp = await fetch(UPSTREAM + url.pathname + url.search, init);
  const outHeaders = new Headers(resp.headers);
  outHeaders.set("access-control-allow-origin", url.origin);
  outHeaders.set("access-control-allow-credentials", "true");
  outHeaders.set("vary", "Origin");
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: outHeaders });
}
