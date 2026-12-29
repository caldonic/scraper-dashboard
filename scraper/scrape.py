"""
公開價格爬蟲範例（只用 Python 標準函式庫）

示範目標：books.toscrape.com —— 專門給人練習爬蟲的假書店網站。
正式案子會換成客戶指定、而且條款允許抓取的網站；每個網站一個「解析規則」，網站改版只改那一段。

做的事：
1. 先讀 robots.txt，不允許的網址不抓
2. 每頁之間等 1.5 秒、帶自己的 User-Agent、逾時重試（最多 3 次，等待時間加倍）
3. 解析商品名稱、價格、庫存、網址，存成 Excel 打得開的 CSV（data/YYYY-MM-DD.csv）
4. 跟上一次的檔案比對，列出新上架、下架、價格變動（data/changes-YYYY-MM-DD.csv）

用法：
    python scraper/scrape.py --pages 2
    python scraper/scrape.py --fixture tests/fixtures/list_page.html   # 不連網，用存好的頁面測試
"""
from __future__ import annotations

import argparse
import csv
import http.client
import re
import sys
import time
import urllib.error
import urllib.request
import urllib.robotparser
from dataclasses import dataclass, asdict
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

START_URL = "https://books.toscrape.com/catalogue/page-1.html"
USER_AGENT = "PriceTrackerDemo/1.0 (+https://github.com/caldonic/scraper-dashboard)"  # 表明身分：換成你的 repo 網址
DELAY_SECONDS = 1.5
OUT_DIR = Path(__file__).resolve().parent.parent / "data"


@dataclass
class Item:
    title: str
    price: float
    currency: str
    in_stock: bool
    url: str


# ---------------- 解析規則（網站改版時只改這裡） ----------------
class ListPageParser(HTMLParser):
    """解析列表頁：每個 <article class="product_pod"> 是一項商品，<li class="next"> 是下一頁。"""

    def __init__(self, base_url: str):
        super().__init__(convert_charrefs=True)
        self.base = base_url
        self.items: list[Item] = []
        self.next_url: str | None = None
        self._in_pod = 0
        self._cur: dict = {}
        self._capture: str | None = None
        self._in_next = False

    @staticmethod
    def _classes(attrs) -> set[str]:
        return set((dict(attrs).get("class") or "").split())

    def handle_starttag(self, tag, attrs):
        cls, a = self._classes(attrs), dict(attrs)
        if tag == "article" and "product_pod" in cls:
            self._in_pod, self._cur = 1, {"in_stock": False}
            return
        if tag == "li" and "next" in cls:
            self._in_next = True
        if tag == "a" and self._in_next and a.get("href"):
            self.next_url = urljoin(self.base, a["href"])
        if not self._in_pod:
            return
        if tag == "article":
            self._in_pod += 1
        if tag == "a" and a.get("title"):  # 標題放在 title 屬性，畫面上的文字可能被截斷
            self._cur["title"] = a["title"].strip()
            self._cur["url"] = urljoin(self.base, a.get("href", ""))
        if tag == "p" and "price_color" in cls:
            self._capture = "price"
        if tag == "p" and "instock" in cls:
            self._capture = "stock"

    def handle_endtag(self, tag):
        if tag == "li":
            self._in_next = False
        if tag == "p":
            self._capture = None
        if tag == "article" and self._in_pod:
            self._in_pod -= 1
            if self._in_pod == 0:
                self._finish()

    def handle_data(self, data):
        if self._capture == "price":
            self._cur["price_text"] = self._cur.get("price_text", "") + data
        elif self._capture == "stock" and "in stock" in data.lower():
            self._cur["in_stock"] = True

    def _finish(self):
        c = self._cur
        m = re.search(r"([^\d\s.,]*)\s*([\d,]+(?:\.\d+)?)", c.get("price_text", ""))
        if not c.get("title") or not m:
            raise ValueError(f"解析失敗，網站可能改版了：{c}")
        currency = {"£": "GBP", "$": "USD", "US$": "USD", "NT$": "TWD", "€": "EUR"}.get(m.group(1).replace("Â", ""), m.group(1) or "?")
        self.items.append(Item(c["title"], float(m.group(2).replace(",", "")), currency, c["in_stock"], c.get("url", "")))


def parse_list_page(html: str, base_url: str) -> tuple[list[Item], str | None]:
    p = ListPageParser(base_url)
    p.feed(html)
    p.close()
    return p.items, p.next_url


# ---------------- 有禮貌地抓網頁 ----------------
class PoliteFetcher:
    def __init__(self, start_url: str, delay: float = DELAY_SECONDS, retries: int = 3, opener=None):
        self.delay, self.retries = delay, retries
        self.opener = opener or urllib.request.build_opener()
        self._last = 0.0
        u = urlparse(start_url)
        self.host = u.netloc
        self.base_path = u.path.rsplit("/", 1)[0] + "/"
        self.robots = urllib.robotparser.RobotFileParser(f"{u.scheme}://{u.netloc}/robots.txt")
        try:
            req = urllib.request.Request(self.robots.url, headers={"User-Agent": USER_AGENT})
            with self.opener.open(req, timeout=20) as r:
                self.robots.parse(r.read().decode("utf-8", "replace").splitlines())
        except urllib.error.HTTPError as e:
            if e.code in (401, 403) or e.code >= 500:
                self.robots.disallow_all = True   # 不讓看規則就當作全部不准
            else:
                self.robots.allow_all = True      # 404：網站沒有設 robots.txt（RFC 9309）
        except (OSError, http.client.HTTPException):
            self.robots = None                    # 連不上：保守處理，只抓起始頁所在的路徑
        cd = self.robots.crawl_delay(USER_AGENT) if self.robots else None
        if cd:
            self.delay = max(self.delay, float(cd))

    def allowed(self, url: str) -> bool:
        u = urlparse(url)
        if u.netloc != self.host:  # 只抓同一個網站
            return False
        if self.robots is None:
            return u.path.startswith(self.base_path)
        return self.robots.can_fetch(USER_AGENT, url)

    def get(self, url: str) -> str:
        if not self.allowed(url):
            raise PermissionError(f"robots.txt 不允許：{url}")
        wait = self.delay - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        backoff = 2.0
        for attempt in range(1, self.retries + 1):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with self.opener.open(req, timeout=20) as r:
                    self._last = time.monotonic()
                    return r.read().decode(r.headers.get_content_charset() or "utf-8", errors="replace")
            except urllib.error.HTTPError as e:
                # 404、403 這類重試也沒用；429（太快了）和伺服器錯誤才重試，並照對方要求的時間等
                if e.code not in (429, 500, 502, 503, 504) or attempt == self.retries:
                    raise
                ra = e.headers.get("Retry-After", "") if e.headers else ""
                wait_s = float(ra) if ra.isdigit() else backoff
                print(f"  第 {attempt} 次失敗（HTTP {e.code}），{wait_s:.0f} 秒後重試", file=sys.stderr)
                time.sleep(wait_s)
                backoff *= 2
            except (OSError, http.client.HTTPException) as e:  # 逾時、連線中斷
                if attempt == self.retries:
                    raise
                print(f"  第 {attempt} 次失敗（{e}），{backoff:.0f} 秒後重試", file=sys.stderr)
                time.sleep(backoff)
                backoff *= 2
        raise RuntimeError("不會到這裡")


def crawl(start_url: str, max_pages: int, fetcher: PoliteFetcher) -> tuple[list[Item], bool]:
    """回傳（商品清單, 是否抓到最後一頁）。沒抓完時不判斷「下架」，免得誤報。"""
    items, url, page = [], start_url, 0
    while url and page < max_pages:
        page += 1
        html = fetcher.get(url)
        got, url = parse_list_page(html, url)
        print(f"第 {page} 頁：{len(got)} 項")
        items.extend(got)
    return items, url is None


# ---------------- 存檔與比對 ----------------
FIELDS = ["title", "price", "currency", "in_stock", "url"]


def save_csv(items: list[Item], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as f:  # utf-8-sig：Excel 打開中文不亂碼
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        for it in items:
            row = asdict(it)
            if row["title"][:1] in ("=", "+", "-", "@", "\t", "\r"):  # 別人網站的文字，避免被 Excel 當成公式
                row["title"] = "'" + row["title"]
            w.writerow(row)


def load_csv(path: Path) -> dict[str, dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        if r["title"][:2] in ("'=", "'+", "'-", "'@"):
            r["title"] = r["title"][1:]
    return {r["url"] or r["title"]: r for r in rows}


def diff(prev: dict[str, dict], cur: list[Item], report_gone: bool = True) -> list[dict]:
    """跟上一次比：new 新上架、gone 下架、price 價格變動、stock 庫存變動。"""
    out, seen = [], set()
    for it in cur:
        key = it.url or it.title
        seen.add(key)
        old = prev.get(key)
        if old is None:
            out.append({"type": "new", "title": it.title, "old": "", "new": it.price})
            continue
        if float(old["price"]) != it.price:
            out.append({"type": "price", "title": it.title, "old": float(old["price"]), "new": it.price})
        if (old["in_stock"] == "True") != it.in_stock:
            out.append({"type": "stock", "title": it.title, "old": old["in_stock"], "new": it.in_stock})
    for key, old in (prev.items() if report_gone else []):
        if key not in seen:
            out.append({"type": "gone", "title": old["title"], "old": float(old["price"]), "new": ""})
    return out


def latest_before(folder: Path, day: str) -> Path | None:
    files = sorted(p for p in folder.glob("????-??-??.csv") if p.stem < day)
    return files[-1] if files else None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="抓公開價格並跟上一次比對")
    ap.add_argument("--pages", type=int, default=2, help="最多抓幾頁（預設 2）")
    ap.add_argument("--fixture", help="不連網，改讀這個 HTML 檔（測試用）")
    ap.add_argument("--out", default=str(OUT_DIR))
    a = ap.parse_args(argv)

    out = Path(a.out)
    today = date.today().isoformat()
    if a.fixture:
        items, nxt = parse_list_page(Path(a.fixture).read_text(encoding="utf-8"), START_URL)
        complete = nxt is None
    else:
        items, complete = crawl(START_URL, a.pages, PoliteFetcher(START_URL))
    if not items:
        print("一項都沒抓到，可能網站改版，這次不存檔。", file=sys.stderr)
        return 1
    prev_path = latest_before(out, today)
    save_csv(items, out / f"{today}.csv")
    print(f"存好 {len(items)} 項：{out / (today + '.csv')}")
    if prev_path:
        changes = diff(load_csv(prev_path), items, report_gone=complete)
        with (out / f"changes-{today}.csv").open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["type", "title", "old", "new"])
            w.writeheader()
            w.writerows(changes)
        print(f"跟 {prev_path.stem} 比：{len(changes)} 筆變動" + ("" if complete else "（這次沒抓到最後一頁，不判斷下架）"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
