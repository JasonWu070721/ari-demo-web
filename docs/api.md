# MSW API 合約

[返回文件索引](README.md) · [完整路由目錄](api-routes.md)

## 共用規則

業務 API 基底為 `/api/v1`，使用 JSON body。UI 透過 [lib/api.ts](../lib/api.ts) 呼叫，MSW 在瀏覽器攔截。handler 註冊順序由 [mocks/handlers.ts](../mocks/handlers.ts) 決定，專用 handler 排在通用資源 handler 前。

| 項目 | 合約 |
| --- | --- |
| 登入 | `POST /session/login`，body 為 `{ "userId": "users-1", "pin": "1234" }`，回傳 token |
| 示範 session | header `x-demo-session`，目前分頁 token 保存在 sessionStorage |
| 車主流程 | `x-demo-public: true` 用於 booking／client portal 的指定 API，模板預覽僅允許 Invoice／Inspection 目標及已存模板 |
| 版本檢查 | 各版本化資源傳入 `expectedVersion`，文件另可傳 `expectedDraftVersion` |
| 重試 | 對需要去重的操作沿用相同 `requestId`，草稿提交另使用 `draftId` 保存成功結果 |
| 錯誤 | JSON `{ "message": "..." }`，前端 `ApiError.status` 保留 HTTP status |
| 常見 status | 200 成功，201 新建，401 session，403 權限，404 來源缺少，409 版本衝突，422 業務驗證，507 保存失敗 |

部分早期 endpoint 的建立操作回傳 200，例如 `POST /invoices/:id/payments` 回傳更新後帳單。批次付款回傳 201 及付款陣列。呼叫端應依對應 handler 合約處理結果。

`GET /workspace` 提供聚合資料與 storageMode，UI 以此建立關聯。此 Demo 的角色驗證及資料遮罩位於本機模擬層，網站訪問由 Codex Sites 的私人權限管理。

## 正式文件儲存

一般操作使用 `/editor/workOrders` 或 `/editor/invoices`。Invoices 資源依 body 的 kind 建立 Invoice 或 Estimate。

```json
{
  "kind": "Invoice",
  "customerId": "customer-1",
  "vehicleId": "vehicle-1",
  "title": "定期保養與機油更換",
  "number": "",
  "poNumber": "車隊採購-001",
  "invoiceDate": "2026-11-15",
  "orderDate": "2026-11-14",
  "scheduledDate": "2026-11-18",
  "createdAt": "2026-11-15T09:00",
  "dueAt": "2026-11-22",
  "odoIn": 18200,
  "odoUnit": "km",
  "taxRate": 5,
  "discountRule": { "type": "Percentage", "value": 10, "source": "Manual" },
  "other": 0,
  "otherTax": 0,
  "items": [
    { "id": "labor-1", "name": "定期保養工資", "type": "Labor", "quantity": 1, "price": 1200, "cost": 840 }
  ]
}
```

編輯使用 `PATCH /editor/invoices/:id`，包含目前文件 `expectedVersion`。具有已保存草稿時另外傳 `draftId`、`expectedDraftVersion`。handler 依已存在文件的 kind 檢查授權，驗證所有關聯與金額後才更新資料。

`discountRule` 是重算依據，`discount` 為相容欄位。套裝帶入時前端使用 `packageItems` 產生分攤工料，handler 保存各列售價、成本與套裝來源。完整定價規則見 [文件功能](features/documents.md)。

`POST /invoices/:id/convert` 將 Estimate 原記錄轉成 Invoice，保留文件 ID 與已設定的到期日，使用發票編號及模板並提升版本。已完成轉換的 request 可取得相同結果。預約流程已有關聯發票時回傳 422，報價詳情提供開啟該發票的入口。

## 預約轉工單與單據

`POST /editor/appointments` 與 `PATCH /editor/appointments/:id` 接收 `date`、`time`、`endDate`、`endTime`。例如 12 月 7 日 15:30 到 12 月 8 日 10:00，回應的 `duration` 為 1110。明確起訖優先於傳入的時長，結束早於或等於開始、無效日期或時間回傳 422。舊格式仍可用開始時間與 `duration`。編輯器送出開啟時的 `expectedStart`、`expectedEnd`，格式為 `YYYY-MM-DDTHH:mm`，其他視窗先改期時回傳 409。

預約編輯器接收布林欄位 `emailReminder` 與 `smsReminder`。例如 `{"emailReminder":false,"smsReminder":true}` 表示單筆只選簡訊。PATCH 省略的管道保留原值。舊 payload 的 `reminder` 仍可同時設定兩個管道，明確提供的單一管道值優先。布林欄位格式錯誤回傳 422。編輯器同時送出 `expectedStatus`、`expectedEmailReminder` 與 `expectedSmsReminder`，資料已由其他操作變更時回傳 409。

`PATCH /appointments/:id` 以 `status` 更新狀態，可帶 `expectedStatus` 檢查舊值。建立、改期及取消的回應已包含這次變更，相關提醒在同一次 MSW 寫入中更新。每筆提醒在 `replica.notifications` 以 `reference` 關聯預約，`kind` 為 `Appointment reminder`。取消的紀錄再呼叫 `POST /notifications/:id/deliver` 會回傳 409。[預約確認與提醒管道](features/scheduling-inspections-reminders.md#預約確認與提醒管道)

`GET /booking/availability` 及 `POST /booking` 共同計算所選服務整段時間的同時占用量。接續預約可以從前一筆結束的分鐘開始。送出時容量已滿會回傳 409。操作見 [跨日預約與改期](features/scheduling-inspections-reminders.md#跨日預約與改期)。

`POST /appointments/:id/work-order` 建立帶有預約客戶、車輛、預定日、技師和備註的工單。`POST /appointments/:id/document` 接收 `{ "kind": "Estimate" }` 或 `{ "kind": "Invoice" }`，使用已關聯工單的工料與價格，或者由未轉工單的預約建立初始工資項目。兩個入口皆以 201 回傳新記錄，以 200 回傳既有關聯記錄。取消的預約若尚無對應記錄，回傳 422。

轉單需要 Appointments.Edit 及目標模組的 Create 權限。從已關聯工單帶入工料另需 Work orders.View。既有單據可依各自模組的 View 權限從介面開啟。從工單呼叫 `/work-orders/:id/invoice` 或其建立報價動作時，也會查找同一預約流程的單據。

## 電話預約建檔

客戶、車輛、預約分別送出 `POST /editor/customers`、`POST /editor/vehicles`、`POST /editor/appointments`。每次新增表單產生一個 `requestId`，重試同次操作使用同一個值。首次建立回傳 201，重送成功的請求回傳 200 與既有記錄。車輛重送若更換車主回傳 409，另一個新增請求使用既有車牌回傳 422。預約的車主與車輛必須配對。

編輯預約可附上開啟表單當時的 `expectedCustomerId`、`expectedVehicleId` 與 `expectedWorkOrderId`（尚無工單時為空字串）。其中一項已變更就回傳 409。線上預約換車主時會清除舊的指定電話與信箱，待送通知依新車主資料更新。同一位車主編輯其他欄位時保留預約原本的聯絡方式。[電話預約操作](features/scheduling-inspections-reminders.md#電話預約建檔)

## 草稿與衝突恢復

`POST /document-drafts` 保存完整 `DocumentDraftValues`，包含表單 fields、工料、折扣規則、其他費用稅額、客戶／車輛、揭露回答、里程單位及檢查連結。更新草稿傳 `expectedVersion`。`sourceVersion` 保存開啟原件時的版本，擁有者由 session 決定。

```json
{
  "id": "draft-example",
  "kind": "Invoice",
  "documentId": "invoice-example",
  "sourceVersion": 3,
  "returnPath": "/invoices/",
  "expectedVersion": 1,
  "values": {
    "customerId": "customer-1",
    "vehicleId": "vehicle-1",
    "items": [],
    "fields": { "title": "待確認維修內容" },
    "taxRate": 5,
    "discount": 0,
    "discountRule": { "type": "Fixed", "value": 0, "source": "Manual" },
    "couponCode": "",
    "answers": [],
    "dueDate": "2026-11-22",
    "display": "Detailed"
  }
}
```

空工料可作為暫存草稿，正式文件會套用完整工料及必填欄位驗證。跨頁工具使用 `POST /document-drafts/:id/append`，以 requestId 去重帶回的工料、診斷、檢查或備註。

`GET /document-drafts/:id/recovery` 回傳草稿、可見的目前文件及文件版本。`POST /document-drafts/:id/recover` 傳入下列資料。

```json
{
  "action": "rebase",
  "expectedVersion": 2,
  "expectedDocumentVersion": 4,
  "requestId": "recovery-example",
  "values": {}
}
```

上例 `values` 應替換為完整草稿值。`reload` 使用原件最新內容，`rebase` 保留傳入值並更新基礎版本，`copy` 建立新草稿並重設正式編號及生命週期欄位。copy 可傳 `kind` 指定新文件類型，並檢查該類型的 Create 權限。

原件再次改版時回傳 409。已成功提交的舊草稿可建立指向既有正式文件的新編輯草稿，原提交結果仍可重試取得。原件已刪除時提供另存新文件。恢復結果的 request 對照可避免回應遺失後重複建立草稿。

## 收款與收據

```json
{
  "allocations": [
    { "invoiceId": "invoice-a", "amount": 500 },
    { "invoiceId": "invoice-b", "amount": 300 }
  ],
  "method": "Cash",
  "received": true,
  "createdAt": "2026-11-15",
  "notes": "車主合併支付兩張保養帳單",
  "requestId": "payment-example"
}
```

`POST /payments/batch` 要求同一客戶、無重複帳單、金額大於零且不超過餘額、付款方式有效及狀態可收款。先驗證所有分攤，再一起建立交易。回傳每筆 Payment，含共用 transactionId 及 receiptId。

`POST /payments/:id/receive` 確認 Pending，`POST /payments/:id/transaction` 使用 `action` 為 Refund／Void、reason、requestId 及退款 amount。重試會沿用已執行結果。付款與退款更新帳單版本，讓同時開啟的文件草稿能偵測衝突。

`GET /payment-receipts/:id` 接受收據 ID 或付款 ID，回傳 `receipt` 快照及 PDF 用 `export`。`POST /templates/render` 的 Payment target 需要 Payments.View。費用、狀態及退款語意見 [付款文件](features/payments-accounting.md)。

| 收款操作 | 合約 |
| --- | --- |
| `POST /invoices/:id/deposit-request` | 店員需 Payments.Create。接受 `amount`、選填 `description`、`requestId`。新增回 201 Pending Payment，原請求重送回 200。內容不同或已有另一筆待收請求回 409。 |
| `POST /client-portal/:id/pay-deposit` | 車主傳入 `customerId`、`paymentId`、`expectedVersion`、含費用的 `chargedAmount`。成功回 200 與原付款 ID、Received 狀態。車主、發票或訂金不符回 404。付款關閉、費用或版本變更、餘額不足回 409。 |
| `POST /invoices/:id/payments` | 店員需 Payments.Create。快速結清使用 `fullBalance: true`、畫面餘額 `amount`、八種快速方式之一及 `requestId`。餘額變更回 409。一般部分付款可收至兩位小數。 |

## 通用資源與設定

`/records/:resource` 提供清單與新建，`/records/:resource/:id` 提供編輯，`/records/:resource/:id/actions` 執行資源特有操作。實際資源與欄位由 [resources](../lib/replica.ts) 定義，會計、行銷、分期、提醒等優先使用各自的專用 API。

`POST /delete-records` 使用 `{ "resource": "payments", "ids": ["payment-example"] }`。刪除與還原會執行領域約束，包含已收款帳單、關聯資料、庫存成本、抵用金及工時衝突。

`PATCH /preferences` 保存業務偏好，booking／workflow／tax／POS／整合另有專用驗證。可用路由、HTTP method 與來源位置逐一列於 [api-routes.md](api-routes.md)。

## 深層介面與補充合約

| 操作 | Payload 與結果 |
| --- | --- |
| `PATCH /templates/assignment/:kind/:id` | `{ templateId, expectedVersion, requestId? }`，提升文件版本，回傳文件，過期 409 |
| `POST /invoices/:id/send` | `{ expectedVersion, requestId, emailTemplateId? }`，回傳 sent／version／sentAt／replayed，報價可轉 Sent，過期 409，相同 requestId 去重 |
| `POST /document-catalog/:resource` | parts／services 欄位與 requestId，Inventory.Create，建立後回傳目錄項目，重送回傳原項目 |
| `GET /crm-assists/:resource/samples?tool=...` | customers／vehicles 的繁中候選假資料 |
| `POST /crm-assists/:resource/lookup` | `{ tool, sampleId?, input?, imageName?, values? }`，回傳待確認的 values／details |
| `GET /inventory/services/catalog` | 預設服務與匯入識別 |
| `POST /inventory/services/import` | `{ ids, requestId }`，多選匯入，需 Inventory.Create |
| `POST /inventory/packages`、`PATCH /inventory/packages/:id` | name、items[]、priceMode、price，編輯加 expectedVersion，詳見 handler |
| `PATCH /payments/:id` | `{ amount, method, createdAt, notes, checkNumber?, cardLast4?, cardBrand?, terminalId?, processor?, expectedVersion, requestId }`，原子更正帳單與收據，Pending 可明確改綁已連線 processor |
| `POST /payments/:id/actions` | `{ action, expectedVersion, requestId, outcome? }`，action 為 check-status／process-online／quickbooks／sms |
| `POST /integrations/QuickBooks/sync` | `{ resource: 'customers'／'payments', ids: [...] }`，該模組 Edit，回傳 records／resource／ids |
| `POST /reminders`、`PATCH /reminders/:id` | canonical 提醒欄位，可帶 workOrderId，編輯加 expectedVersion |
| `POST /inspection-templates`、`PATCH /inspection-templates/:id` | 原 categories 加 appearance 外觀物件，編輯加 expectedVersion |
| `DELETE /trash` | 清空目前有效回收桶，Settings.Edit，回傳 deleted |

CarMD `/carmd/report` 回傳車輛、VIN、里程、單位與 section 識別。ProDemand 目錄與轉入會驗證示範連線。`POST /import` 在任何建檔前拒絕第 501 筆資料。


文件 items 支援 description、unit、serviceId、pricingMode、hours、rate、fixedRate、taxable、taxRateSource 與 customTaxRate。正式文件使用有效 quantity／price 計算。taxRateSource 為 Document／Custom，稅率範圍 0～100。

供應商採購的 prepare／下單請求可帶 draftId。伺服端檢查草稿擁有者及客戶／車輛，下單保存 sourceDraftId。`POST /editor/workOrders`、`POST /editor/invoices` 及文件 PATCH 成功時，同步回填相符採購的 documentId／workOrderId。相同採購 requestId 與同一草稿正式提交均可重試。

`POST /pos/pair` 要求對應 Square／360Payments 已連線。單筆及批次付款、付款編輯、Pending 確認與 process-online 皆檢查適用的服務商／終端機前置條件。POS 設定可傳 posFeePaidByClient、posFeeLabel、posFeeType（Percent／Fixed）及 posFeeValue，百分比最大 100。

檢查 appearance 新增 textColor／bannerColor（六碼 hex）、logoSize（30～220）及 companyFontSize（14～48）。偏好欄位對應 inspectionTextColor／inspectionBannerColor／inspectionLogoSize／inspectionCompanyFontSize。Profile 的 showPaymentDetails 為布林開關。

## 跨模組修正合約

- `POST /activity/comments` 接受 text 及 requestId。Settings.Edit 可新增，文字長度 1～4,000，首建 201、相同內容重試 200、識別碼內容衝突 409。
- `GET /activity/sessions` 回傳 role 及 activityOn，此網頁 Demo 的平台為 Web。
- `POST /payments/:id/actions` 增加 process-pos，要求 Pending Card、terminalId、expectedVersion、requestId，可帶 outcome。斷線回傳 409，模擬拒絕／取消回傳 422，成功保存交易、費用及收據。
- `PATCH /accounting/documents/:id` 與 `PATCH /financing/applications/:id` 支援編輯 requestId 重試。過期版本及同識別碼不同內容回傳 409。
- `POST /delete-records` 會檢查採購 documentId 與分期 paymentId，含關聯的批次刪除維持完整資料並回傳 422。
- 文件工料接受 taxableSource 與 manualTaxable，客戶免稅使有效 taxRate 為零，明細可保留原手動選擇供切換恢復。
