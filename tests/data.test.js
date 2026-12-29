// 儀表板資料與比價邏輯的測試：node tests/data.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
const P = require(path.join(__dirname, "..", "js", "data.js"));

let n = 0;
function test(name, fn) { fn(); n++; console.log("✓ " + name); }
const today = new Date(2026, 11, 28);
const d = P.build(today);

test("產生 30 天、16 項、4 家的價格，同一天產生的資料一樣", () => {
  assert.equal(d.days.length, 30);
  assert.equal(d.days[29], "2026-12-28");
  assert.equal(d.days[0], "2026-11-29");
  assert.equal(d.products.length, 16);
  for (const p of d.products) for (const s of d.stores) {
    assert.equal(p.prices[s.id].length, 30);
    for (const v of p.prices[s.id]) { assert.ok(v > 0); assert.equal(v % 10, 0); }
  }
  assert.deepEqual(P.build(today), d);
});

test("今天一定有價格變動，而且依跌幅排序", () => {
  const c = P.changes(d);
  assert.ok(c.length >= 3);
  for (let i = 1; i < c.length; i++) assert.ok(c[i - 1].pct <= c[i].pct);
  for (const x of c) assert.notEqual(x.from, x.to);
});

test("比價：最低價和差距算對", () => {
  const p = { prices: { ours: [1000], a: [900], b: [950], c: [1100] } };
  const r = P.compare(p);
  assert.equal(r.minStore, "a"); assert.equal(r.minPrice, 900);
  assert.ok(Math.abs(r.gapPct - 11.111) < 0.01);
  const q = { prices: { ours: [800], a: [900], b: [950], c: [1100] } };
  assert.ok(P.compare(q).gapPct < 0);
});

test("排程紀錄：每天一筆，最新的在最前面，有一次重試、一次部分失敗", () => {
  assert.equal(d.runs.length, 30);
  assert.equal(d.runs[0].date, "2026-12-28");
  assert.equal(d.runs.filter((r) => r.retries).length, 1);
  assert.equal(d.runs.filter((r) => r.errors).length, 1);
});

test("價格合理：同業價格在本店原價的 6 成到 1 倍半之間", () => {
  for (const p of d.products) {
    const base = p.prices.ours[0];
    for (const k of ["a", "b", "c"]) for (const v of p.prices[k]) assert.ok(v > base * 0.6 && v < base * 1.5, p.name + " " + k + " " + v);
  }
});

console.log(`\n全部 ${n} 項通過`);
const c = P.changes(d);
console.log("今天變動：", c.map((x) => `${x.product.name} ${x.store.name} ${x.from}→${x.to}`).join("；"));
