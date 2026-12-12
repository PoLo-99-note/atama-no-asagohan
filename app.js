// あたまの朝ごはん：1日1回、5問の頭の体操
(function () {
  "use strict";

  const app = document.getElementById("app");
  const STORE_KEY = "asagohan-v1";
  const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

  // ---------- 日付と乱数（同じ日なら家族みんな同じ問題になる） ----------
  function dateKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function dayNumber(d) {
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function makeRng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // ---------- 今日の問題を選ぶ（追加しても並びが崩れない） ----------
  // 並び：ADDED のまとまりごとにシャッフルし、追加した順に後ろへつなげる。
  // 進み方：開始日（EPOCH）から1日1つずつ進み、その日までに足された分を出し切ったら先頭にもどる。
  // そのため、問題を後ろに足しても、今の並びや今日の問題は変わらず、一周するまで同じ問題は出ない。
  const EPOCH = "2026-12-12";
  function keyToDay(key) {
    const p = key.split("-").map(Number);
    return Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
  }
  function buildOrder(pool, batches, salt) {
    const out = [];
    let start = 0;
    batches.forEach((b, bi) => {
      const part = pool.slice(start, start + b[1]);
      start += b[1];
      shuffle(part, makeRng(salt * 100 + bi)).forEach((item) => out.push({ item: item, from: keyToDay(b[0]) }));
    });
    if (start < pool.length) {
      // ADDED に書き忘れた分は、最後に書いた日に足したものとして後ろにつなげる
      const last = batches.length ? keyToDay(batches[batches.length - 1][0]) : keyToDay(EPOCH);
      pool.slice(start).forEach((item) => out.push({ item: item, from: last }));
    }
    return out;
  }
  // useDay(t)：その日にこのリストから出すか（体操は1日おき）
  function pickSeq(pool, batches, salt, day, useDay) {
    const order = buildOrder(pool, batches || [], salt);
    const start = keyToDay(EPOCH);
    if (day < start) return order[((day % order.length) + order.length) % order.length].item;
    let pos = -1;
    for (let t = start; t <= day; t++) {
      if (useDay && !useDay(t)) continue;
      let avail = 0;
      while (avail < order.length && order[avail].from <= t) avail++;
      pos++;
      if (pos >= avail) pos = 0;
    }
    return order[Math.max(pos, 0)].item;
  }


  // ---------- 今日の問題をつくる ----------
  function toQuestion(label, item, rng, render) {
    const choices = shuffle([item.a].concat(item.wrong), rng);
    return { label: label, q: item.q, choices: choices, answer: item.a, render: render };
  }

  function makeShopping(rng) {
    const it = SHOPPING_ITEMS[Math.floor(rng() * SHOPPING_ITEMS.length)];
    const price = (8 + Math.floor(rng() * 23)) * 10; // 80〜300円
    const count = 2 + Math.floor(rng() * 3); // 2〜4
    const sum = price * count;
    // むずかしめ：4回に1回くらい、1,000円出したときの「おつり」を聞く
    const change = sum < 1000 && rng() < 0.25;
    const ans = change ? 1000 - sum : sum;
    const candidates = shuffle([ans + price, ans - price, ans + 100, ans - 100, ans + 10 * count, ans - 10 * count], rng);
    const wrong = [];
    for (const c of candidates) {
      if (c > 0 && c !== ans && wrong.indexOf(c) < 0 && wrong.length < 3) wrong.push(c);
    }
    const yen = (n) => n.toLocaleString("ja-JP") + "円";
    return {
      q: change
        ? "1" + it.unit + " " + price + "円の" + it.name + "を " + count + it.unit + " 買って、1,000円出しました。おつりはいくら？"
        : "1" + it.unit + " " + price + "円の" + it.name + "を " + count + it.unit + " 買うと、ぜんぶでいくら？",
      a: yen(ans),
      wrong: wrong.map(yen),
    };
  }

  function buildToday(now) {
    const key = dateKey(now);
    const day = dayNumber(now);
    const rng = makeRng(hash(key));

    const mem = shuffle(MEMORY_ITEMS, rng);
    const remember = mem.slice(0, 3);
    const target = remember[Math.floor(rng() * 3)];
    const memoryQ = {
      q: "さいしょに覚えた絵は、どれでしょう？",
      a: target.n,
      wrong: mem.slice(3, 6).map((m) => m.n),
    };
    const emojiOf = {};
    MEMORY_ITEMS.forEach((m) => { emojiOf[m.n] = m.e; });

    // 体操は日替わり：体だけの運動と、頭と体を同時に使う運動を交互に
    const even = (t) => t % 2 === 0, odd = (t) => t % 2 === 1;
    const body = even(day) ? pickSeq(BODY_SIMPLE, ADDED.BODY_SIMPLE, 44, day, even) : pickSeq(BODY_COGNI, ADDED.BODY_COGNI, 55, day, odd);

    return {
      key: key,
      remember: remember,
      body: body,
      questions: [
        toQuestion("なつかしクイズ", pickSeq(NATSUKASHI, ADDED.NATSUKASHI, 11, day), rng),
        toQuestion("ことばクイズ", pickSeq(KOTOBA, ADDED.KOTOBA, 22, day), rng),
        toQuestion("おかいもの", makeShopping(rng), rng),
        toQuestion("なかまはずれ", pickSeq(NAKAMA, ADDED.NAKAMA, 33, day), rng),
        toQuestion("思い出しクイズ", memoryQ, rng, (c) => '<span class="e">' + emojiOf[c] + "</span>" + c),
      ],
    };
  }

  // ---------- 記録（この端末の中だけに保存） ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function save(data) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) { /* 保存できなくても続ける */ }
  }
  // 記録は日ごとに days[日付] = { score, body } で残す（スタンプ帳とおかずに使う）
  function migrate(data) {
    if (!data.days) {
      data.days = {};
      if (data.lastDone) data.days[data.lastDone] = { score: data.lastScore || 0, body: !!data.bodyDone };
    }
    return data;
  }
  function count(data) {
    return Object.keys(data.days || {}).length;
  }
  function finish(key, score, bodyDone) {
    const data = migrate(load());
    if (data.lastDone !== key) {
      const y = new Date(); y.setDate(y.getDate() - 1);
      data.streak = data.lastDone === dateKey(y) ? (data.streak || 0) + 1 : 1;
      data.lastDone = key;
      data.lastScore = score;
      data.bodyDone = bodyDone;
      data.days[key] = { score: score, body: bodyDone };
      save(data);
      syncNow(); // サーバーにも送る（つながらなくても、次に開いたときにまとめて送る）
    }
    return data;
  }

  // ---------- お楽しみ：月ごとの はんこ・表彰状 ----------
  function monthPrefix(y, m) { return y + "-" + String(m + 1).padStart(2, "0") + "-"; }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function monthCount(data, y, m) {
    const p = monthPrefix(y, m);
    return Object.keys(data.days || {}).filter((k) => k.indexOf(p) === 0).length;
  }
  // その月にもらった はんこ・表彰（数の少ない順）
  function awardsFor(data, y, m) {
    const c = monthCount(data, y, m);
    const got = AWARDS.filter((a) => c >= a.at);
    if (c === daysInMonth(y, m)) got.push(KAIKIN);
    return got;
  }
  // 今日の分で新しくもらえたもの（なければ null）
  function newAward(data, y, m) {
    const c = monthCount(data, y, m);
    if (c === daysInMonth(y, m)) return KAIKIN;
    return AWARDS.find((a) => a.at === c) || null;
  }
  // 次の目標の文（今月の残り日数で届かないものは出さない）
  function nextGoalText(data, y, m, todayDate) {
    const c = monthCount(data, y, m);
    const left = daysInMonth(y, m) - todayDate; // 明日から月末までの日数
    const next = AWARDS.find((a) => a.at > c);
    if (next && next.at - c <= left) return "あと " + (next.at - c) + "回で「" + next.n + "」";
    if (c === todayDate && left > 0) return "このまま月末まで毎日で「" + KAIKIN.n + "」";
    return "";
  }
  function hankoHtml(a, small) {
    if (a === KAIKIN) return '<div class="hanko kaikin' + (small ? " small" : "") + '"><span>皆勤</span></div>';
    return '<div class="hanko' + (small ? " small" : "") + '">' + a.lines.map((l) => "<span>" + l + "</span>").join("") + "</div>";
  }
  function awardHtml(a, y, m) {
    if (a === KAIKIN) {
      return '<div class="certificate"><p class="ctitle">皆 勤 賞</p>' +
        "<p>" + y + "年" + (m + 1) + "月の毎朝、<br>かかさず頭の体操を<br>続けられました。<br>ここに表彰します。</p>" +
        '<div class="cfoot">' + hankoHtml(a, true) + '<p class="cfrom">あたまの朝ごはん</p></div></div>';
    }
    return '<div class="award">' + hankoHtml(a) + "<p>" + (m + 1) + "月の「" + esc(a.n) + "」を<br>もらいました！</p></div>";
  }

  // ---------- 画面 ----------
  const now = new Date();
  const today = buildToday(now);
  const total = today.questions.length;
  let index = 0;
  let score = 0;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  let screen = "home"; // 今表示している画面（記録が届いたときに描き直すため）
  function show(html, name) {
    screen = name || "other";
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }
  function on(id, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  }
  const dateText = (now.getMonth() + 1) + "月" + now.getDate() + "日（" + WEEK[now.getDay()] + "）";

  function home() {
    const data = migrate(load());
    if (data.lastDone === today.key) return done(data);
    const c = monthCount(data, now.getFullYear(), now.getMonth());
    const n = count(data);
    show(
      '<p class="date">' + dateText + "</p>" +
      "<h1>あたまの朝ごはん</h1>" +
      '<div class="hero" aria-hidden="true">🍚</div>' +
      '<p class="lead">今日の5問をどうぞ。<br>3分ほどで終わります。</p>' +
      (c ? '<p class="lead">今月は <b>' + c + "回</b> いただきました</p>" : "") +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="start">はじめる</button>' +
      (n ? '<button class="btn btn-sub" id="stamps">スタンプ帳を見る</button>' : ""),
      "home"
    );
    on("start", memorize);
    on("stamps", () => stamps(0, home));
  }

  function memorize() {
    show(
      '<p class="qlabel">はじめに</p>' +
      "<h2>この3つを覚えておいてください。<br>さいごに聞きます。</h2>" +
      '<div class="memory">' +
      today.remember.map((m) => '<div><div class="e" aria-hidden="true">' + m.e + '</div><div class="n">' + m.n + "</div></div>").join("") +
      "</div>" +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="ok">覚えました</button>'
    );
    on("ok", question);
  }

  function question() {
    const q = today.questions[index];
    const dots = today.questions.map((_, i) => "<span class=\"" + (i < index ? "done" : i === index ? "now" : "") + "\"></span>").join("");
    const label = (c) => (q.render ? q.render(c) : esc(c));
    show(
      '<div class="progress" aria-hidden="true">' + dots + "</div>" +
      '<p class="qlabel">' + (index + 1) + "問目 ／ " + total + "問　" + esc(q.label) + "</p>" +
      "<h2>" + esc(q.q) + "</h2>" +
      q.choices.map((c, i) => '<button class="choice" data-i="' + i + '">' + label(c) + "</button>").join("") +
      '<p class="feedback" id="fb"></p>' +
      '<div id="next"></div>'
    );
    app.querySelectorAll(".choice").forEach((btn) => {
      btn.addEventListener("click", () => answer(q, btn));
    });
  }

  function answer(q, picked) {
    const buttons = app.querySelectorAll(".choice");
    const chosen = q.choices[Number(picked.dataset.i)];
    const ok = chosen === q.answer;
    if (ok) score++;
    buttons.forEach((b) => {
      b.disabled = true;
      if (q.choices[Number(b.dataset.i)] === q.answer) b.classList.add("correct");
      else if (b === picked) b.classList.add("picked-wrong");
    });
    const fb = document.getElementById("fb");
    if (ok) {
      fb.className = "feedback good";
      fb.innerHTML = "せいかい！";
    } else {
      fb.className = "feedback soft";
      fb.innerHTML = "おしい！<small>こたえは「" + esc(q.answer) + "」です</small>";
    }
    const last = index === total - 1;
    document.getElementById("next").innerHTML =
      '<button class="btn btn-main" id="go">つぎへ</button>';
    on("go", () => {
      index++;
      if (last) body();
      else question();
    });
    document.getElementById("go").scrollIntoView({ behavior: "smooth", block: "end" });
  }

  function body() {
    const b = today.body;
    show(
      '<p class="qlabel">さいごに　からだの時間</p>' +
      '<div class="hero small" aria-hidden="true">' + b.icon + "</div>" +
      "<h2>" + esc(b.title) + "</h2>" +
      '<ol class="steps">' + b.steps.map((s) => "<li>" + esc(s) + "</li>").join("") + "</ol>" +
      '<p class="note">' + esc(b.note || "ふらつくときは座ったままで。痛いときはお休みしましょう。") + "</p>" +
      '<p class="source">参考：<a href="' + b.src.url + '" target="_blank" rel="noopener">' + esc(b.src.name) + "</a></p>" +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="did">できた！</button>' +
      '<button class="btn btn-sub" id="skip">今日はお休みする</button>'
    );
    on("did", () => done(finish(today.key, score, true)));
    on("skip", () => done(finish(today.key, score, false)));
  }

  // ---------- LINE（LIFF） ----------
  // LINEの中で開かれたときは、LINEの「送る相手を選ぶ」画面で家族に送る。
  // それ以外（ふつうのブラウザ）では、LINEの共有画面を開くリンクにする。
  let liffReady = false;
  function initLiff() {
    if (typeof LIFF_ID === "undefined" || !LIFF_ID || !window.liff) return;
    window.liff.init({ liffId: LIFF_ID })
      .then(() => {
        liffReady = true;
        // サーバーの記録を取り込み、はじめの画面なら描き直す
        syncNow().then((changed) => { if (changed && screen === "home") home(); });
      })
      .catch(() => { /* 失敗してもふつうのWebページとして動かす */ });
  }
  function canPickTarget() {
    return liffReady && window.liff.isInClient() && window.liff.isApiAvailable("shareTargetPicker");
  }
  function appUrl() {
    // LIFFならLINEの中で開くURLを送る（受け取った家族もLINEの中で開ける）
    return (typeof LIFF_ID !== "undefined" && LIFF_ID) ? "https://liff.line.me/" + LIFF_ID : location.origin + location.pathname;
  }

  // 家族に送る文には正解数を入れない（点数を見せて気落ちさせないため）
  function shareText(data) {
    const y = now.getFullYear(), m = now.getMonth();
    const c = monthCount(data, y, m);
    const a = newAward(data, y, m);
    return "今日の「あたまの朝ごはん」いただきました🍚" +
      (data.bodyDone ? "\n体操もしました💪" : "") +
      "\n今月 " + c + "回目" +
      (a ? "\n" + (m + 1) + "月の「" + a.n + "」をもらいました🎖" : "") +
      "\n" + appUrl();
  }

  function done(data) {
    const y = now.getFullYear(), m = now.getMonth();
    const c = monthCount(data, y, m);
    const a = newAward(data, y, m);
    const goal = nextGoalText(data, y, m, now.getDate());
    const text = shareText(data);
    const lineUrl = "https://line.me/R/share?text=" + encodeURIComponent(text);
    show(
      '<p class="date">' + dateText + "</p>" +
      "<h1>ごちそうさまでした！</h1>" +
      (a ? awardHtml(a, y, m) : '<div class="hero small" aria-hidden="true">😊</div>') +
      '<p class="lead">今月 <b>' + c + "回目</b> の朝ごはん" + (goal ? "<br><small>" + esc(goal) + "</small>" : "") + "</p>" +
      // 正解数は端末の中にだけある（ほかの端末で解いた日は出さない）
      (data.lastScore != null
        ? '<div class="card"><p class="big">' + total + "問中 " + data.lastScore + "問 せいかい</p>" +
          (data.bodyDone ? "<p>からだの体操も できました💪</p>" : "") + "</div>"
        : "") +
      '<div class="spacer"></div>' +
      '<p class="feedback good" id="sent"></p>' +
      '<a class="btn btn-line" id="share" href="' + lineUrl + '" target="_blank" rel="noopener">家族にLINEで送る</a>' +
      '<button class="btn btn-sub" id="stamps">スタンプ帳を見る</button>'
    );
    on("stamps", () => stamps(0, () => done(data)));
    on("share", (ev) => {
      if (!canPickTarget()) return; // ふつうのリンクとして共有画面を開く
      ev.preventDefault();
      window.liff.shareTargetPicker([{ type: "text", text: text }], { isMultiple: true })
        .then((res) => {
          if (res) document.getElementById("sent").textContent = "送りました！";
        })
        .catch(() => { location.href = lineUrl; });
    });
  }

  // ---------- スタンプ帳（月ごとのカレンダー） ----------
  function stamps(offset, back) {
    const data = migrate(load());
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const y = first.getFullYear(), m = first.getMonth();
    const daysIn = new Date(y, m + 1, 0).getDate();
    let cells = WEEK.map((w, i) => '<div class="wd' + (i === 0 ? " sun" : i === 6 ? " sat" : "") + '">' + w + "</div>").join("");
    for (let i = 0; i < first.getDay(); i++) cells += "<div></div>";
    let mc = 0;
    for (let d = 1; d <= daysIn; d++) {
      const key = dateKey(new Date(y, m, d));
      const got = data.days && data.days[key];
      if (got) mc++;
      cells += '<div class="day' + (got ? " got" : "") + (key === today.key ? " today" : "") + '">' +
        '<span class="num">' + d + "</span>" + (got ? '<span class="stamp" aria-label="いただきました">🍚</span>' : "") + "</div>";
    }
    const hasPrev = Object.keys(data.days || {}).some((k) => k < dateKey(first));
    show(
      "<h1>スタンプ帳</h1>" +
      '<div class="monthbar">' +
      (hasPrev ? '<button class="mbtn" id="prev">◀ 前の月</button>' : "<span></span>") +
      "<b>" + y + "年 " + (m + 1) + "月</b>" +
      (offset < 0 ? '<button class="mbtn" id="next">次の月 ▶</button>' : "<span></span>") +
      "</div>" +
      '<div class="cal">' + cells + "</div>" +
      '<p class="lead">この月は <b>' + mc + "回</b>" +
      (offset === 0 && nextGoalText(data, y, m, now.getDate()) ? "<br><small>" + esc(nextGoalText(data, y, m, now.getDate())) + "</small>" : "") + "</p>" +
      (awardsFor(data, y, m).length ? '<div class="hankos">' + awardsFor(data, y, m).map((a) => hankoHtml(a, true)).join("") + "</div>" : "") +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="back">もどる</button>' +
      '<button class="btn btn-sub small" id="erase">記録を消したいとき</button>',
      "stamps"
    );
    on("prev", () => stamps(offset - 1, back));
    on("next", () => stamps(offset + 1, back));
    on("back", back);
    on("erase", () => eraseConfirm(() => stamps(offset, back)));
  }

  // ---------- 記録を消す ----------
  function eraseConfirm(back) {
    show(
      "<h1>記録を消す</h1>" +
      '<p class="lead">これまでの<b>スタンプと、はんこを<br>すべて消します。</b></p>' +
      '<p class="note">消した記録は、もとに戻せません。<br>サーバーに保存した記録も消えます。</p>' +
      '<p class="feedback soft" id="erasemsg"></p>' +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="keep">消さずにもどる</button>' +
      '<button class="btn btn-danger" id="doerase">すべて消す</button>',
      "erase"
    );
    on("keep", back);
    on("doerase", () => {
      const btn = document.getElementById("doerase");
      btn.disabled = true;
      eraseServer().then((ok) => {
        if (!ok) {
          btn.disabled = false;
          document.getElementById("erasemsg").textContent = "いまは消せませんでした。時間をおいて、もう一度お試しください。";
          return;
        }
        try { localStorage.removeItem(STORE_KEY); } catch (e) { /* 何もしない */ }
        home();
      });
    });
  }

  // ---------- 記録をサーバーにも保存する ----------
  // LINEの中で開いたときだけ。LINEの本人確認（IDトークン）を付けて送る。
  // 送るのは「いただいた日」だけ（正解数・体操をしたかは送らない。スタンプとはんこには日付しか使わないため）。
  function apiReady() {
    return typeof API_URL !== "undefined" && API_URL && liffReady && window.liff.isLoggedIn() && !!window.liff.getIDToken();
  }
  function syncNow() {
    if (!apiReady()) return Promise.resolve(false);
    const data = migrate(load());
    const days = Object.keys(data.days);
    return fetch(API_URL + "/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: window.liff.getIDToken(), days: days }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!res || !res.days) return false;
        // サーバーにだけある日（機種変更・別の端末）を端末に取り込む
        // （返事は日付の一覧。古い形の { 日付: 1 } にも対応）
        const serverDays = Array.isArray(res.days) ? res.days : Object.keys(res.days);
        const d = migrate(load());
        let changed = false;
        serverDays.forEach((k) => {
          if (typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && !d.days[k]) {
            d.days[k] = { score: null, body: false };
            changed = true;
          }
        });
        const keys = Object.keys(d.days).sort();
        const latest = keys[keys.length - 1];
        if (latest && (!d.lastDone || latest > d.lastDone)) {
          d.lastDone = latest;
          d.lastScore = d.days[latest].score;
          d.bodyDone = d.days[latest].body;
          changed = true;
        }
        if (changed) save(d);
        return changed;
      })
      .catch(() => false);
  }
  function eraseServer() {
    if (typeof API_URL === "undefined" || !API_URL) return Promise.resolve(true); // サーバーを使っていない
    if (!apiReady()) return Promise.resolve(false); // LINEの外では、サーバーの記録を消せない
    return fetch(API_URL + "/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: window.liff.getIDToken() }),
    })
      .then((r) => r.ok)
      .catch(() => false);
  }

  initLiff();
  home();
})();
