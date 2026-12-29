/* 青沐咖啡器材 同業價格追蹤：比價表、今日變動、走勢圖、排程紀錄、匯出 CSV。 */
(function () {
  "use strict";
  var P = window.PriceData;
  var data = P.build(new Date());
  var N = data.days.length;
  var STORE_NAME = {}; data.stores.forEach(function (s) { STORE_NAME[s.id] = s.name; });
  var COLORS = { ours: "#257de0", a: "#f47230", b: "#00b894", c: "#f2a600" };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(n) { return "NT$" + Math.round(n).toLocaleString("en-US"); }
  function pct(n) { return (n > 0 ? "+" : "") + n.toFixed(1) + "%"; }
  function md(d) { return +d.slice(5, 7) + "/" + +d.slice(8, 10); }
  var toastTimer;
  function toast(m) { var t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3000); }

  // ---------- 分頁 ----------
  function showTab(name) {
    $$(".tab").forEach(function (b) { var on = b.getAttribute("data-tab") === name; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    $$(".pane").forEach(function (p) { p.classList.toggle("on", p.id === "tab-" + name); });
    var tb = $("#t-" + name); if (tb) document.title = tb.textContent + "｜青沐咖啡器材";
    if (name === "trend") drawChart();
    window.scrollTo(0, 0);
  }
  $$(".tab").forEach(function (b) { b.addEventListener("click", function () { showTab(b.getAttribute("data-tab")); }); });
  $(".tabs").addEventListener("keydown", function (e) {
    var tabs = $$(".tab"), i = tabs.indexOf(document.activeElement); if (i < 0) return;
    var j = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i + tabs.length - 1) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (j < 0) return; e.preventDefault(); tabs[j].focus(); tabs[j].click();
  });

  // ---------- 今日比價 ----------
  var chg = P.changes(data);
  var rows = data.products.map(function (p) { var c = P.compare(p); return { p: p, c: c }; });

  function renderKpis() {
    var high = rows.filter(function (r) { return r.c.gapPct > 0; }).length;
    var promo = chg.filter(function (x) { return x.store.id !== "ours" && x.pct < 0; }).length;
    var k = [
      ["追蹤商品", data.products.length + " 項", "× 3 家同業"],
      ["今天價格變動", chg.length + " 筆", "其中 " + promo + " 筆是同業降價"],
      ["本店較貴", high + " 項", "對比同業最低價"],
      ["最近一次抓取", "今天 08:00", data.runs[0].items + " 筆、" + data.runs[0].seconds + " 秒"]
    ];
    $("#kpis").innerHTML = k.map(function (x) { return '<div class="kpi"><span>' + esc(x[0]) + "</span><b>" + esc(x[1]) + "</b><small>" + esc(x[2]) + "</small></div>"; }).join("");
  }

  function renderChanges() {
    $("#chg-sub").textContent = md(data.days[N - 2]) + " → " + md(data.days[N - 1]);
    $("#changes").innerHTML = chg.length ? chg.map(function (x) {
      var down = x.pct < 0;
      return '<li><span class="arrow ' + (down ? "down" : "up") + '" aria-hidden="true">' + (down ? "▼" : "▲") + "</span>" +
        '<div><b>' + esc(x.product.name) + '</b><small>' + esc(x.store.name) + "：" + money(x.from) + " → " + money(x.to) + "</small></div>" +
        '<span class="pct ' + (down ? "down" : "up") + '">' + (down ? "降價 " : "漲價 ") + pct(x.pct) + "</span></li>";
    }).join("") : '<li class="muted">今天沒有價格變動</li>';
  }

  function renderWorst() {
    var list = rows.filter(function (r) { return r.c.gapPct > 0; }).sort(function (a, b) { return b.c.gapPct - a.c.gapPct; }).slice(0, 5);
    $("#worst").innerHTML = list.length ? list.map(function (r) {
      return "<li><span>" + esc(r.p.name) + '</span><span class="gap' + (r.c.gapPct >= 10 ? " big" : "") + '">貴 ' + r.c.gapPct.toFixed(1) + "%</span><small>" +
        STORE_NAME[r.c.minStore] + " " + money(r.c.minPrice) + "，本店 " + money(r.c.ours) + "</small></li>";
    }).join("") : '<li class="muted">本店每項都是最低價</li>';
  }

  var sortKey = "gap", sortDir = -1;
  function renderTable() {
    var q = $("#q").value.trim().toLowerCase(), only = $("#onlyhigh").checked;
    var list = rows.filter(function (r) { return (!q || r.p.name.toLowerCase().indexOf(q) >= 0 || r.p.cat.indexOf(q) >= 0) && (!only || r.c.gapPct > 0); });
    list.sort(function (x, y) {
      var a, b;
      if (sortKey === "name") { a = x.p.name; b = y.p.name; return sortDir * a.localeCompare(b, "zh-Hant"); }
      if (sortKey === "gap") { a = x.c.gapPct; b = y.c.gapPct; } else { a = x.p.prices[sortKey][N - 1]; b = y.p.prices[sortKey][N - 1]; }
      return sortDir * (a - b);
    });
    $$("#table th button").forEach(function (b) {
      var k = b.getAttribute("data-sort"), th = b.parentNode;
      th.setAttribute("aria-sort", k === sortKey ? (sortDir > 0 ? "ascending" : "descending") : "none");
      b.setAttribute("data-dir", k === sortKey ? (sortDir > 0 ? "↑" : "↓") : "");
    });
    $("#tbody").innerHTML = list.length ? list.map(function (r) {
      var cells = ["a", "b", "c"].map(function (k) {
        var v = r.p.prices[k][N - 1], prev = r.p.prices[k][N - 2];
        var mark = v !== prev ? '<i class="' + (v < prev ? "down" : "up") + '" title="今天' + (v < prev ? "降價" : "漲價") + '">' + (v < prev ? "▼" : "▲") + "</i>" : "";
        return '<td class="num' + (k === r.c.minStore ? " min" : "") + '">' + mark + money(v) + "</td>";
      }).join("");
      var g = r.c.gapPct;
      return "<tr><th scope=\"row\">" + esc(r.p.name) + '<small>' + esc(r.p.cat) + "</small></th>" +
        '<td class="num">' + money(r.c.ours) + "</td>" + cells +
        '<td class="num"><span class="gap' + (g >= 10 ? " big" : g > 0 ? "" : " ok") + '">' + (g > 0 ? "貴 " + g.toFixed(1) + "%" : g < 0 ? "便宜 " + (-g).toFixed(1) + "%" : "一樣") + "</span></td>" +
        '<td><button type="button" class="link" data-trend="' + r.p.id + '" aria-label="' + esc(r.p.name) + ' 的價格走勢">走勢 →</button></td></tr>';
    }).join("") : '<tr><td colspan="7" class="muted center">沒有符合的商品</td></tr>';
  }
  $("#q").addEventListener("input", renderTable);
  $("#onlyhigh").addEventListener("change", renderTable);
  $("#table thead").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-sort]"); if (!b) return;
    var k = b.getAttribute("data-sort");
    if (k === sortKey) sortDir = -sortDir; else { sortKey = k; sortDir = k === "name" ? 1 : -1; }
    renderTable(); b.focus();
  });
  $("#tbody").addEventListener("click", function (e) {
    var b = e.target.closest("[data-trend]"); if (!b) return;
    $("#prod").value = b.getAttribute("data-trend"); showTab("trend"); $("#t-trend").focus();
  });

  // 每一格都處理逗號、引號，開頭是 = + - @ 的加 '，避免 Excel 當成公式
  function cell(v) { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  // Excel 打得開的 CSV：加 BOM，中文才不會亂碼
  $("#export").addEventListener("click", function () {
    var head = ["日期", "商品編號", "商品", "分類", "本店", STORE_NAME.a, STORE_NAME.b, STORE_NAME.c, "同業最低價", "對最低價(%)"];
    var lines = [head.join(",")].concat(rows.map(function (r) {
      return [data.days[N - 1], r.p.id, r.p.name, r.p.cat, r.c.ours, r.p.prices.a[N - 1], r.p.prices.b[N - 1], r.p.prices.c[N - 1], r.c.minPrice, r.c.gapPct.toFixed(1)].map(cell).join(",");
    }));
    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "比價_" + data.days[N - 1] + ".csv";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("已下載比價表（" + rows.length + " 項）");
  });

  // ---------- 走勢圖 ----------
  $("#prod").innerHTML = data.products.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + "</option>"; }).join("");
  $("#legend").innerHTML = data.stores.map(function (s) { return '<li><i style="background:' + COLORS[s.id] + '"></i>' + esc(s.name) + "</li>"; }).join("");
  $("#prod").addEventListener("change", drawChart);

  var cur = null, geo = null, hoverIdx = null;
  function niceTicks(min, max, count) {
    if (!(max > min)) max = min + 1;
    var span = max - min, step = Math.pow(10, Math.floor(Math.log10(span / count)));
    [1, 2, 5, 10].some(function (m) { if (span / (step * m) <= count) { step *= m; return true; } return false; });
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (var v = lo; v <= hi + 1e-9; v += step) out.push(v);
    return out;
  }

  function drawChart() {
    var p = data.products.filter(function (x) { return x.id === $("#prod").value; })[0] || data.products[0];
    cur = p;
    var box = $("#chartbox"), W = Math.max(300, box.clientWidth), small = W < 560;
    var H = small ? 260 : 320, m = { l: small ? 52 : 64, r: small ? 74 : 104, t: 14, b: 30 };
    var all = []; data.stores.forEach(function (s) { all = all.concat(p.prices[s.id]); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.12 || hi * 0.05;
    var ticks = niceTicks(lo - pad, hi + pad, small ? 4 : 5);
    var y0 = ticks[0], y1 = ticks[ticks.length - 1];
    var x = function (i) { return m.l + (W - m.l - m.r) * i / (N - 1); };
    var y = function (v) { return m.t + (H - m.t - m.b) * (1 - (v - y0) / (y1 - y0)); };
    geo = { x: x, y: y, W: W, H: H, m: m };
    var svg = '<title id="chart-title">' + esc(p.name) + " 30 天價格走勢</title>";
    ticks.forEach(function (t) {
      svg += '<line class="gridl" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
        '<text class="axis" x="' + (m.l - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + t.toLocaleString("en-US") + "</text>";
    });
    for (var i = 0; i < N; i += 7) {
      var xi = N - 1 - i;
      svg += '<text class="axis" x="' + x(xi) + '" y="' + (H - 8) + '" text-anchor="middle">' + md(data.days[xi]) + "</text>";
    }
    // 價格會維持到下一次變動，所以畫成階梯線
    var ends = [];
    data.stores.slice().reverse().forEach(function (s) {
      var arr = p.prices[s.id], d = "M" + x(0) + "," + y(arr[0]);
      for (var k = 1; k < N; k++) d += "H" + x(k) + "V" + y(arr[k]);
      svg += '<path class="ln" d="' + d + '" stroke="' + COLORS[s.id] + '"' + (s.id === "ours" ? ' stroke-width="2.5"' : "") + "/>";
      ends.push({ s: s, y: y(arr[N - 1]), v: arr[N - 1] });
    });
    // 線尾直接標名稱，太近就往上下推開
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var j = 1; j < ends.length; j++) ends[j].y = Math.max(ends[j].y, ends[j - 1].y + 15);
    ends[ends.length - 1].y = Math.min(ends[ends.length - 1].y, H - m.b);
    for (j = ends.length - 2; j >= 0; j--) ends[j].y = Math.min(ends[j].y, ends[j + 1].y - 15);
    ends.forEach(function (e) {
      svg += '<circle cx="' + x(N - 1) + '" cy="' + y(e.v) + '" r="4" fill="' + COLORS[e.s.id] + '" stroke="#fff" stroke-width="2"/>' +
        '<text class="endl" x="' + (x(N - 1) + 8) + '" y="' + (e.y + 4) + '">' + esc(e.s.name) + "</text>";
    });
    svg += '<line id="xh" class="xh" y1="' + m.t + '" y2="' + (H - m.b) + '" x1="-10" x2="-10"/><g id="hdots"></g>';
    svg += '<rect class="hit" x="' + m.l + '" y="0" width="' + (W - m.l - m.r) + '" height="' + H + '"/>';
    var el = $("#chart");
    el.setAttribute("viewBox", "0 0 " + W + " " + H); el.setAttribute("width", W); el.setAttribute("height", H);
    el.innerHTML = svg;
    hideTip();
    renderTrendText(p);
  }

  function renderTrendText(p) {
    var c = P.compare(p);
    var promos = 0; ["a", "b", "c"].forEach(function (k) { for (var i = 1; i < N; i++) if (p.prices[k][i] < p.prices[k][i - 1]) promos++; });
    $("#trend-sum").textContent = "今天最低：" + STORE_NAME[c.minStore] + " " + money(c.minPrice) + "；本店 " + money(c.ours) + "（" + (c.gapPct > 0 ? "貴 " + c.gapPct.toFixed(1) + "%" : c.gapPct < 0 ? "便宜 " + (-c.gapPct).toFixed(1) + "%" : "一樣") + "）。30 天內同業降價 " + promos + " 次。";
    var head = "<thead><tr><th scope=\"col\">日期</th>" + data.stores.map(function (s) { return '<th scope="col" class="num">' + esc(s.name) + "</th>"; }).join("") + "</tr></thead>";
    var body = "<tbody>" + data.days.map(function (d, i) { return '<tr><th scope="row">' + md(d) + "</th>" + data.stores.map(function (s) { return '<td class="num">' + money(p.prices[s.id][i]) + "</td>"; }).join("") + "</tr>"; }).slice().reverse().join("") + "</tbody>";
    $("#trend-table").innerHTML = head + body;
  }

  function showAt(i) {
    if (!geo || !cur) return;
    i = Math.max(0, Math.min(N - 1, i)); hoverIdx = i;
    var x = geo.x(i), xh = $("#xh"); xh.setAttribute("x1", x); xh.setAttribute("x2", x);
    $("#hdots").innerHTML = data.stores.map(function (s) {
      return '<circle cx="' + x + '" cy="' + geo.y(cur.prices[s.id][i]) + '" r="4.5" fill="' + COLORS[s.id] + '" stroke="#fff" stroke-width="2"/>';
    }).join("");
    var tip = $("#tip");
    tip.innerHTML = "<b>" + md(data.days[i]) + "</b>" + data.stores.map(function (s) {
      return '<div><i style="background:' + COLORS[s.id] + '"></i><span>' + esc(s.name) + "</span><em>" + money(cur.prices[s.id][i]) + "</em></div>";
    }).join("");
    tip.hidden = false;
    var bw = $("#chartbox").clientWidth, tw = tip.offsetWidth;
    var sc = $("#chart").getBoundingClientRect().width / geo.W, px = x * sc;
    var left = px + 14; if (left + tw > bw) left = px - tw - 14; if (left < 0) left = 0;
    tip.style.left = left + "px"; tip.style.top = (geo.m.t * sc + 4) + "px";
  }
  function hideTip() { $("#tip").hidden = true; hoverIdx = null; var xh = $("#xh"); if (xh) { xh.setAttribute("x1", -10); xh.setAttribute("x2", -10); } var h = $("#hdots"); if (h) h.innerHTML = ""; }
  function idxFromEvent(e) {
    var r = $("#chart").getBoundingClientRect();
    var px = (e.clientX - r.left) * (geo.W / r.width);
    return Math.round((px - geo.m.l) / (geo.W - geo.m.l - geo.m.r) * (N - 1));
  }
  $("#chart").addEventListener("pointermove", function (e) { if (geo) showAt(idxFromEvent(e)); });
  $("#chart").addEventListener("pointerdown", function (e) { if (geo) showAt(idxFromEvent(e)); });
  $("#chart").addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") hideTip(); });
  $("#chart").setAttribute("tabindex", "0");
  $("#chart").addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); showAt((hoverIdx == null ? N - 1 : hoverIdx) + (e.key === "ArrowRight" ? 1 : -1)); }
    if (e.key === "Escape") hideTip();
  });
  $("#chart").addEventListener("focus", function () { if (hoverIdx == null) showAt(N - 1); });
  $("#chart").addEventListener("blur", hideTip);
  var rt, lastW = 0; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { var w = $("#chartbox").clientWidth; if ($("#tab-trend").classList.contains("on") && w !== lastW) { lastW = w; drawChart(); } }, 150); });

  // ---------- 排程紀錄 ----------
  $("#runs-body").innerHTML = data.runs.map(function (r) {
    var st = r.errors ? '<span class="st warn">部分失敗</span>' : r.retries ? '<span class="st amber">重試後成功</span>' : '<span class="st ok">成功</span>';
    return "<tr><th scope=\"row\">" + md(r.date) + "</th><td>" + r.time + '</td><td class="num">' + r.pages + '</td><td class="num">' + r.items + '</td><td class="num">' + r.seconds + "</td><td>" + st + "</td><td>" + esc(r.note || "—") + "</td></tr>";
  }).join("");

  $("#lastrun").textContent = "最近更新 " + md(data.runs[0].date) + " " + data.runs[0].time;
  renderKpis(); renderChanges(); renderWorst(); renderTable();
})();
