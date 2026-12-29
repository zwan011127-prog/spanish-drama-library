const UPSTREAM = "https://drama-library-85735.app.workbuddy.host";
// 仅保存管理员口令的 SHA-256，明文口令不进入代码仓库
const ADMIN_SHA256 = "cfd2a385d373182b69d4f8d17e31143c8244db041f86f6a0425a5a57b24093cd";

async function isAdmin(req) {
  const token = req.headers.get("x-admin-token") || "";
  if (!token) return false;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  return hex === ADMIN_SHA256;
}

const json = (obj, status) => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json; charset=utf-8" }
});

export async function onRequest(context) {
  const req = context.request;
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/.cloud/")) return context.next();

  // 前端用此端点校验管理员身份，决定是否展示编辑/新增/删除入口
  if (url.pathname === "/.cloud/__admin_check") {
    return (await isAdmin(req)) ? json({ ok: true }, 200) : json({ ok: false }, 401);
  }

  // 云端写入（新增/修改/删除）一律要求管理员令牌，未授权不转发到云端
  const method = (req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !(await isAdmin(req))) {
    return json({ error: "需要管理员权限" }, 401);
  }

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
