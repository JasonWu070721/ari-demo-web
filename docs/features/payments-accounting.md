# 收款、收據、分期與會計

[返回文件索引](../README.md) · 功能 ID PAY-01～PAY-06、ACC-01～ACC-02

## 付款入口

`/payments/` 提供付款清單、待收款確認、新增收款、交易操作、收據、批次刪除及回收還原。發票詳情與客戶帳單列提供該張帳單的收款入口。

新增收款先選客戶，再選一張或多張有餘額的發票，填寫分攤金額、付款方式、日期、備註及是否已收到。API 先驗證整批內容，再一起建立交易與更新餘額。同一 requestId 重試會取得原結果。

UI 與 API 支援的付款方式以 [paymentMethods](../../lib/replica.ts) 為準，包含現金、支票、刷卡、線上付款、匯款、PayPal、其他、訂金、小費、電話轉帳、消費分期及帳戶抵用金等示範方式。

## 帳單狀態

Invoice 提供 Open、Sent、Approved、Not Paid、Paid、Past Due、Warranty、Special Order、Refunded、Written Off、Voided。舊 Unpaid／Overdue／Written off 透過顯示層對應。狀態控制保存歷史、操作者、更新時間與版本。

手動選擇的狀態會保存 `manualStatus`。一般收款、批次收款、待收款確認、分期入帳、退款、刪除與還原付款共同使用付款狀態更新函式，保留手動狀態及 Warranty／Special Order 等特殊狀態。自動狀態則依付款餘額更新。

Draft、Voided、Written Off、Refunded 無法新增收款。每筆有效分攤須大於零、保持兩位小數並不超過餘額。同一批次須屬同一客戶，帳單 ID 須唯一。

每次已實收金流變更都提升帳單版本，編輯中的文件草稿可偵測外部付款變化。`paidAt` 由仍有淨實收的付款求最近日期，退款或作廢後以其他有效付款重新計算。手動變更文件付款時間的語意見 [逐筆文件設定](documents.md)。

實作位於 [invoice-status.ts](../../lib/invoice-status.ts)、[payments.ts](../../lib/payments.ts)、[payment-handlers.ts](../../mocks/payment-handlers.ts) 及 [invoice-status-handlers.ts](../../mocks/invoice-status-handlers.ts)。

## Pending、訂金與手續費

未勾選 Received 的付款保存為 Pending，金額尚未計入帳單實收。確認收到時重新檢查帳單狀態、餘額及抵用金，成功後更新帳單與收據目前狀態。訂金請求保存金額與事件，可從帳單詳情查看。

線上付款與 POS 費用依店家設定計算。Payment 分開保存帳單分攤額、processingFee、chargedAmount 與 settledAmount。線上付款與 POS 各有車主承擔開關、費用標籤、固定金額／百分比及費用值。刷卡終端機的配對與斷線由 MSW 模擬。

消費分期付款會導向 Financing 工作區並帶入帳單與金額，申請及入帳使用分期流程。

Pending 線上付款綁定建立時的 processor 與 feePolicy。改選主要服務商後，處理該筆付款仍檢查原服務商是否連線，並使用原費用快照。Pending 編輯器可明確改綁已連線的 processor，重新建立該次費用政策。已完成交易保留自己的費用結果。

Square／360Payments 終端機配對需要對應服務商已連線。POS 建立、編輯與待收款確認都再次檢查連線及終端機狀態。多張帳單共用交易時，固定費只計一次，兩位小數尾差由最後一筆分攤吸收。費用標籤保存在交易與收據快照，舊 compound 百分比加固定費仍可讀取。

## 訂金到尾款

1. 從發票詳情，或已關聯發票的工單 → 收款紀錄，按「請求訂金」。填寫金額與說明。尚未啟用線上付款時可保存待收請求，視窗提供付款服務商設定入口。
2. 按「查看訂金請求」→「客戶入口」。車主可在這張數位發票看到說明與金額。店家已設定主要服務商、連線有效且允許線上付款時，車主可按「支付訂金」。按鈕顯示含車主應付手續費的金額。
3. 付款後，原訂金紀錄變為已收款，發票以訂金本金抵減餘額。原收據更新交易編號、付款日與費用，付款清單可查到同一筆紀錄。手動登錄的待收訂金另行管理。訂金高於剩餘餘額時，車主入口會提示聯絡店家。
4. 櫃台可在發票詳情輸入含兩位小數的部分金額。結清時，在工單或發票按「標記已付款」，選擇抵用金、現金、支票、刷卡、PayPal、匯款、電話轉帳或其他，再確認收取畫面上的全部餘額。需記錄支票號碼、卡別或分攤時，按「開啟收款頁面」即可帶入原發票與餘額。

快速結清會建立實收紀錄與收據，沿用既有手動帳單狀態、抵用金及退款規則。API 會重查當下餘額。另一分頁先入帳時，舊金額回傳衝突供櫃台重新確認。車主付款也會重查費用、請求版本及線上付款設定。

## 應收餘額

[invoiceBalanceDue](../../lib/payments.ts) 為應收的共用規則。有效 Invoice 的餘額為 total 減 paid、最低為零並保留兩位小數。Estimate、Draft、Voided、Written Off／Written off 及 Refunded 的應收為零。

客戶詳情 KPI、Invoices & Estimates 的 Balance due 欄與合計、Statement、帳單詳情、客戶入口、Dashboard、應收報表與資料匯出採同一規則。對帳單保留有效已付帳單供核對，排除免收及作廢狀態。客戶帳單表的 Total 仍顯示各文件原始金額，付款入口依可收款條件呈現。

## 退款、作廢與回收桶

付款交易提供部分／全額 Refund 與 Void，需原因及 requestId。退款不得超過目前淨實收，已關閉交易有重試與狀態檢查。部分退款後的交易保留 Partially refunded，全額為 Refunded，作廢為 Voided。

付款刪除會將淨額從帳單實收扣除並保留回收桶快照。還原先確認帳單仍存在、餘額及抵用金有效，再回補淨額。Pending 還原也要求帳單存在。零淨額的退款／作廢紀錄還原後可供追溯，最近收款日期仍以有效實收紀錄計算。

## 付款收據

收據可從付款成功後的收據視窗、付款交易紀錄及帳單付款列開啟。單筆付款取得一份收據，多張帳單的同一交易與客戶共用一份收據。編號格式為 `RCPT-YYYY-00001`。

收據保存開立時的店家、地址、電話、email、統編、標誌、客戶聯絡與帳單地址、幣別、交易 ID，以及每張帳單的編號、車牌、金額、方式、費用與備註。後續客戶或店家改名，仍可重現原始資訊。

預覽顯示目前交易狀態、原付款、實際支付、目前淨實收與已退款。付款被刪除時保留收據快照，淨實收依目前仍存在的付款計算。

| 輸出 | 行為 |
| --- | --- |
| 模板預覽 | Payment Receipt 文件類型，使用 receiptClass 展開帳單分攤列 |
| Print / PDF | 列印目前 iframe 模板，可由瀏覽器存成 PDF |
| Export HTML | 匯出目前渲染的收據 HTML |
| Download receipt PDF | 重新取得最新交易狀態，輸出含繁中字型的表格式 PDF |

收據 PDF 與模板列印各有輸出流程，表格式 PDF 的欄位由 `receiptPdfData` 定義。完整字型嵌入可重現繁中與混合英數，檔案大小約數 MB。預設收據內容為繁中，可在模板編輯器修改，按鈕與操作介面隨語言切換。

資料與 UI 位於 [payment-receipts.ts](../../lib/payment-receipts.ts)、[payment-receipt.tsx](../../components/payment-receipt.tsx) 與 [receipt-handlers.ts](../../mocks/receipt-handlers.ts)。收據讀取與 Payment target 預覽檢查 Payments.View。

## 維修分期

`/financing/` 提供商家申請與啟用、預審、交易申請、狀態篩選、草稿編輯、送出、模擬核准／拒絕、取消、重試及事件歷史。可從發票或付款入口帶入客戶、文件與金額。

Transaction 核准前重新檢查來源發票、可收款狀態與餘額。核准入帳建立 Consumer Financing 付款，更新帳單、收據及報表。已入帳案件的金流透過付款交易管理，Prequalification 保存預審結果。

相關來源為 [financing-workspace.tsx](../../components/financing-workspace.tsx) 及 [financing-handlers.ts](../../mocks/financing-handlers.ts)。

## 會計單據

`/accounting/` 管理 Expense、Purchase、Purchase order、Income。支援供應商、人員、分類、日期、明細、額外費用、稅額、附件、付款金額及付款狀態，詳情可查看交易與執行對應作業。

Purchase order 可進入驗收並變成 Received，流程見 [庫存與採購](inventory-procurement.md)。付款金額與總額決定會計餘額，報表將收入、費用、採購、應收與應付連動計算。現金制與權責制使用各自日期與金額來源，見 [報表](dashboard-reports.md)。

## 驗收案例

先以同一客戶兩張帳單合併付款，檢查分攤、版本與共用收據。再測 Warranty／Special Order 保留、作廢帳單拒收、Pending 確認、部分退款、全額退款、回收還原及較舊付款日期還原。收據可同時比對原始快照與目前淨額。

## 付款選取、既有交易編輯與操作

付款表單的 Select Invoices 具有狀態、搜尋、日期、欄位、排序及多張選取，既有分攤回填至主表單。Check 顯示支票號碼，Card 顯示卡別及末四碼。

付款列表的 Edit 開啟專用編輯器，修正金額、日期、方式、備註及參考欄位。API 使用 `expectedVersion` 與 requestId，重新計算原帳單淨已付、狀態、日期、抵用金及收據版本。新交易使用保存的費用政策重算同筆交易分攤，固定費依政策群組計算一次。已退款交易保留原付款方式及終端機，已結束或分期交易的可編輯範圍由 handler 驗證。

Status、Process Online、Send to QuickBooks、Send SMS 皆有 mock 動作、處理／錯誤訊息與活動紀錄。線上付款須連接主要示範 provider，QuickBooks 需示範連線。批次 QuickBooks 依付款 Edit 權限同步傳入 ID，回傳筆數與來源。

收據顯示目前版本及歷史更正，歷史保留原分攤和更正原因。程式入口為 [payment-editor.tsx](../../components/payment-editor.tsx)、[payment-invoice-selector.tsx](../../components/payment-invoice-selector.tsx)、[payment-edit-handlers.ts](../../mocks/payment-edit-handlers.ts)、[payment-operations.ts](../../lib/payment-operations.ts)。


收據模板與表格式 PDF 同時提供原付款、含費用的實際支付、費用標籤／金額、目前淨實收與退款。顯示金額使用當筆交易快照，後續費用設定變更影響新政策。

## 既有待付款的 POS 操作

開啟 Pending Card 的 Payment transaction，選擇已連線的 Square／360Payments 終端及 Success／Declined／Cancelled，再按 Run on POS Terminal。成功時保存新的 POS 交易編號、費用政策、費用及收據修訂，發票入帳一次。失敗或服務商斷線時保留 Pending，重試沿用操作識別碼。

單次批次刷卡使用一份費用分攤。原本 Pending 批次中的付款分別刷卡時，每次 POS 各保存一份費用及交易編號，合併收據顯示所有交易編號與費用合計。可從 `/payments/?paymentId=...` 直接開啟付款交易，分期詳情使用此入口。

分期 Transaction 的新增、草稿修改、送出及核准均檢查目前可收款狀態與餘額。被分期申請引用的付款保留關聯歷史，刪除會回傳業務驗證錯誤。退款及作廢仍由 Payments 操作，分期詳情顯示關聯付款目前狀態、退款與淨實收。

採購的 documentId 納入發票刪除檢查。會計及分期草稿編輯器使用開啟時版本，另一分頁更新後，舊表單儲存會收到 409。PATCH 的相同 requestId 與相同內容可取得原結果，相同識別碼用於不同內容會回傳 409。
