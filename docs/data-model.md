# 資料模型與遷移

[返回文件索引](README.md)

## 儲存與版本

核心 `Database.version` 為 1，擴充模型使用 `replica.schemaVersion`，目前為 10。[mocks/database.ts](../mocks/database.ts) 負責初始化、遷移與保存。

| 位置 | 名稱與用途 |
| --- | --- |
| IndexedDB | 資料庫 `ari-demo-workspace`，object store `workspace`，key `current` |
| localStorage | fallback 及舊資料匯入鍵 `ari-demo-workspace-v1` |
| localStorage | 介面語言鍵 `ari-interface-locale` |
| sessionStorage | 目前分頁示範登入鍵 `ari-demo-session` |
| BroadcastChannel | `ari-demo-workspace`，通知其他分頁重新取得資料 |
| Web Lock | `ari-demo-workspace-write`，序列化同來源的資料操作 |

讀寫優先使用 IndexedDB，再使用 localStorage，受限環境可使用記憶體。`GET /workspace` 回傳 `storageMode`。儲存錯誤以 HTTP 507 回報，UI 保留錯誤及可用的草稿／匯出入口。Web Locks 的可用性依瀏覽器而定，跨分頁的版本檢查仍由 handler 執行。

## 核心實體

完整型別以 [lib/types.ts](../lib/types.ts) 為準。

| 實體 | 核心關聯與欄位 | 相關能力 |
| --- | --- | --- |
| Customer | 姓名聯絡、帳單地址、車隊、稅務、折扣、工資、加價、付款條件、credit | CRM-01～03 |
| Vehicle | customerId、車牌、VIN、規格、mileage、odoUnit、deferredNotes | CRM-04～05 |
| WorkOrder | number、customerId、vehicleId、items、status、技師、優先度、日期、版本 | DOC-01～02 |
| Invoice | kind `Invoice`／`Estimate`、number、total、paid、status、dueAt、version | DOC-03、PAY-02 |
| LineItem | type `Part`／`Labor`、quantity、price、cost、partId、taxRate、declined | DOC-04～06 |
| Payment | invoiceId、amount、method、status、createdAt、requestId、transactionId、receiptId、退款與費用 | PAY-01～05 |
| Appointment | 客戶／車輛、日期時間、duration、技師、服務、狀態、關聯文件 | SCH-01～04 |
| Part | SKU、名稱、類別、數量、最低量、售價、成本、供應商與倉位 | INV-01～06 |

`DocumentOptions` 共用折扣規則、稅額、其他費用、模板、政策、揭露回答、簽名、里程、檢查 ID、文件日期與 PO 編號。

## 擴充模型

[lib/replica.ts](../lib/replica.ts) 定義 `DemoRecord`、`ResourceKey`、`ReplicaDatabase` 及通用表單欄位。`DemoRecord` 只使用字串、數字、布林或字串陣列，會計明細、檢查結果、郵件設計及附件等複合資料以 JSON 字串保存，透過對應 parser 還原。

`replica.records` 保存稅務、終端機、供應商、會計單據、工資服務、套裝、資產、輪胎、檢查模板、檢查、提醒、活動、分期、工時、人員、使用者、角色、薪資、評價、Leads、對話、訊息、標籤、優惠券、快速筆記、模板及診斷等資源。

另有專用集合保存下列資料。

| 集合 | 內容與權威型別 |
| --- | --- |
| `documentDrafts` | [DocumentDraft](../lib/document-drafts.ts)，擁有者、來源版本、完整表單值及提交結果 |
| `documentRecoveryRequests` | 恢復操作 requestId 與結果草稿的對照 |
| `paymentReceipts` | [PaymentReceipt](../lib/payment-receipts.ts)，店家、客戶及付款分攤快照 |
| `customerCredits` | [CustomerCreditEntry](../lib/customer-credit.ts)，抵用金調整台帳 |
| `inventoryCosts` | [InventoryCosts](../lib/inventory-costs.ts)，成本基準與可啟停的成本事件 |
| `booking` | [BookingConfiguration](../lib/booking.ts)，欄位、時段、容量與服務 |
| `notifications` | [DemoNotification](../lib/notifications.ts)，排程、送達、失敗、重試與內容快照 |
| `workflow`／`jobDetails` | 自訂工單狀態、看板及詳情事件 |
| `invoiceTimeAssignments`／`customTimeActivities` | [工時模型](../lib/time-tracking.ts)，工資列指派與自訂活動 |
| `templateHistory`／`templateBackups`／`templateJobs` | [模板模型](../lib/templates.ts)，版本與模擬 AI／圖片工作 |
| `sessions`／`leadEvents` | 示範登入活動與店家頁事件 |
| `trash` | 已刪除記錄快照、資源名稱與刪除日期 |

## 金額與歷史快照

金額通常以 `roundMoney` 保留兩位小數。實收淨額由付款狀態及 `refundedAmount` 計算。Pending、Voided、Refunded 的淨額為零。付款總額、手續費、車主實付及店家結算金額各自保存。

折扣以 `discountRule` 保存 `type`、`value`、`source`，`discount` 保存當次計算後金額。百分比隨有效工料小計重算，固定折扣以小計為上限。舊文件已有的折扣金額遷移為 Fixed，歷史金額可重現。

套裝加入文件時保存 `packageId`、`packageInstanceId`、`packageName`、`packagePrice`，並把售價分攤至工料。後續套裝目錄調價影響新加入的套裝。工料成本與售價在正式文件各有快照，採購成本變動透過成本事件影響庫存及後續新增工料。

文件可保存模板、政策、寄送內容及渲染快照。付款收據保存開立時的店家、客戶、幣別與分攤內容，顯示時再查付款目前狀態、淨額與退款。原始付款內容與後續交易結果可同時追溯。

## 日期、里程及狀態

`invoiceDate`、`orderDate`、`scheduledDate`、`dueAt` 使用日期字串。`createdAt` 與生命週期時間可保存日期或 ISO／datetime-local 字串。報表由使用者選擇 Created Date、Invoice Date、Paid Date 或其他適用基準。

里程正規值為 `km`、`Miles`、`Hours`，舊別名經 `normalizeOdometerUnit` 處理。車輛單位優先於店家預設。正式文件保存 `odoIn` 與 `odoUnit`，模板使用文件快照顯示當時里程。

工單可自訂狀態。帳單完整狀態與手動狀態規則見 [付款文件](features/payments-accounting.md)，狀態列舉以 [invoice-status.ts](../lib/invoice-status.ts) 為準。

## Schema 10 遷移

此次遷移補入折扣規則、文件日期及里程快照、草稿恢復 request 對照與付款收據。既有付款會以交易 ID 及客戶分組建立收據，早期資料可取得的店家與客戶資訊以遷移當時資料建立快照。

已知預設模板的舊版 HTML 會升級文件日期與 PO 佔位符，對應的預設文件模板快照一併升級。自訂 HTML 由使用者保存的內容決定。付款收據預設模板在缺少時補入。

遷移函式亦保留先前版本的人員、庫存、預約、工時、通知、診斷、里程及草稿升級。完整條件與歷史版本處理以 `migrate` 函式為準，升級應搭配既有資料情境驗證。
