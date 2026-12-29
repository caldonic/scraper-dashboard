/*
 * 儀表板資料：本店與三家同業 30 天的售價。
 * 用固定亂數種子產生，同一天打開都一樣；日期以「今天」往回推。
 */
(function (root) {
  "use strict";
  var STORES = [
    { id: "ours", name: "本店" },
    { id: "a", name: "好杯器材" },
    { id: "b", name: "慢研手沖" },
    { id: "c", name: "北窗咖啡" }
  ];
  // [品名, 分類, 本店基準價]
  var PRODUCTS = [
    ["細口手沖壺 600ml 不鏽鋼", "手沖", 1280], ["錐形濾杯 02 陶瓷", "手沖", 450], ["玻璃分享壺 500ml", "手沖", 520],
    ["電子秤 計時 0.1g", "手沖", 990], ["錐形濾紙 02 100 入", "耗材", 120], ["手搖磨豆機 不鏽鋼刀盤", "磨豆", 2380],
    ["電動磨豆機 64mm 平刀", "磨豆", 6800], ["法式濾壓壺 350ml", "器具", 690], ["冷萃瓶 1L", "器具", 580],
    ["摩卡壺 3 杯份", "器具", 1150], ["掛式溫度計", "器具", 260], ["拉花鋼杯 350ml", "義式", 480],
    ["填壓器 58mm", "義式", 850], ["針式布粉器", "義式", 650], ["清潔刷 3 入", "耗材", 220], ["咖啡機除垢劑 3 包", "耗材", 180]
  ];
  var DAYS = 30;

  function rng(seed) { // mulberry32
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function round10(n) { return Math.round(n / 10) * 10; }
  function ymd(d) { var m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x; }

  /* 回傳 { days:[ymd...], products:[{id,name,cat,prices:{ours:[...],a:[...]...}, missing:{a:[day indexes]}}], runs:[...] } */
  function build(today) {
    var r = rng(20261228);
    var days = [];
    for (var i = DAYS - 1; i >= 0; i--) { var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); days.push(ymd(d)); }
    var products = PRODUCTS.map(function (p, pi) {
      var prices = {};
      STORES.forEach(function (s, si) {
        var base = s.id === "ours" ? p[2] : round10(p[2] * (0.9 + r() * 0.22));
        var cur = base, arr = [];
        for (var k = 0; k < DAYS; k++) {
          var x = r();
          if (s.id !== "ours" && x < 0.06) cur = round10(base * (0.85 + r() * 0.1));      // 促銷
          else if (s.id !== "ours" && x < 0.12) cur = base;                                 // 恢復原價
          else if (s.id !== "ours" && x < 0.14) { base = round10(base * 1.05); cur = base; } // 漲價
          else if (s.id === "ours" && x < 0.015) cur = round10(cur * 0.95);
          arr.push(cur);
        }
        prices[s.id] = arr;
      });
      // 確保今天有幾筆變動
      if (pi % 5 === 1) prices.b[DAYS - 1] = round10(prices.b[DAYS - 2] * 0.88);
      if (pi % 7 === 3) prices.a[DAYS - 1] = round10(prices.a[DAYS - 2] * 1.06);
      return { id: "P" + (101 + pi), name: p[0], cat: p[1], prices: prices };
    });
    // 排程紀錄：每天 08:00 一次
    var runs = days.map(function (d, k) {
      var err = 0, retry = 0, note = "";
      if (k === DAYS - 9) { retry = 2; note = "北窗咖啡 連線逾時，重試 2 次後成功"; }
      if (k === DAYS - 17) { err = 1; note = "慢研手沖 商品頁改版，少抓 1 項，已更新解析規則"; }
      return { date: d, time: "08:00", pages: 9 + (k % 3), items: PRODUCTS.length * 3 - err, retries: retry, errors: err, seconds: 38 + Math.round(r() * 20), note: note };
    }).reverse();
    return { days: days, products: products, runs: runs, stores: STORES };
  }

  /* 今天 vs 昨天 的變動，跌最多的排前面 */
  function changes(data) {
    var n = data.days.length, out = [];
    data.products.forEach(function (p) {
      data.stores.forEach(function (s) {
        var a = p.prices[s.id][n - 2], b = p.prices[s.id][n - 1];
        if (a !== b) out.push({ product: p, store: s, from: a, to: b, pct: (b - a) / a * 100 });
      });
    });
    return out.sort(function (x, y) { return x.pct - y.pct; });
  }

  /* 每項商品今天的比價：最低的同業價格、本店高多少 */
  function compare(p, dayIndex) {
    var i = dayIndex == null ? p.prices.ours.length - 1 : dayIndex;
    var ours = p.prices.ours[i], best = null;
    ["a", "b", "c"].forEach(function (k) { var v = p.prices[k][i]; if (best === null || v < best.price) best = { store: k, price: v }; });
    return { ours: ours, minPrice: best.price, minStore: best.store, gapPct: (ours - best.price) / best.price * 100 };
  }

  var api = { build: build, changes: changes, compare: compare, ymd: ymd, STORES: STORES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PriceData = api;
})(this);
