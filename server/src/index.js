// あたまの朝ごはん：記録の保存（Cloudflare Workers + D1）
//
// 【保存するのは最小限】
//   ・利用者の番号：LINEの利用者番号を秘密の値（USER_ID_SALT）で変換したもの。元の番号には戻せない
//   ・いただいた日（YYYY-MM-DD）
//   名前・写真・正解数・体操の有無・LINEの利用者番号そのもの・IPアドレスなどは保存しない。
//   リクエストの記録（ログ）も残さない設定にしている（wrangler.toml の observability）。
//
// POST /sync   { idToken, days: ["2026-12-12", ...] } → その人の日付の一覧を返す { days: [...] }
// POST /delete { idToken }                             → その人の記録をすべて消す
//
// idToken は LIFF の liff.getIDToken()。LINE の検証APIで本人確認してから読み書きする。

const ALLOWED_ORIGINS = ["https://polo-99-note.github.io"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BODY_BYTES = 32 * 1024; // 受け取る大きさの上限
const MAX_DAYS = 2000; // 1回に受け取る日数の上限（約5年分）
const FIRST_DAY = "2026-12-01";

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), {
        status,
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
      });

    if (request.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    // 公開ページ以外からの呼び出しは断る
    if (!allowed) return json({ error: "forbidden" }, 403);

    // 大きすぎる送信は読まずに断る
    const len = Number(request.headers.get("Content-Length") || "0");
    if (len > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      body = JSON.parse(text);
    } catch (e) {
      return json({ error: "bad request" }, 400);
    }

    const sub = await verifyIdToken(body && body.idToken, env.LINE_LOGIN_CHANNEL_ID);
    if (!sub) return json({ error: "unauthorized" }, 401);
    const uid = await hmacHex(env.USER_ID_SALT, sub);

    const path = new URL(request.url).pathname;

    if (path === "/sync") {
      const latest = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      // 日付の一覧（古い形の { 日付: 値 } にも対応）
      const raw = Array.isArray(body.days) ? body.days : body.days && typeof body.days === "object" ? Object.keys(body.days) : [];
      const days = [];
      for (const d of raw) {
        if (days.length >= MAX_DAYS) break;
        if (typeof d === "string" && DAY_RE.test(d) && d >= FIRST_DAY && d <= latest) days.push(d);
      }
      if (days.length > 0) {
        await env.DB.prepare("INSERT OR IGNORE INTO stamps (user_id, day) SELECT ?1, value FROM json_each(?2)")
          .bind(uid, JSON.stringify(days))
          .run();
      }
      const { results } = await env.DB.prepare("SELECT day FROM stamps WHERE user_id = ?1 ORDER BY day").bind(uid).all();
      return json({ days: results.map((r) => r.day) });
    }

    if (path === "/delete") {
      await env.DB.prepare("DELETE FROM stamps WHERE user_id = ?1").bind(uid).run();
      return json({ deleted: true });
    }

    return json({ error: "not found" }, 404);
  },
};

// LINE の検証APIで ID トークンを確かめ、利用者番号（sub）を返す。だめなら null。
// client_id を付けるので、ほかのアプリ向けに発行されたトークンは通らない。
async function verifyIdToken(idToken, clientId) {
  if (typeof idToken !== "string" || !idToken || idToken.length > 4096 || !clientId) return null;
  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: String(clientId) }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data.sub === "string" && data.sub ? data.sub : null;
}

// LINE の利用者番号をそのまま保存しないよう、秘密の値で変換する
async function hmacHex(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
