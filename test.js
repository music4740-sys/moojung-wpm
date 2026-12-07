/* Moojung reading speed test - vanilla JS, no network calls. Reads window.WPM_DATA. */
(function () {
  "use strict";
  var D = window.WPM_DATA;
  if (!D) return;
  var U = D.ui, KO = D.lang === "ko";
  var $ = function (id) { return document.getElementById(id); };
  var stages = { start: $("stage-start"), read: $("stage-read"), quiz: $("stage-quiz"), result: $("stage-result") };
  var cur = null, t0 = 0, hiddenAt = 0, hiddenMs = 0, timerId = 0, lastResult = null;

  function show(name) {
    Object.keys(stages).forEach(function (k) { stages[k].hidden = k !== name; });
  }
  function rand(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = rand(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function size(text) { return KO ? text.replace(/\s/g, "").length : text.trim().split(/\s+/).length; }
  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function nowMs() { return performance.now(); }

  document.addEventListener("visibilitychange", function () {
    if (!cur) return;
    if (document.hidden) hiddenAt = nowMs(); else if (hiddenAt) { hiddenMs += nowMs() - hiddenAt; hiddenAt = 0; }
  });

  function pick() {
    var last = -1;
    try { last = parseInt(sessionStorage.getItem("wpm_last"), 10); } catch (e) {}
    var i, tries = 0;
    do { i = rand(D.passages.length); tries++; } while (i === last && tries < 20);
    try { sessionStorage.setItem("wpm_last", String(i)); } catch (e) {}
    return D.passages[i];
  }

  function start() {
    cur = pick(); hiddenMs = 0; hiddenAt = 0;
    $("passage-title").textContent = cur.title;
    $("passage").textContent = cur.text;
    show("read");
    t0 = nowMs();
    clearInterval(timerId);
    timerId = setInterval(function () { $("clock").textContent = ((nowMs() - t0 - hiddenMs) / 1000).toFixed(1) + (KO ? "초" : " s"); }, 100);
    $("finish").focus({ preventScroll: true });
    window.scrollTo({ top: stages.read.getBoundingClientRect().top + window.pageYOffset - 70, behavior: "auto" });
  }

  function finish() {
    clearInterval(timerId);
    if (hiddenAt) { hiddenMs += nowMs() - hiddenAt; hiddenAt = 0; }
    var sec = Math.max(0.001, (nowMs() - t0 - hiddenMs) / 1000);
    cur.sec = sec;
    renderQuiz();
    show("quiz");
    $("quiz-title").focus({ preventScroll: true });
    window.scrollTo({ top: stages.quiz.getBoundingClientRect().top + window.pageYOffset - 70, behavior: "auto" });
  }

  function renderQuiz() {
    var box = $("quiz-items"); box.textContent = ""; $("quiz-err").textContent = "";
    cur.order = cur.qs.map(function (q) { return shuffle(q.o.map(function (txt, i) { return { txt: txt, ok: i === q.a }; })); });
    cur.qs.forEach(function (q, qi) {
      var fs = document.createElement("fieldset"); fs.className = "q";
      var lg = document.createElement("legend");
      lg.textContent = U.q_n.replace("{n}", qi + 1).replace("{t}", cur.qs.length) + ": " + q.q;
      fs.appendChild(lg);
      cur.order[qi].forEach(function (opt, oi) {
        var id = "q" + qi + "o" + oi;
        var lab = document.createElement("label"); lab.className = "opt"; lab.htmlFor = id;
        var inp = document.createElement("input"); inp.type = "radio"; inp.name = "q" + qi; inp.id = id; inp.value = String(oi);
        var sp = document.createElement("span"); sp.textContent = opt.txt;
        lab.appendChild(inp); lab.appendChild(sp); fs.appendChild(lab);
      });
      box.appendChild(fs);
    });
  }

  function submit(e) {
    e.preventDefault();
    var correct = 0, total = cur.qs.length;
    for (var i = 0; i < total; i++) {
      var sel = document.querySelector('input[name="q' + i + '"]:checked');
      if (!sel) { $("quiz-err").textContent = U.pick_all; return; }
      if (cur.order[i][parseInt(sel.value, 10)].ok) correct++;
    }
    result(correct, total);
  }

  function result(correct, total) {
    var count = size(cur.text), min = cur.sec / 60;
    var raw = count / min;
    var tooFast = KO ? (raw > 3500) : (raw > 1500);
    if (cur.sec < 5 || tooFast) {
      show("start"); $("start-msg").textContent = U.too_fast; $("start-btn").focus(); return;
    }
    $("start-msg").textContent = "";
    var acc = correct / total, eff = raw * acc;
    lastResult = { raw: raw, eff: eff, correct: correct, total: total, acc: acc, date: new Date().toISOString().slice(0, 10) };
    $("res-eff").textContent = fmt(eff);
    $("res-raw").textContent = fmt(raw);
    $("res-acc").textContent = correct + "/" + total + " (" + Math.round(acc * 100) + "%)";
    $("res-unit1").textContent = U.unit; $("res-unit2").textContent = U.unit;
    if (KO) { $("res-wordeq").textContent = "(" + (KO ? "영어 단어로 대략 " : "") + fmt(raw / 2.4) + " WPM)"; }
    var lo = KO ? 500 : 200, hi = KO ? 700 : 300;
    var msg = raw < lo ? U.cmp_low : (raw <= hi ? U.cmp_mid : U.cmp_high);
    var extra = correct < 2 ? " " + U.cmp_acc_low : "";
    $("res-cmp").textContent = msg + extra + " " + U.cmp_easy;
    // next step by band (practice suggestion only, no result promises)
    var key = correct < 2 ? "acc" : (raw < lo ? "low" : (raw <= hi ? "mid" : "high"));
    $("next-text").textContent = U["next_" + key];
    $("next-ch").textContent = U["next_" + key + "_ch"];
    saveHistory(lastResult);
    drawCard();
    show("result");
    $("result-title").focus({ preventScroll: true });
    window.scrollTo({ top: stages.result.getBoundingClientRect().top + window.pageYOffset - 70, behavior: "auto" });
  }

  function saveHistory(r) {
    var key = "wpm_hist_" + D.lang, arr = [];
    try { arr = JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) { arr = []; }
    arr.unshift({ d: r.date, r: Math.round(r.raw), e: Math.round(r.eff), c: r.correct, t: r.total });
    arr = arr.slice(0, 5);
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) {}
    var ul = $("hist"); ul.textContent = "";
    arr.forEach(function (x) {
      var li = document.createElement("li");
      li.textContent = x.d + " - " + fmt(x.r) + " " + U.unit + ", " + x.c + "/" + x.t + " -> " + fmt(x.e) + " " + U.unit;
      ul.appendChild(li);
    });
  }

  var FONT = '"Segoe UI","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif';
  function drawCard() {
    var c = $("card"), g = c.getContext("2d"), W = 1200, H = 630;
    g.fillStyle = "#14213d"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#efe4cf"; rr(g, 50, 50, W - 100, H - 100, 28); g.fill();
    g.fillStyle = "#14213d"; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.font = "700 38px " + FONT; g.fillText(U.card_title, 100, 125);
    g.fillStyle = "#14213d"; g.font = "800 190px " + FONT; var big = fmt(lastResult.eff);
    g.fillText(big, 100, 320);
    var w = g.measureText(big).width;
    g.font = "700 52px " + FONT; g.fillStyle = "#8a5a00"; g.fillText(U.unit, 100 + w + 22, 320);
    g.fillStyle = "#23365f"; g.font = "600 34px " + FONT; g.fillText(U.card_adj, 100, 370);
    g.fillStyle = "#14213d"; g.font = "600 36px " + FONT;
    g.fillText(U.card_raw + ": " + fmt(lastResult.raw) + " " + U.unit, 100, 430);
    g.fillText(U.card_comp + ": " + lastResult.correct + "/" + lastResult.total, 100, 478);
    g.fillStyle = "#14213d"; rr(g, 100, 512, 1000, 4, 2); g.fill();
    g.font = "600 28px " + FONT; g.fillStyle = "#14213d";
    var url = location.host + location.pathname;
    g.fillText(U.card_cta + " " + url, 100, 555);
    g.textAlign = "right"; g.fillStyle = "#8a5a00"; g.font = "700 28px " + FONT;
    g.fillText(U.card_by, 1100, 125);
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  function download() {
    $("card").toBlob(function (b) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "reading-speed-result.png";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    }, "image/png");
  }
  function copyImg() {
    var st = $("share-msg");
    if (!navigator.clipboard || !window.ClipboardItem) { st.textContent = U.copy_fail; return; }
    $("card").toBlob(function (b) {
      navigator.clipboard.write([new ClipboardItem({ "image/png": b })]).then(function () { st.textContent = U.copied; }, function () { st.textContent = U.copy_fail; });
    }, "image/png");
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function ics() {
    var d = new Date(); d.setDate(d.getDate() + 28);
    var end = new Date(d.getTime()); end.setDate(end.getDate() + 1);
    var uid = "wpm-" + Date.now() + "-" + rand(1e6) + "@moojung";
    var url = location.origin + (D.base || "/") + D.lang + "/";
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Moojung//Reading Speed Test//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      "UID:" + uid, "DTSTAMP:" + ymd(new Date()) + "T000000Z", "DTSTART;VALUE=DATE:" + ymd(d), "DTEND;VALUE=DATE:" + ymd(end),
      "SUMMARY:" + U.ics_title, "DESCRIPTION:" + U.ics_desc + " " + url, "URL:" + url, "END:VEVENT", "END:VCALENDAR"];
    var blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "reading-speed-retest.ics";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  $("start-btn").addEventListener("click", start);
  $("finish").addEventListener("click", finish);
  $("quiz-form").addEventListener("submit", submit);
  $("dl").addEventListener("click", download);
  $("cp").addEventListener("click", copyImg);
  $("ics").addEventListener("click", ics);
  $("again").addEventListener("click", function () { $("share-msg").textContent = ""; show("start"); $("start-btn").focus(); window.scrollTo({ top: 0 }); });
  $("app").hidden = false;
  var ns = $("app-fallback"); if (ns) ns.hidden = true;
  show("start");

  // test hook (read-only helpers for automated checks)
  window.__wpm = { size: size, passages: D.passages };
})();
