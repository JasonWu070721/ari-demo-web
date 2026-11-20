# 資料模型與遷移

[返回文件索引](README.md)

## 儲存與版本

核心 `Database.version` 為 1，擴充模型使用 `replica.schemaVersion`，目前為 14。[mocks/database.ts](../mocks/database.ts) 負責初始化、遷移與保存。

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
| Customer | 姓名、逗號分隔多 email、地址與 latitude／longitude、車隊、稅務、折扣、工資、加價、付款條件、credit | CRM-01～03 |
| Vehicle | customerId、車牌、VIN、規格、mileage、odoUnit、deferredNotes | CRM-04～05 |
| WorkOrder | number、customerId、vehicleId、items、status、技師、優先度、日期、版本 | DOC-01～02 |
| Invoice | kind `Invoice`／`Estimate`、number、total、paid、status、dueAt、version | DOC-03、PAY-02 |
| LineItem | type `Part`／`Labor`、name／description、quantity／price／cost、partId／serviceId、unit、pricingMode／hours／rate／fixedRate、taxable／taxRateSource／customTaxRate／taxRate、declined | DOC-04～06 |
| Payment | invoiceId、amount、method、status、createdAt、requestId、transactionId、receiptId、退款、費用政策 feePolicy、checkNumber、cardLast4／cardBrand、version | PAY-01～05 |
| Appointment | 客戶／車輛、開始與結束日期時間、總分鐘數、技師、服務、status、emailReminder、smsReminder、關聯文件 | SCH-01～04 |
| Part | SKU、名稱、類別、數量、最低量、售價、成本、供應商與倉位 | INV-01～06 |

`DocumentOptions` 共用折扣規則、稅額、其他費用、模板、政策、揭露回答、簽名、里程、檢查 ID、文件日期與 PO 編號。

預約以 `workOrderId` 關聯工單。由預約開立的單據保存 `appointmentId`，有工單時也保存 `workOrderId`。工單晚於單據建立時，補上相同客戶與車輛的 `workOrderId` 並提升單據版本。較早的單據可透過有效的預約與工單關聯查找。已開立的歷史單據保留供帳務核對。

預約以店家當地日期與時鐘儲存 `date`、`time`、`endDate`、`endTime`，`duration` 為兩端相距的整數分鐘數。Schema 13 舊紀錄缺少 `endTime` 時，以既有結束日期（空值則取開始日期）的開始鐘點加上舊時長，推得結束時間。讀取不需重設資料，編輯儲存後會寫入完整起訖。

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

新訂金請求沿用 `Payment`，另外保存 `depositRequest.amount`、`description`、`requestedAt` 作為開立快照。車主付款時使用同一筆資料與收據，保存實際付款日、服務商及費用。舊版由請求入口產生的 Pending Deposit 可依原系統備註與交易欄位識別，首次線上付款時補入請求快照。一般手動收款與批次分攤維持原來的資料格式。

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

## Schema 11 與新增快照

服務提醒補齊 `serviceDate`、`serviceOdometer`、`recurrenceMonths`、`recurrenceOdo`、`unit`、`notificationDays` 與 `version`。舊 Months／Days／Weeks／Years 資料的日期及週期依既有值保留，里程單位依車輛正規化，舊提醒的零到期里程按當前里程及週期補入。新建及編輯的工單提醒、獨立提醒與診斷轉提醒共用正規化規則。

舊 `Reports.Export` 權限升級為 `Reports.View` 及 `Reports.Create`。付款補入版本，新增交易保存建立時的 `feePolicy`，付款更正依該政策重算分攤手續費，舊交易依既有費用保存歷史。

套裝 `items` 以 JSON 字串保存明細，每列包含 `type`、`referenceId`、`name`、`description`、`quantity`、`price`、`cost`。`priceMode` 為 Calculated／Fixed，`partIds`／`serviceIds` 同步保留，舊套裝仍可從參照清單展開。服務 `pricingMode` 為 Hourly／Fixed，無值的舊服務沿用店家計價設定。

檢查模板保存 `appearance` JSON，包含字型、字級、兩個色彩、logo／banner 及聲明覆寫。檢查單保存生效時的 `appearanceSnapshot` 與 `templateVersion`。付款收據的 `revisions` 保存更正前版本、分攤與原因，當前分攤反映更正值，開立時店家及客戶資訊仍可追溯。

回收桶到期日由 `deletedAt + 7 days` 計算，讀取及保存時清理到期記錄。[trash.ts](../lib/trash.ts) 為 UI 與 mock 共用的期限規則。

## Schema 12 與相容處理

已知舊預設文件模板補上獨立明細說明，預設收據補上手續費標籤與金額。升級比對完整預設 HTML，符合時提升模板版本，並更新已知預設 templateSnapshot。自訂 HTML 與 customLayout 依保存內容讀取，已寄送 renderedSnapshot／emailSnapshot 保存原內容。

工料稅額與計價 metadata 於編輯及正式 API 讀取時正規化，舊明確 taxRate 0 保留免稅結果。Document 稅率跟隨整份文件，Custom 使用 customTaxRate。Hourly／Fixed 的有效 quantity／price 是金額計算來源，另一種模式的欄位供切換恢復。

文件寄送增加 sendRequests，保存 requestId、版本及選取的郵件模板。renderedSnapshot.documentVersion 記錄寄送時文件版本，與 templateVersion 分別保存。發送前的 expectedVersion 會與正式文件比對。

採購單的 sourceDraftId／sourceDocumentKind 保存草稿來源，正式提交回填 documentId／workOrderId 及客戶／車輛。Pending 付款保存 provider 與 feePolicy，POS 政策另有 label／paidByClient／percent／fixed。舊交易保留既有費用資料，明確改綁 Pending processor 時重新建立政策。

檢查 appearance 及 appearanceSnapshot 新增 textColor、bannerColor、logoSize、companyFontSize。缺少欄位時由對應檢查偏好提供回退值。工時 Notes 編輯保留原始秒數、毫秒與時區。

## Schema 13 與稅務來源

工料新增 `taxableSource`，Default 表示客戶與店家預設，Manual 表示逐列選擇。`manualTaxable` 保留手動選擇，免稅客戶使有效 taxable 及 taxRate 為零，切回一般客戶時恢復該選擇與 customTaxRate。文件及跨頁草稿保存相同欄位。

升級舊資料時，缺少來源欄位且原客戶為免稅客戶的明細推定為 Default。其他既有免稅列推定為 Manual，保存原結果。舊免稅客戶資料沒有逐列操作歷史，無法還原當時是否另有手動免稅，這項推定用於後續換客戶。遷移本身保留既有金額。

工時以 LineItem.hours 為優先，舊資料回退 quantity。Fixed 模式的 quantity／price 仍決定計費，hours／rate 分別供排程、工時預算及模板顯示。工資 task 依 item ID 配對，舊名稱配對僅用於工單明細與 task 名稱各自唯一的情況。

舊複製工單的同名工資若缺少正確 ID 對照，活動顯示 Unassigned，可在 Activities 逐筆重新指派。缺少對照的項目保留原 task 資料，新增明確 ID 的指派後即可正常追蹤。

文件時間輸入保留秒及毫秒。表單值對應既有時間時保存原時間字串，API 明確指定的新時間沿用原合約格式。付款收據修訂另保存修訂前 transactionId，分次 POS 的合併收據列出各次實際交易編號。

## Schema 14 與預約提醒

櫃台建立的 `Customer`、`Vehicle` 與 `Appointment` 可保存 `operationRequestId`，供同一次建檔重試時找回原記錄。舊資料可省略此欄，沿用 Schema 14。車主線上預約沿用自身的 `requestId`。未送出的電話預約保存在開啟中的表單，已儲存的客戶與車輛則各自寫入工作區。

每筆預約保存 `status`、`emailReminder` 與 `smsReminder`。相容欄位 `confirmed` 隨狀態更新，Confirmed、Checked in、Completed 為 true，Unconfirmed、Cancelled 為 false。`reminder` 表示至少選了一種前一天提醒。

升級時一併處理有效預約與回收桶中的預約。舊 `confirmed` 與 `status` 衝突時採用狀態。缺少個別管道時，舊 `reminder: false` 代表兩種皆不選，舊值為 true 或缺漏時保留原先可由店家啟用兩種提醒的行為。既有明確管道值優先保留。每次排程仍須店家啟用同一管道。[預約欄位規則](../lib/appointment-options.ts)
