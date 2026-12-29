# 同業價格追蹤：每天自動抓公開價格、比價、匯出 Excel（示範）

> 示範作品：「小島咖啡器材」和三家同業都是虛構的，儀表板上的價格是程式產生的示範資料。
> 示範網址：https://caldonic.github.io/scraper-dashboard/

給**網路小店、經銷商、採購**：每天早上打開就知道同業今天賣多少、誰在促銷、我們哪幾項比別人貴。

## 老闆常遇到的問題

- 每天一家一家點進同業網站看價格，一次半小時，還常漏看。
- 同業偷偷降價或促銷，等客人跟你說才知道。
- 抓下來的價格散在好幾個 Excel，看不出走勢。

## 這個工具怎麼解決

| 問題 | 做法 |
|---|---|
| 手動查價 | 程式每天固定時間自動抓公開售價，存成 CSV／Excel。 |
| 不知道誰變價 | 跟前一天比對，列出降價、漲價、新上架、下架。 |
| 看不出走勢 | 儀表板畫出每項商品 30 天的價格變化，誰常促銷一眼看出。 |
| 要整理報表 | 比價表一鍵匯出，Excel 直接打開不亂碼。 |

## 功能（儀表板）

- 今日比價：追蹤商品數、今天變動筆數、我們比最低價貴的項目、最近一次抓取
- 今天的價格變動清單、我們貴最多的前五項
- 比價表：可排序、搜尋、只看比較貴的、最低價粗體、今天變價標記、匯出 CSV
- 價格走勢圖：四條階梯線（價格維持到下一次變動），線尾直接標店名，滑鼠或手指點圖看當天每家價格，鍵盤左右鍵也能看；附表格版
- 排程紀錄：每次抓取的頁數、筆數、秒數、重試與失敗原因

## 爬蟲範例（`scraper/scrape.py`）

只用 Python 標準函式庫，目標是 [books.toscrape.com](https://books.toscrape.com/)（專門給人練習爬蟲的假書店）：

- 先讀 `robots.txt`，不允許的不抓；每頁間隔 1.5 秒、帶自己的 User-Agent
- 逾時自動重試 3 次，等待時間加倍
- 解析規則集中在一個類別，網站改版只改那裡；解析失敗會直接報錯，不會存進錯的資料
- 存成 Excel 打得開的 CSV，並跟上一次比出新上架、下架、價格和庫存變動

```
python scraper/scrape.py --pages 2                              # 真的連到練習網站抓 2 頁
python scraper/scrape.py --fixture tests/fixtures/list_page.html  # 不連網，用測試頁跑一次
python -m unittest tests/test_scrape.py                          # 13 項測試：解析、下一頁、改版偵測、比對、重試、robots.txt、只抓同一網站、公式防護
node tests/data.test.js                                         # 儀表板資料與比價邏輯 5 項測試
```

測試用的是自己寫、結構仿照練習網站的頁面；正式案子會先對目標網站實際跑過再交件。

## 守的規矩

- 先看網站的使用條款和 robots.txt，不允許的不抓；有官方 API 或開放資料就用那個
- 只抓不用登入就看得到的公開頁面，不繞過驗證、不抓個人資料
- 放慢速度，不在對方尖峰時間大量抓取

## 截圖

（畫面測試完成後補上：`screenshots/today.png`、`screenshots/trend.png`、`screenshots/mobile.png`）

## 技術

- 爬蟲：Python（標準函式庫：urllib、html.parser、csv、robotparser）
- 儀表板：HTML、CSS、原生 JavaScript，圖表是自己畫的 SVG，不用外部套件
- 排程：Windows 工作排程器、Linux cron 或 GitHub Actions

---
示範作品｜設計與製作：Joseph
