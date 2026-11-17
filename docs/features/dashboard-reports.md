# 首頁、Dashboard 與報表

[返回文件索引](../README.md) · 功能 ID SYS-01、REP-01～REP-04

## Home 與 Dashboard

Home `/` 提供 All／Work／Track／Report／Custom 分類、主要模組卡片、捷徑排序、快速筆記、進行中工單與設定指南。自訂配置保存於使用者／店家偏好。

`/dashboard/` 提供日期區間、財務及作業 KPI、營收趨勢、工單狀態、預約及其他 widget。可開關與調整配置，從統計明細回到對應文件。Dashboard 與報表讀取同一份 Workspace 資料，收款、採購、工時及文件變更後更新。

相關 UI 為 [home.tsx](../../components/home.tsx) 與 [dashboard.tsx](../../components/dashboard.tsx)，計算入口為 [dashboard.ts](../../lib/dashboard.ts)。

## 報表分類

`/reports/` 提供 13 個導航分類。內部 `reportCatalog` 包含 17 類計算與 Data Export。可用分類及子分頁由 [reporting.ts](../../lib/reporting.ts) 定義。

| 導航分類 | 內部 key／子分頁 | 主要資料 |
| --- | --- | --- |
| P&L Statement | profit，Summary／Detailed ledgers | 收入、銷貨成本、毛利、費用、淨利與帳目 |
| Income and Expenses | revenue，Income／Expenses & Purchases／All | 發票、收入、費用與採購 |
| Sales and Purchases | sales／purchases | 銷售與採購文件或明細 |
| Debit and Credit | receivables／payables | 應收及應付餘額 |
| Parts and Services | parts／services／Sales Tax Report | 工料用量、收入、成本、稅額 |
| Inventory and Profits | stock／labor | 庫存估值、零件／工資／淨利 |
| Employees & Salaries | employees，Work assigned／Time Tracked／Salaries paid | 分配工時、實際工時、差異及薪資 |
| Tax Report | invoiceTax／expenseTax 與稅務子分頁 | 發票、費用、採購及銷售稅 |
| Clients Report | customers | 客戶名冊與對應資訊 |
| Vehicles Report | vehicles | 車輛、車主、里程及單位 |
| Vendors Report | vendors | 供應商費用與採購 |
| Statistics | statistics | 年度、月份、利潤與項目 |
| Data Export | export | 八種原始資料來源 |

## 日期、會計基礎與狀態

報表可選相對日期或自訂 From／To，並依適用報表選擇 Created Date、Invoice Date、Paid Date、WIP／Completed 等基準。Invoice Date 使用逐筆文件設定的 `invoiceDate`，舊資料以建立日期相容。

權責制依文件與費用日期認列，現金制依付款事件與淨額認列。退款、作廢及排除狀態透過共用金融計算處理。部分付款、退款日期及費用付款各有事件來源，避免以整張帳單總額代替實際金流。

員工與薪資可按人員篩選，部分名冊可選車隊。工時修改後，已分配、實際、差異與詳細紀錄使用相同資料重新計算。

## 明細欄位與鑽取

[reporting-details.ts](../../lib/reporting-details.ts) 將發票、會計單據與工料轉成報表記錄。依報表提供建立日期、編號、客戶／供應商、車輛、車牌、VIN、類型、狀態、零件、服務、三項稅額、折扣、其他費用、小計、總額、已付、餘額、付款日期及工單時間等欄位。

工料與採購明細另有料號、說明、數量、單價、成本、收入、利潤、稅率、供應商及單位。支援的列帶有 referenceId／referenceKind，可回到發票、工單、會計或工時來源。不同報表欄位由 `fields` 決定，CSV／Excel／PDF 以相同欄位及列資料產生。

## 列印與匯出

報表頁的 Print 使用 `window.print()`。print CSS 顯示 `.report-workspace` 中的主要內容，隱藏導航與操作區，保留 KPI、圖表及表格。列印 KPI 使用三欄，金額保持同列。

CSV、Excel、PDF 的資料由目前報表的欄位與全部結果列產生。共用列表的 Export current page 則依列表目前顯示資料匯出。

PDF 使用 `pdf-lib`、fontkit 與本機 Noto Sans TC，採完整字型嵌入，並關閉會影響混合英數的 localized glyph 替換。可處理繁中、英數、長文字換行、六欄分組及多頁表格。完整字型使檔案約數 MB。多行副標題會保留表頭間距，收據 PDF 也使用此輸出器。

實作位於 [report-export.ts](../../lib/report-export.ts) 及 [reports-hub.tsx](../../components/reports-hub.tsx)。

## 資料匯出

八種來源為客戶、已售零件、已執行服務、發票與報價、費用、採購、供應商及車輛，實際 key 以 `exportSources` 為準。匯出使用目前 Workspace 的資料與關聯顯示值，車輛含里程單位。

## 驗收方式

建立或編輯文件、登記部分收款、退款、驗收採購及修改工時後，分別檢查相關 KPI 與報表。使用 Invoice Date 與 Created Date 的不同日期確認區間差異，再測現金／權責與明細鑽取。列印應實際檢查內容與 PDF 畫面，並確認繁中、帳單編號及車牌能顯示與擷取。

## 月圖表、利潤與匯出權限

Dashboard 的 3／6／12 個月視窗提供每月 Estimate／Invoice 數量、帳單總額／已付、既有／新增客戶，以及既有／新增車輛圖表。View monthly data 展開對應表格。Profit 顯示 Parts、Labor、Discounts、Net profit，淨利採共用報表計算。

報表 UI 與 API 共用 `reportDateBases`，包含 Created Date、Updated Date、Invoice Date、Paid Date。報表及 Dashboard 的 CSV／Excel／PDF 匯出使用 `Reports.Create`，`Reports.View` 控制檢視。舊 Reports.Export 由遷移及權限相容處理。共用列表的 CSV／Excel 匯出使用目前分頁、排序、篩選及可見欄位。

圖表與計算入口為 [dashboard-monthly-chart.tsx](../../components/dashboard-monthly-chart.tsx)、[dashboard.ts](../../lib/dashboard.ts) 及 [reporting.ts](../../lib/reporting.ts)。

## Widget 明細導向

Purchases 與 Expenses 的 View all 帶入對應會計分頁及期間。Profit 帶入 P&L 報表與期間，Payments 帶入付款清單期間，Upcoming Appointments 帶入獨立預約清單及期間。網址使用 tab、interval、from、to 等 query，重新整理可還原初始條件。

導向規則與日期解析位於 [workspace-navigation.ts](../../lib/workspace-navigation.ts)。會計與付款列表的初始日期由 RecordGrid 接收，後續篩選操作沿用同一元件。

應收欄位共用 invoiceBalanceDue。工料報表的 Description 與 Unit 使用文件列快照，客戶／帳單表、Statement 與匯出的應收排除條件一致。

## 狀態、利潤與明細匯出範圍

發票主清單與付款頁應收指標使用共用 invoiceBalanceDue，作廢、沖銷及退款等免收狀態為零。主清單 Profit 與客戶帳單表使用相同有效明細計算，排除 declined 列。

Parts Sold／Services Performed 資料匯出套用與營運報表相同的無效發票狀態排除規則，保留既有有效明細與封存篩選。匯出增加 Invoice Status 欄，Invoices & Estimates 來源也保存狀態以供查核。工時報表的 Work assigned 使用逐列 ID 與 hours，Fixed 計費次數與工時分開。
