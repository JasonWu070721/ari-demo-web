# 驗證與驗收

[返回文件索引](README.md)

## 可重現命令

從專案根目錄執行。

```bash
npm test
npx tsc --noEmit
npx eslint app components lib mocks tests
npm run build
```

`npm test` 使用 Node test runner、tsx 與 MSW Node server。每個流程案例重設假資料並以示範店主登入。應用程式 ESLint 範圍包含本專案 UI、領域、MSW 及測試。

`npm run lint` 使用工作區完整 ESLint 範圍。目前 `.agents/skills/impeccable` 工具檔案有 93 個既有警告，應用程式範圍的 ESLint 另外驗證。

## 追蹤於版本控制的測試

[tests/workflows.test.ts](../tests/workflows.test.ts) 提供 18 項文件與金流回歸。

| 範圍 | 驗證內容 |
| --- | --- |
| 批次收款 | 手動特殊狀態、版本、拒收狀態、並行及重試只產生一筆交易／收據 |
| 付款生命週期 | 單筆、Pending 確認、退款、刪除、還原及有效收款日期 |
| 折扣 | 百分比隨工料重算、舊固定折扣、無效比例與歷史優惠券 |
| 套裝 | 售價分攤、尾差、成本與稅別 |
| 文件設定 | 日期、PO、生命週期覆寫、手動／自動編號及唯一性 |
| 草稿恢復 | 套用、載入、版本再衝突、重試、來源刪除及另存 |
| 回應遺失 | 已提交草稿恢復後追加修改，原提交紀錄與正式文件保留 |
| 跨類型及費用 | 報價轉換保留到期日、過期草稿恢復、另存保留其他費用稅額 |
| 收據 | 多帳單共用收據、客戶與幣別快照、退款淨額及 API |
| 權限 | 依已存在文件類型授權、限制原件可見性及 Payment target public 請求 |

[tests/docs.test.mjs](../tests/docs.test.mjs) 提供 3 項文件檢查。

1. `docs/README.md` 包含 `docs/` 下全部 Markdown 文件。
2. 文件、根 README 與 AGENTS 中的本機 Markdown 檔案連結可解析。
3. TypeScript AST 取得的 MSW method／path／來源檔案均出現在 API 路由目錄。

## 2026-11-15 驗證紀錄

本輪功能版 `2411ed6` 與文件整理後的工作目錄均完成驗證。`npm test` 的 21 項測試通過，TypeScript 與應用程式 ESLint 通過，Next.js 靜態建置成功輸出 36 個頁面／資源建置項目。

既有暫存回歸腳本另執行 325 次 API 呼叫，涵蓋客戶／車輛／里程／草稿、採購成本、通知、服務提醒、Reviews／Leads、工時、報表、設定、角色、退款及舊別名相容。這些探索腳本位於當次執行環境的暫存目錄，可重現的專案內測試以本節的追蹤檔案為入口。

## 瀏覽器驗收

使用 production 靜態輸出，透過 `python3 -m http.server 4181 --bind 127.0.0.1 --directory out` 與 Playwright MCP 開啟擁有的隔離 browser context。Browser plugin 不可用時，本輪以 Playwright MCP 執行正常 UI 入口。測試尺寸為桌面 1440×1000 及手機 390×844，時區為 Asia/Taipei。

| 情境 | 已觀察結果 |
| --- | --- |
| 新增文件與套裝 | 加入小保養套裝，小計 3370，10% 折扣為 337，連同 5% 稅額總計 3184.65 |
| 無效百分比 | 輸入 101 顯示繁中錯誤，編輯器持續可操作 |
| 文件設定 | PO、單據、服務下單及預定日期保存至詳情 |
| 版本衝突 | 另一個請求更新原件後，Save 開啟比較，套用後重新保存保留目前修改 |
| 儲存回應遺失 | POST 已成功後模擬回應遺失，追加修改再恢復，最終只有一張對應正式文件 |
| 報價轉換 | 編輯器 Save & Convert 保留使用者設定的到期日 |
| 批次收款 | 同客戶兩張發票建立一份收據，分攤與總額相符 |
| 收據 | 正常付款列開啟、iframe 內容、print 呼叫及 PDF 實際下載 |
| 報表 | print media 的主內容可見，A4 PDF 含 KPI、圖表與表格 |
| PDF 字型 | 收據與報表 PDF 經 Poppler 轉圖，檢查繁中與混合英數，文字擷取含帳單編號及車牌 |
| 雙語與手機 | 英文設定與折扣欄位可見，繁中可切回，390px 頁面無整頁橫向溢出 |

本輪觀察的瀏覽器 pageerror 為零。列印按鈕的呼叫與實際 PDF 內容分別驗證，紙本輸出由使用者的瀏覽器及印表機完成。

## 後續變更的驗收矩陣

| 修改範圍 | 至少再走的入口 |
| --- | --- |
| 價格、稅額、折扣或套裝 | 文件新建／編輯、草稿、工時帶回、明細及付款餘額 |
| Payment／Invoice 狀態 | 單筆、批次、Pending、分期、退款、回收還原、草稿衝突及報表 |
| 草稿及路由 | 新文件、既有文件、跨頁、來源刪除、已轉換來源、回應遺失及角色限制 |
| 模板與 PDF | 文件、郵件、檢查、提醒、收據、多列、多頁、繁中及英數 |
| 庫存與採購 | 驗收、重試、修改、刪除、還原、成本事件與既有文件成本 |
| 預約與通知 | 時段、相接／重疊、多日、容量、取消及重試 |
| 文件結構 | 索引、相對連結、API 目錄及能力表 |

## 2026-11-16 深層介面與連動驗收

[tests/workflow-completion.test.ts](../tests/workflow-completion.test.ts) 新增 12 個回歸案例，涵蓋報表日期與權限、模板指定 CAS、工單／獨立提醒與預設 Workflow、工時完整識別、診斷上下文、檢查外觀快照、多 email、QuickBooks 選取與授權、500 筆限制、回收期限、付款更正與收據、免費／固定工資及逐列套裝。

本輪瀏覽器採 production 靜態輸出與獨立 Chromium context，桌面 1440×1000、手機 390×844，預設繁中並驗證英文切換。Browser plugin 不可用，本輪使用 Playwright MCP。

| 流程 | 已觀察結果 |
| --- | --- |
| 客戶工資覆寫 | 全域 New Invoice 選客戶後，空白預設工資 1200→1800。手改 1900 後切換客戶，保留 1900。 |
| 文件就地建檔與採購 | 建立繁中零件及工資後回到同一草稿。供應商購物車→Review→Create PO 的明細帶回，標題與既有明細完整保留。 |
| 文件欄位 | 關閉 Cost 並保存後，列成本欄隱藏。Unit／Taxable 及逐列稅額保留。 |
| 客戶詳情與助手 | 四分頁、11 欄帳單表、車輛與預約可切換。Import Contacts→Run→Apply 帶入多 email 與座標，通過主表單儲存。 |
| 工資與套裝 | Default Services 匯入後記錄數增加並顯示 Already added。套裝逐列計算 2×100 + 1.5×1200 = 2000，手動改固定總價 1900 並保存。 |
| 診斷延遲回應 | 將報告回應延遲 1.4 秒，期間切至另一車輛，舊報告與提醒按鈕清除。新車報告建立提醒，保存正確 vehicleId 與 30000 到期里程。 |
| 工時指南重設 | 改 Expert Support 並選零件／取消工資，再按 Reset／Clear，來源回 ARI、工資勾選恢復、所有零件取消。 |
| 工時識別 | 兩張帳單均有 new-1，第一張的工時編輯器選回第一張 invoiceId／new-1。 |
| 報表日期與匯出 | Invoice Date 取得 200。唯讀角色看得到報表，主匯出與 grid CSV／Excel 隱藏。加 Reports.Create 後兩處匯出可見。當頁 Excel 實際下載且可辨識為 xlsx。 |
| 付款修正與收據 | 既有付款 10000→9000，帳單淨已付同步。付款 selector 的固定狀態入口、選取與分攤可操作，支票付款成功後開啟收據並下載有效 PDF。 |
| 檢查模板 | 保存 Verdana、#336699 標題與繁中聲明，Use Template 建立檢查、圖庫匯入照片並保存。預覽 HTML 含相同字型、色彩及聲明。 |
| 舊資料遷移 | IndexedDB 注入 Schema 10 的 Months／interval 6／dueMileage 0，重新載入後為 Schema 11、km、月份 6、到期里程補入。 |
| 響應式與樣式 | CSS Modules 產生 scoped class，套裝卡片 computed display 為 grid，工資工具列為 flex。390px Dashboard 的 document scrollWidth 為 390。 |

驗收過程修正了 Turbopack 的 CSS loader 範圍，讓 CSS Modules 經原生 scoped-class 處理。重新建置後確認 class exports 與排版正常。應用程式頁面錯誤事件為 0，最終命令結果與私人網站版本於交付時核對。

本輪最終命令結果為 `npm test` 33 項通過、`tsc --noEmit --incremental false` 通過、應用程式 ESLint 通過，以及 `next build` 成功輸出 36 項靜態頁面／資源。`npm run lint` exit 0，93 項既有警告皆來自 `.agents/skills/impeccable` 工具檔案。

免費工資的明確 0 元售價已驗證，Hourly／Fixed 明細計價共用規則，文件就地建檔、服務選取及跨頁草稿採同一套數量與價格。客戶百分比欄位以數值顯示，與貨幣欄位各自使用對應格式。


## 2026-11-17 金額、版本與操作流程驗收

本輪新增四組可重現回歸，與既有案例合計 67 項。

| 測試檔 | 案例數 | 覆蓋 |
| --- | --- | --- |
| [document-lines-regression.test.ts](../tests/document-lines-regression.test.ts) | 11 | 5→0→5、免稅及自訂率、Hourly／Fixed、0 元工資、舊套裝、metadata、存回服務目錄及跨頁帶回 |
| [document-output-regression.test.ts](../tests/document-output-regression.test.ts) | 7 | 寄送 CAS／去重／失敗原子性、應收一致、Description／Unit、自訂模板、其他建單入口及收據實際支付快照 |
| [operations-regression.test.ts](../tests/operations-regression.test.ts) | 12 | bound processor、明確改綁、POS 前置與費用、三類文件的草稿 PO、重試／跨草稿衝突及工時精度 |
| [remaining-interface-regression.test.ts](../tests/remaining-interface-regression.test.ts) | 4 | Dashboard 分頁與期間、預約清單／QR／取消狀態、付款資訊開關與檢查外觀快照 |

瀏覽器使用 production 靜態輸出及獨立 Chromium context，時區 Asia/Taipei，桌面 1440×1000、手機 390×844。Browser plugin 不可用，使用 Playwright MCP。首次顯示繁中，並切換英文驗證新介面。

| 正常操作入口 | 已觀察結果 |
| --- | --- |
| New Invoice → 工資列 | 文件稅率 5→0→5 後，應稅勾選保留且逐列稅率回 5。2 小時 × 1200，保存總額 2520。 |
| 工資計價與 Save to Inventory | 時薪 0、工時 2、固定價 900，切換 Fixed 再回 Hourly 保留各值。存回目錄後 serviceId、說明、工時與兩種價格回到原草稿。 |
| Estimate → Send → 舊編輯器儲存 | 寄送提升版本並保存 documentVersion。背景重寄後，舊編輯器進入比較，Load latest 取得 Sent 狀態。 |
| New Job → Order Parts → Review → Create PO → Save | 採購先保存 sourceDraftId，正式保存後 documentId／workOrderId 回填，工單 Related records 可開啟該 PO。 |
| 客戶 Invoices & Estimates 與 Account statement | 同客戶四份各 1000 的未付、沖銷、作廢、報價，表格原始總額 4000、應收合計 1000。Hub 與 Statement 同為 1000。 |
| 明細與自訂模板 | 手動零件 Unit「瓶」及獨立說明出現在預設與自訂輸出。Hide declined 開啟時，預設隱藏暫緩列，自訂版面保留該列，unresolved 為空。 |
| Pending 線上付款 | Stripe 費用快照 60，斷線後即使 Square 為主要服務商，處理回 409。編輯器明確改選 Square 後保存新政策 100，Process Online 收到 700、實際支付 800。 |
| POS settings | 保存由店家承擔、繁中費用名稱與固定費 30。服務商未連線時，配對按鈕停用並提供設定入口。 |
| 收據與 PDF | 收據模板顯示費用標籤及金額，Download receipt PDF 實際下載，文字擷取含繁中標籤、帳單及金額。PDF 與模板共用實際支付快照。 |
| Time Sheet 只改備註 | 09:00:59.123–10:00:01.456、+08:00 的原時間字串保留，仍為 0.98 小時。 |
| Dashboard View all | Purchases／Last Month 進入採購分頁及上月，Profit／Last Month 進入相同期間的 P&L。 |
| Appointments list／QR | All 清單以車牌搜尋，保留 Cancelled／Online 列，輸入該 QR 值開啟取消預約詳情。日曆顯示 Online Canceled 圖例。 |
| Booking 分享 | 展開 Embed on Website 後 Copy HTML Code 取得含目前來源的 iframe。QR srcDoc 含 PNG，測試替換 print 函式記錄一次列印呼叫。 |
| Profile → Payment terms | 關閉顯示付款資訊後文字保存，預設模板付款資訊區塊移除。 |
| Inspection Template → Save & Use Template | 本文 #28394a、橫幅 #dceeff、Logo 100px、公司字級 32px 保存至新檢查快照，輸出含相同樣式。 |
| 舊資料升級 | 注入 Schema 11，重新載入成 12，已知舊預設 HTML 補入 Description 並提升模板版本，自訂 HTML 與寄送快照內容相同。 |
| 手機與雙語 | 檢查工資列、預約清單與 Dashboard，390px 頁面保留可操作控制，表格使用區內捲動。 |

應用程式 pageerror 為 0。測試版本衝突與斷線前置條件時，預期的 HTTP 409 可在瀏覽器 console 出現，相關操作有對應錯誤回饋。QR 列印驗證呼叫與內容，紙本輸出由瀏覽器及印表機執行。

本輪命令結果為 `npm test` 67 項通過、TypeScript 通過、應用程式 ESLint 通過、`git diff --check` 通過，以及 Next.js 靜態建置輸出 36 項。完整 `npm run lint` exit 0，93 項既有警告皆來自 `.agents/skills/impeccable` 工具。API 目錄為 168 筆路由宣告、31 個 handler 檔案，19 份 docs 文件均由索引連結。

## Schema 13 跨模組驗證

新增 [replication-consistency.test.ts](../tests/replication-consistency.test.ts) 的 17 項回歸，連同既有案例合計 84 項。完整 `npm test` 已通過 84 項，TypeScript 檢查通過。靜態建置成功產生 36 項頁面與資源。API 目錄目前為 163 個 HTTP handler 宣告，展開 169 筆路由條目，涵蓋 31 個來源檔案。

| 範圍 | 可重現驗證 |
| --- | --- |
| 工單轉單 | 正確編號／模板、關聯及重試、限用優惠沿用 |
| 稅額與財務 | 客戶免稅切換、Manual／Default、舊資料推定、主清單應收及拒絕明細利潤 |
| 工時 | 同名工資逐列指派與完成、Activities 改派、複製 ID 對照、Fixed hours |
| 通知 | 提前天數／內容重排、舊 HTML 失效、Failed 明確重試、Sent 快照、確認通知穩定 |
| 關聯 | 採購來源刪除阻擋、分期付款歷史保護、作廢發票前置檢查 |
| POS | 待付款刷卡、拒絕／取消／斷線、費用、收據編號及合併收據、重試單次入帳 |
| Activity 與權限 | 留言驗證及去重、角色／平台、Leads 新客戶權限 |
| 模板與匯出 | 零里程、固定工資欄位、時間精度、作廢資料排除與狀態欄 |
| 編輯並行 | 會計／分期版本衝突及成功回應遺失重試 |

本輪 Browser plugin 不可用，使用 Playwright MCP 與 production 靜態輸出驗收。介面初次進入使用繁中，另驗證英文、桌面與手機尺寸。瀏覽器測試資料位於獨立 context，透過 MSW 建立。

### 本輪瀏覽器觀察

| 路徑與操作 | 結果 |
| --- | --- |
| 新工單 → Create estimate／Create invoice | 兩者 201，取得各自編號與 Estimate／Invoice 模板 |
| 新發票免稅客戶 A → 一般客戶 B | 明細從免稅恢復 5%，1,200 元工資儲存為 1,260 元 |
| 發票清單的作廢／沖銷與拒絕明細 | 應收為零，工資 1,000／成本 100 的有效利潤為 900 |
| Pending Card → 終端 → Declined → Success → 收據 | 拒絕 422 保留 Pending，成功 200 入帳 500、費用 30、實付 530，收據包含同一 POS 交易編號 |
| 提醒提前 7 天改 14 天並改名 | 通知排程改至 2027-01-02 09:00，文字與 email HTML 含新名稱 |
| 同名工資第二列改為 Unassigned | 第一列維持 employees-1，第二列清空，PATCH 200 |
| Activity 留言與使用者工作階段 | 留言 201、作者正確、成功清空且重設表單驗證狀態，session 顯示角色與 Web |
| 留言延遲回應 | 儲存期間 textarea 停用，成功後恢復 |
| 繁中／英文與手機 | 初次繁中、英文可操作，390×844 的頁面寬度為 390，留言與儲存可見 |

瀏覽器 pageerror 為零。POS 模擬拒絕會產生預期的 422 network console 紀錄。桌面與手機截圖保存於本次環境暫存目錄，驗收報告以專案內測試及本節為長期入口。

## 2026-11-18 預約到收款驗收

[replication-consistency.test.ts](../tests/replication-consistency.test.ts) 新增三個案例，涵蓋工單更新後轉單、跨入口並行重試、先開單後建工單、既有發票的報價轉換限制、舊關聯和取消。`npm test` 共 87 項通過，應用程式 ESLint 通過，Next.js 輸出 36 項靜態頁面與資源。

於 Chromium 獨立瀏覽器資料中，從預約清單新增繁中預約，再建立工單及報價。預約詳情的查看報價開啟同一張報價，由預約建立發票後，工單及報價也能開啟該發票。登錄 100 元現金、取消預約再重新整理後，同一流程仍只有一張發票，已收款為 100 元。

首次使用繁中，切換英文後仍顯示繁中服務與備註。重新整理保留英文偏好，切回繁中並縮至 390px 後可查看原發票。七次寫入均由 `/mockServiceWorker.js` 攔截，資料保存在 IndexedDB，瀏覽器頁面錯誤為零。

## 2026-11-18 訂金與尾款驗收

[operations-regression.test.ts](../tests/operations-regression.test.ts) 新增三個案例，涵蓋舊訂金請求、手動待收訂金、費用與金額變更、服務商離線、付款權限、同時重送、退款及角分結清。`npm test` 共 90 項通過。TypeScript、應用程式與測試 ESLint 均通過，正式建置產生 36 個靜態頁面與資源。

使用新的 Chromium 瀏覽器資料，從工單頁登入，以示範工單編號末四碼 0142、發票末四碼 0114 重現下列操作。

| 操作 | 本機靜態輸出的觀察 |
| --- | --- |
| 工單 → 收款紀錄 → 請求訂金 | 建立 250.35 元訂金與繁中材料說明。發票總額 3,800 元，待收時已收仍是 0。 |
| 查看訂金請求 → 客戶入口 → 設定線上付款 | 服務商未連線時，車主看到說明及聯絡店家的提示。店家從請求視窗前往設定，連結示範 Stripe 並設為主要服務商。 |
| 車主切換英文 → Pay deposit → 重新整理 | 繁中說明完整保留，待收紀錄變為 Received。收據保留原付款 ID 及說明，發票餘額為 3,549.65 元。 |
| 發票 → Mark as paid → Open Payments page | 八種方式均可選，完整收款表單帶入同一張發票及 3,549.65 元。 |
| 發票登錄 0.10 元現金 → 工單以支票結清 | 同張發票再收 3,549.55 元，合計實收 3,800 元，三筆收款均有收據。切回繁中後，車主入口仍顯示同筆已收訂金。 |

七次寫入均由實際的 `/mockServiceWorker.js` 攔截，儲存模式為 IndexedDB。瀏覽器頁面錯誤與失敗的 HTTP 回應為零。訂金與結清視窗在 390、768、1440px 皆可完整操作。結清視窗的 axe WCAG A／AA 規則檢查通過。部署版使用相同驗收資料與步驟，站點權限及核對方式見 [部署文件](deployment.md#訂金與結清的部署驗收)。

## 跨日預約改期與接續預約

使用兩個 Chromium 分頁與隔離的瀏覽器資料，從預約清單登入示範店長。於「設定 → 行事曆設定」將每時段人數設為 1。本次使用店家營業的週一與週二，驗收服務為「變速箱跨日檢修」。

| 操作 | 驗收結果 |
| --- | --- |
| 櫃台新增週一 15:30 至週二 10:00 的預約 | 表單顯示 18 小時 30 分鐘，詳情保留繁中備註。相同起訖時間無法送出。 |
| 車主選擇週二 10:00 的一小時保養，櫃台切英文並延後交車至 11:00 | 同一筆預約變為 1,170 分鐘。重新整理仍顯示新終點與原繁中資料。週曆的兩日區段分別為 15:30–18:00 與 09:00–11:00。 |
| 在改期完成後送出車主先前選擇的 10:00 | MSW 回 409，表單保留聯絡與車輛資料，重新載入可用時段。新清單移除 10:00、10:30，11:00 可選。 |
| 車主改選 11:00 並送出，再切回繁中 | 新預約為 11:00–12:00。原櫃台預約仍於 11:00 結束，兩筆均可從同一份 IndexedDB 讀回。 |

靜態輸出的 `mockServiceWorker.js` 與 `public/` 原檔逐位元相符。以上七次 POST／PATCH（含刻意觸發的一次 409）均由分頁的 Service Worker 攔截。375、768、1440px 的新增預約表單均無水平溢出，該表單的 axe WCAG A／AA 自動規則通過。多分頁重新整理另驗證啟動時已有 Service Worker 控制，工作區 API 可由 MSW 回應。

[跨模組回歸測試](../tests/replication-consistency.test.ts) 涵蓋舊資料、午夜端點、關閉多日顯示、無效範圍、同時改期、取消釋出容量、過期時段提交與成功重送。全套 92 項測試、TypeScript、應用程式 ESLint 與 36 項靜態輸出均通過。私人部署的權限及重跑方式見 [部署驗收](deployment.md#跨日預約的部署驗收)。

## 單筆預約簡訊改期與撤銷

2026-11-20 以 Chromium、Asia/Taipei 時區及獨立的 IndexedDB 開啟靜態輸出。從「設定 → 預約確認」啟用店家兩種前一天提醒，關閉另行控制的即時確認通知。登入示範店長，新增「冬季冷車啟動檢查」，備註填入「到廠前請以簡訊提醒車主。」。

| 櫃台操作 | 畫面與資料結果 |
| --- | --- |
| 用預設繁中新增 12 月 1 日週二 10:00 的待確認預約，只勾簡訊 | 清單、詳情與週曆都顯示待確認。通知紀錄只有 11 月 30 日週一 09:00 的一筆待送簡訊。 |
| 從週曆打開詳情確認預約，再回清單切換英文 | 詳情、週曆與清單同步成為已確認。英文詳情保留繁中服務名稱與備註；編輯器只有 SMS 已勾選。 |
| 從同一筆預約改到 12 月 3 日週四 10:00 | 週二的行事曆項目移到週四。週一簡訊變為已取消，12 月 2 日週三 09:00 有一筆待送簡訊。 |
| 取消預約，重新載入後切回繁中 | 清單、詳情、日程、週曆與月曆都顯示已取消。從詳情仍可查到兩筆已取消簡訊，兩筆寄送次數皆為 0，待送與 Email 筆數皆為 0。 |

本機另以 Schema 13 的舊 IndexedDB 驗證升級，包含狀態與確認旗標互相矛盾的有效及回收桶預約。重新開啟後兩筆都依狀態修正旗標，舊單一提醒的開與關分別保留。回歸測試亦涵蓋停用店家管道、只修改單一管道、已送歷史、重複儲存、舊視窗覆寫衝突及撤銷後嘗試寄送。[回歸測試](../tests/replication-consistency.test.ts)

全套 94 項測試、TypeScript、應用程式 ESLint 與 36 項靜態頁面建置通過。預約表單在 375、768、1440px 都沒有水平溢出，桌面表單通過 axe 的 WCAG A／AA 自動檢查，鍵盤空白鍵可切換簡訊選項。`out/mockServiceWorker.js` 與 `public/mockServiceWorker.js` 逐位元相同。瀏覽器確認登入、店家設定、建立、確認、改期、取消六次操作皆由該來源的 MSW 攔截，重新載入可讀回相同預約及通知紀錄。[私人部署驗收](deployment.md#單筆預約提醒的部署驗收)

## 電話預約與車主建檔

1. 以繁中開啟預約清單，在店家設定啟用 Email 與簡訊的前一天提醒，關閉兩種即時確認通知。新增一筆週四 10:00 至 11:00「煞車異音檢查」，填入技師、備註並只勾簡訊。
2. 按「查找或新增客戶」，用電話搜尋，查無資料時新增許若棠。確認電話已帶入，儲存後回到原預約。試填一筆新車，用 Escape 取消，核對未留下試填車牌，客戶、起訖、技師、維修項目、備註、確認狀態和提醒勾選都保留。
3. 用沒有連字號的電話找回同一位客戶，再用完整 VIN 查車。新增車牌「示範-六一二」，核對車主鎖定及 VIN 自動帶入。儲存預約後，清單只有一筆符合這組車主與服務的預約，該筆通知紀錄只有週三 09:00 寄往車主電話的一則待送簡訊。
4. 切到英文，從清單重新開啟詳情及編輯，檢查中文服務與備註，再以電話及車牌找回同一組資料。改選另一位車主，核對已清除舊車且無法查到原車，取消此次編輯。
5. 另開一張預約，先選現有車牌讓系統帶入車主，再替該車主新增一輛車。取消這張預約，切回繁中並重新載入。核對原車與後加的車都在 CRM、僅第一張預約成立、其前一天提醒仍只有一則。
6. 從既有工單的「關聯紀錄 → 建立預約」開啟表單，確認車主與車輛都帶入該工單的值且鎖定。取消後再次核對預約筆數。

自動回歸另涵蓋相同請求重送、錯配車主與車輛、重複車牌、轉工單後重試，以及其他視窗換車主或建立工單後的過期編輯。[測試案例](../tests/replication-consistency.test.ts) · [私人部署驗收](deployment.md#電話預約建檔的部署驗收)

2026-11-20 本機靜態版驗收中，12 月 3 日週四的預約只有一筆，唯一的模擬簡訊排在 12 月 2 日週三 09:00（台北時間）。切換繁中、英文再切回繁中，重新載入後仍可找回相同車主、車牌及提醒。登入、修改店家設定與四次建檔請求均由同來源 MSW 處理。`out/mockServiceWorker.js` 與原檔逐位元相符。

96 項測試、TypeScript、應用程式 ESLint 與 36 項靜態建置均通過。客戶及車輛的查找、新增視窗與預約表單，在 375、768、1440px 寬度都無水平溢出，桌面視窗通過 axe 的 WCAG A／AA 自動檢查。本機另重跑了上一輪的週二改週四再取消，兩則歷史簡訊都已撤銷。
