"""爬蟲解析與比對的測試（不連網）：python -m unittest tests/test_scrape.py"""
import importlib.util
import io
import tempfile
import unittest
import urllib.error
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("scrape", HERE.parent / "scraper" / "scrape.py")
S = importlib.util.module_from_spec(spec)
import sys
sys.modules["scrape"] = S
spec.loader.exec_module(S)
BASE = "https://books.toscrape.com/catalogue/page-1.html"


class ParseTest(unittest.TestCase):
    def setUp(self):
        self.items, self.next = S.parse_list_page((HERE / "fixtures" / "list_page.html").read_text(encoding="utf-8"), BASE)

    def test_items(self):
        self.assertEqual(len(self.items), 3)
        a, b, c = self.items
        self.assertEqual(a.title, "A Quiet River")
        self.assertEqual((a.price, a.currency, a.in_stock), (12.5, "GBP", True))
        self.assertEqual(a.url, "https://books.toscrape.com/catalogue/a-quiet-river_1/index.html")
        self.assertEqual(b.title, "The Long and Winding Title That Gets Cut Off")  # 用 title 屬性，不用被截斷的文字
        self.assertEqual((b.price, b.in_stock), (1024.0, False))
        self.assertEqual(c.title, "Tea & Toast")

    def test_next_page(self):
        self.assertEqual(self.next, "https://books.toscrape.com/catalogue/page-2.html")

    def test_last_page_has_no_next(self):
        _, nxt = S.parse_list_page("<ul class='pager'><li class='current'>Page 3 of 3</li></ul>", BASE)
        self.assertIsNone(nxt)

    def test_broken_page_raises(self):
        with self.assertRaises(ValueError):
            S.parse_list_page('<article class="product_pod"><h3><a title="X" href="x">X</a></h3><p class="price_color">sold out</p></article>', BASE)


class DiffTest(unittest.TestCase):
    def test_diff_and_csv_roundtrip(self):
        old = [S.Item("A", 10.0, "GBP", True, "u/a"), S.Item("B", 20.0, "GBP", True, "u/b"), S.Item("C", 5.0, "GBP", True, "u/c")]
        new = [S.Item("A", 9.0, "GBP", True, "u/a"), S.Item("B", 20.0, "GBP", False, "u/b"), S.Item("D", 3.0, "GBP", True, "u/d")]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "2026-12-27.csv"
            S.save_csv(old, p)
            self.assertTrue(p.read_bytes().startswith(b"\xef\xbb\xbf"))  # 有 BOM，Excel 不亂碼
            ch = S.diff(S.load_csv(p), new)
        kinds = sorted((c["type"], c["title"]) for c in ch)
        self.assertEqual(kinds, [("gone", "C"), ("new", "D"), ("price", "A"), ("stock", "B")])

    def test_incomplete_run_does_not_report_gone(self):
        prev = {"u/a": {"title": "A", "price": "10.0", "in_stock": "True", "url": "u/a"}}
        self.assertEqual(S.diff(prev, [], report_gone=False), [])
        self.assertEqual(S.diff(prev, [])[0]["type"], "gone")

    def test_formula_titles_are_escaped(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.csv"
            S.save_csv([S.Item("=HYPERLINK(1)", 1.0, "GBP", True, "u/x")], p)
            self.assertIn("'=HYPERLINK", p.read_text(encoding="utf-8-sig"))
            self.assertEqual(S.load_csv(p)["u/x"]["title"], "=HYPERLINK(1)")

    def test_latest_before(self):
        with tempfile.TemporaryDirectory() as d:
            for n in ["2026-12-25.csv", "2026-12-27.csv", "2026-12-28.csv", "changes-2026-12-27.csv"]:
                (Path(d) / n).write_text("x")
            self.assertEqual(S.latest_before(Path(d), "2026-12-28").name, "2026-12-27.csv")


class FakeResp(io.BytesIO):
    def __init__(self, body):
        super().__init__(body.encode())
        self.headers = type("H", (), {"get_content_charset": lambda self: "utf-8"})()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FetcherTest(unittest.TestCase):
    def make(self, fails):
        calls = {"n": 0}

        class Opener:
            def open(self, req, timeout):
                calls["n"] += 1
                if calls["n"] <= fails:
                    raise urllib.error.URLError("timeout")
                return FakeResp("<html>ok</html>")

        f = S.PoliteFetcher.__new__(S.PoliteFetcher)
        f.delay, f.retries, f.opener, f._last, f.robots = 0, 3, Opener(), 0.0, None
        f.host, f.base_path = "example.com", "/"
        return f, calls

    def test_retry_then_success(self):
        S.time.sleep = lambda s: None  # 測試時不要真的等
        f, calls = self.make(2)
        self.assertIn("ok", f.get("https://example.com/x"))
        self.assertEqual(calls["n"], 3)

    def test_give_up_after_retries(self):
        S.time.sleep = lambda s: None
        f, calls = self.make(5)
        with self.assertRaises(urllib.error.URLError):
            f.get("https://example.com/x")
        self.assertEqual(calls["n"], 3)

    def test_robots_blocks(self):
        import urllib.robotparser
        f, _ = self.make(0)
        rp = urllib.robotparser.RobotFileParser()
        rp.parse(["User-agent: *", "Disallow: /private/"])
        f.robots = rp
        with self.assertRaises(PermissionError):
            f.get("https://example.com/private/x")
        self.assertIn("ok", f.get("https://example.com/public/x"))

    def test_other_site_and_unknown_robots(self):
        f, _ = self.make(0)
        with self.assertRaises(PermissionError):
            f.get("https://other.example.org/x")   # 下一頁連到別的網站不跟
        f.base_path = "/catalogue/"
        self.assertFalse(f.allowed("https://example.com/admin/"))  # 讀不到 robots.txt 時只抓起始路徑
        self.assertTrue(f.allowed("https://example.com/catalogue/page-2.html"))

    def test_http_404_not_retried(self):
        S.time.sleep = lambda s: None
        calls = {"n": 0}

        class Opener:
            def open(self, req, timeout):
                calls["n"] += 1
                raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, None)
        f, _ = self.make(0)
        f.opener = Opener()
        with self.assertRaises(urllib.error.HTTPError):
            f.get("https://example.com/x")
        self.assertEqual(calls["n"], 1)


if __name__ == "__main__":
    unittest.main()
