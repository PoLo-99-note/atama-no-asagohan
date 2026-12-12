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
  // 毎日ちがう問題が順番に出るよう、固定の並びから日付で選ぶ
  function pickDaily(pool, salt, day) {
    const order = shuffle(pool, makeRng(salt));
    return order[day % order.length];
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
    const ans = price * count;
    const candidates = shuffle([ans + price, ans - price, ans + 100, ans - 100, ans + 10 * count, ans - 10 * count], rng);
    const wrong = [];
    for (const c of candidates) {
      if (c > 0 && c !== ans && wrong.indexOf(c) < 0 && wrong.length < 3) wrong.push(c);
    }
    const yen = (n) => n.toLocaleString("ja-JP") + "円";
    return {
      q: "1" + it.unit + " " + price + "円の" + it.name + "を " + count + it.unit + " 買うと、ぜんぶでいくら？",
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
    // （1日おきなので、日数を2で割った値で選ぶ。そうしないと偶数番目／奇数番目しか出ない）
    const half = Math.floor(day / 2);
    const body = day % 2 === 0 ? pickDaily(BODY_SIMPLE, 44, half) : pickDaily(BODY_COGNI, 55, half);

    return {
      key: key,
      remember: remember,
      body: body,
      questions: [
        toQuestion("なつかしクイズ", pickDaily(NATSUKASHI, 11, day), rng),
        toQuestion("ことばクイズ", pickDaily(KOTOBA, 22, day), rng),
        toQuestion("おかいもの", makeShopping(rng), rng),
        toQuestion("なかまはずれ", pickDaily(NAKAMA, 33, day), rng),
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
    }
    return data;
  }

  // ---------- お楽しみ：おかずが増える ----------
  function mealsFor(n) { return MEALS.filter((m) => m.at <= n); }
  function nextMeal(n) { return MEALS.find((m) => m.at > n); }
  function newMeal(n) { return MEALS.find((m) => m.at === n); }
  function trayHtml(n) {
    return '<div class="tray" aria-label="' + mealsFor(n).map((m) => m.n).join("、") + '">' +
      mealsFor(n).map((m) => '<span class="dish"><span class="e" aria-hidden="true">' + m.e + "</span>" + m.n + "</span>").join("") +
      "</div>";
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
  function show(html) {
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
    const n = count(data);
    show(
      '<p class="date">' + dateText + "</p>" +
      "<h1>あたまの朝ごはん</h1>" +
      '<div class="hero" aria-hidden="true">🍚</div>' +
      '<p class="lead">今日の5問をどうぞ。<br>3分ほどで終わります。</p>' +
      (n ? '<p class="lead">これまで <b>' + n + "回</b> いただきました</p>" : "") +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="start">はじめる</button>' +
      (n ? '<button class="btn btn-sub" id="stamps">スタンプ帳を見る</button>' : "")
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
      .then(() => { liffReady = true; })
      .catch(() => { /* 失敗してもふつうのWebページとして動かす */ });
  }
  function canPickTarget() {
    return liffReady && window.liff.isInClient() && window.liff.isApiAvailable("shareTargetPicker");
  }
  function appUrl() {
    // LIFFならLINEの中で開くURLを送る（受け取った家族もLINEの中で開ける）
    return (typeof LIFF_ID !== "undefined" && LIFF_ID) ? "https://liff.line.me/" + LIFF_ID : location.origin + location.pathname;
  }

  function shareText(data) {
    const n = count(data);
    const added = newMeal(n);
    return "今日の「あたまの朝ごはん」いただきました🍚\n" +
      total + "問中 " + data.lastScore + "問 せいかい" +
      (data.bodyDone ? "、体操もしました💪" : "") +
      "\nこれまで " + n + "回" +
      (added && n > 1 ? "。朝ごはんに「" + added.n + "」が増えました" + added.e : "") +
      "\n" + appUrl();
  }

  function done(data) {
    const n = count(data);
    const added = newMeal(n);
    const next = nextMeal(n);
    const text = shareText(data);
    const lineUrl = "https://line.me/R/share?text=" + encodeURIComponent(text);
    show(
      '<p class="date">' + dateText + "</p>" +
      "<h1>ごちそうさまでした！</h1>" +
      '<p class="qlabel">' + n + "回目の 朝ごはん</p>" +
      trayHtml(n) +
      (added && n > 1
        ? '<p class="levelup">🎉 「' + esc(added.n) + "」が 増えました！</p>"
        : next ? '<p class="nextmeal">あと ' + (next.at - n) + "回で「" + esc(next.n) + "」が 増えます</p>" : "") +
      '<div class="card"><p class="big">' + total + "問中 " + data.lastScore + "問 せいかい</p>" +
      (data.bodyDone ? "<p>からだの体操も できました💪</p>" : "") + "</div>" +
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
    let monthCount = 0;
    for (let d = 1; d <= daysIn; d++) {
      const key = dateKey(new Date(y, m, d));
      const got = data.days && data.days[key];
      if (got) monthCount++;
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
      '<p class="lead">この月は <b>' + monthCount + "回</b>、これまで <b>" + count(data) + "回</b></p>" +
      '<div class="spacer"></div>' +
      '<button class="btn btn-main" id="back">もどる</button>'
    );
    on("prev", () => stamps(offset - 1, back));
    on("next", () => stamps(offset + 1, back));
    on("back", back);
  }

  initLiff();
  home();
})();
