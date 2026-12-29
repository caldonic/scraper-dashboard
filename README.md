# 青沐咖啡器材 同業價格追蹤

網路小店、經銷商、採購用的比價工具：每天定時抓同業網站的公開售價，整理成比價表、價格走勢和排程紀錄，可匯出 Excel。

網址：https://caldonic.github.io/scraper-dashboard/

## 處理的問題

- 每天一家一家點進同業網站看價格，要花半小時，還常漏看。
- 同業降價或促銷，常常是客人提起才知道。
- 抓下來的價格散在好幾個 Excel，看不出走勢。

## 功能

**今日比價**
- 追蹤商品數、今天價格變動筆數、本店較貴的項目數、最近一次抓取
- 今天的價格變動（降價、漲價），本店高於同業最低價最多的前五項，差距 10% 以上標紅
- 比價表：排序、搜尋、只看本店較貴、同業最低價粗體、今天變價標記
- 匯出 CSV，Excel 直接打開中文不亂碼；開頭是 `= + - @` 的內容會加上 `'`，避免被當成公式

**價格走勢**
- 每項商品 30 天的階梯線圖（價格維持到下一次變動），線尾標店名
- 滑鼠或手指點圖看當天各家價格，鍵盤左右鍵也可以；附表格

**排程紀錄**
- 每次抓取的時間、頁數、筆數、秒數、重試與失敗原因

## 爬蟲（`scraper/scrape.py`）

只用 Python 標準函式庫，預設目標是 [books.toscrape.com](https://books.toscrape.com/)（公開的爬蟲練習網站）：

- 先讀 `robots.txt`，不允許的不抓；每頁間隔 1.5 秒、帶自己的 User-Agent
- 逾時自動重試 3 次，等待時間加倍
- 解析規則集中在一個類別，網站改版只改那裡；解析失敗直接報錯，不寫入錯的資料
- 存成 Excel 打得開的 CSV，並跟上一次比對出新上架、下架、價格和庫存變動
- 只抓同一個網站的網址

儀表板的 30 天價格資料由 `js/data.js` 產生（固定亂數種子）。

## 抓取原則

- 先看網站的使用條款和 robots.txt，不允許的不抓；有官方 API 或開放資料就用那個
- 只抓不用登入就看得到的公開頁面，不繞過驗證、不抓個人資料
- 放慢速度，不在對方尖峰時間大量抓取

## 執行

```
python scraper/scrape.py --pages 2                                # 連到目標網站抓 2 頁
python scraper/scrape.py --fixture tests/fixtures/list_page.html  # 不連網，用存好的測試頁跑一次
```

排程用 Windows 工作排程器、Linux cron 或 GitHub Actions，每天固定時間執行一次。儀表板直接用瀏覽器打開 `index.html`。

## 測試

```
python -m unittest tests/test_scrape.py   # 13 項：解析、下一頁、改版偵測、比對、重試、robots.txt、只抓同一網站、公式防護
node --test tests/*.test.js               # 儀表板資料與比價邏輯 5 項
```

## 技術

- 爬蟲：Python（標準函式庫：urllib、html.parser、csv、robotparser）
- 儀表板：HTML、CSS、原生 JavaScript，圖表是自己畫的 SVG，不用外部套件
- 排程：Windows 工作排程器、Linux cron 或 GitHub Actions

## 截圖

（之後補上：`screenshots/today.png`、`screenshots/trend.png`、`screenshots/mobile.png`）
