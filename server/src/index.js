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
//
// 【毎朝の通知】Cloudflare の定時実行（wrangler.toml の triggers）で、毎日 10:00（日本時間）に
// 友だち全員へ LINE で送る。送った結果（日付と結果のコード）だけを sends 表に残す。
// 必要な秘密の値：LINE_MSG_CHANNEL_ID / LINE_MSG_CHANNEL_SECRET（Messaging API のチャネル）

const ALLOWED_ORIGINS = ["https://polo-99-note.github.io"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BODY_BYTES = 32 * 1024; // 受け取る大きさの上限
const MAX_DAYS = 2000; // 1回に受け取る日数の上限（約5年分）
const FIRST_DAY = "2026-12-01";

const MORNING_TEXT = [
  "おはようございます☀️",
  "今日の「あたまの朝ごはん」ができました🍚",
  "トーク画面の下の「朝ごはん」メニューか、こちらからどうぞ。",
  "https://liff.line.me/2013142180-I2m6Iyky",
].join("\n");

export default {
  // 毎朝の通知（定時実行）
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendMorning(env));
  },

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

// ---------- 毎朝の通知 ----------
function jstDate(ms) {
  return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
}
// 同じ日に2回動いても二重に送らないよう、日付から決まった再送防止キー（UUIDの形）を作る
async function retryKeyFor(day) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("asagohan-morning-" + day)));
  const x = [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return x.slice(0, 8) + "-" + x.slice(8, 12) + "-4" + x.slice(13, 16) + "-8" + x.slice(17, 20) + "-" + x.slice(20, 32);
}
// チャネルIDとシークレットから、15分だけ有効な鍵（ステートレスチャネルアクセストークン）を発行する
async function issueToken(channelId, channelSecret) {
  if (!channelId || !channelSecret) return null;
  const res = await fetch("https://api.line.me/oauth2/v3/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: String(channelId), client_secret: channelSecret }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.access_token || null;
}
async function sendMorning(env) {
  const day = jstDate(Date.now());
  let status;
  try {
    const token = await issueToken(env.LINE_MSG_CHANNEL_ID, env.LINE_MSG_CHANNEL_SECRET);
    if (!token) {
      status = "token_error";
    } else {
      const res = await fetch("https://api.line.me/v2/bot/message/broadcast", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
          "X-Line-Retry-Key": await retryKeyFor(day),
        },
        body: JSON.stringify({ messages: [{ type: "text", text: MORNING_TEXT }] }),
      });
      // 200：送れた／409：同じ日にすでに送っている／429：今月の無料通数を使い切った（請求はない）
      status = String(res.status);
    }
  } catch (e) {
    status = "error";
  }
  await env.DB.prepare("INSERT OR REPLACE INTO sends (day, status) VALUES (?1, ?2)").bind(day, status).run();
}
