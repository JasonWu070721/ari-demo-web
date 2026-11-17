# 庫存、供應商與採購驗收

[返回文件索引](../README.md) · 功能 ID INV-01～INV-06

## 庫存分類與零件四分頁

`/inventory/` 提供零件、輪胎、工資服務、套裝工項與營業資產。通用列表支援欄位、篩選、排序、搜尋及 CSV／Excel。

| 零件分頁 | 資料與操作 |
| --- | --- |
| My Inventory | 目前可管理的庫存，新增、編輯、低庫存及庫存調整 |
| Used | 文件使用紀錄彙整，可追到來源並加入庫存 |
| Default | 預設示範零件目錄，選取後新增至自己的庫存 |
| Imported | 已匯入資料與待處理的匯入紀錄，可編輯及對應庫存 |

零件欄位包含 SKU、條碼、分類、描述、數量、單位、最低量、成本、售價、供應商、倉位與適用車輛。SKU 重複、無效數值及負庫存會由 handler 驗證。

工資服務保存服務名稱、工時與費率／固定價。套裝保存零件、服務及總價，可帶入文件並分攤售價。輪胎與資產提供對應欄位及管理列表。My Services／Default Services 與套裝明細編輯由專用介面管理。

## 供應商與模擬採購

`/vendors/` 管理供應商聯絡、統編、地址與付款條件，可從供應商查看交易。文件／工單的採購入口提供供應商選擇、零件搜尋、報價比較、購物車與下單。

供應商搜尋結果由固定繁中零件產生，可選取數量與成本。下單以 requestId 去重，建立採購紀錄並保留工單／文件關聯。整合服務設定影響可選的供應商與示範連線狀態。

相關實作位於 [procurement.ts](../../lib/procurement.ts)、[procurement-handlers.ts](../../mocks/procurement-handlers.ts)、[inventory-handlers.ts](../../mocks/inventory-handlers.ts) 與 [stock.ts](../../lib/stock.ts)。

## 採購驗收流程

1. 在 `/accounting/` 建立 Purchase order，選供應商並加入零件、數量、成本及稅額。
2. 開始驗收，狀態進入 Receiving。
3. 逐列校對實收數量、成本及適用稅額，可調整額外費用、付款金額與庫存售價。
4. Finalize 後進入 Received，原子更新庫存與成本，保存驗收結果與付款狀態。
5. 重試同一 requestId 取得既有結果。修改、刪除或還原已驗收採購時，以差量回算庫存及成本事件。

驗收前先驗證所有明細、數量及關聯，再套用庫存變動。會導致負庫存的回退操作會回傳驗證錯誤。

## 成本連動

每個零件保存原始成本基準及成本事件。已驗收採購按同零件的數量加權，計算該次進貨單位成本。後續新增至文件的工料採目前成本，已保存文件保留自己的成本快照。

採購修改或刪除會停用該採購的成本事件，零件成本回到最近仍有效的事件或基準成本。還原會重新建立相應成本連動。手動修改庫存成本也會記錄事件，零件詳情可查看成本歷史。

成本事件由 [inventory-costs.ts](../../lib/inventory-costs.ts) 管理，採購單與驗收由 [accounting.ts](../../lib/accounting.ts) 及 [accounting-handlers.ts](../../mocks/accounting-handlers.ts) 處理。

## 與其他模組的資料銜接

文件加入庫存零件會保存 partId、成本、售價與稅別。使用量及工料利潤報表由文件明細產生，庫存估值採現有數量及成本。採購付款、應付餘額及支出由會計紀錄提供。

比較另一專案時，可使用同一採購測試序列，檢查開始驗收、少收／改價、完成、重試、修改、刪除及還原後的庫存數量、成本、付款與報表。

## 工資服務與套裝編輯

工資分成 My Services 與 Default Services，預設繁中目錄可多選匯入。已匯入項目顯示 Already added，重試沿用匯入請求 ID。工資可編輯代碼、說明、工時、時薪、固定價及 Hourly／Fixed 計價方式。

Canned Jobs 提供搜尋、卡片、複製、刪除與專用編輯器。每個 Part／Labor 列可指定目錄項目、說明、數量／工時、單價／時薪及成本，顯示逐列總額。Calculated 依列重算，Fixed 可手動指定套裝價格，Update Total 將列小計套回價格。加入文件時依各列原價比例分攤套裝價格，保留成本與稅額。

程式入口為 [inventory-labor.tsx](../../components/inventory-labor.tsx)、[canned-jobs.tsx](../../components/canned-jobs.tsx)、[canned-jobs.ts](../../lib/canned-jobs.ts) 與 [inventory-handlers.ts](../../mocks/inventory-handlers.ts)。

舊套裝只有 partIds／serviceIds 時，使用與新套裝相同的工資計價規則展開。明確 0 元費率及固定價會保留，僅編輯套裝說明可維持各列與總價。文件列另保存套裝說明及有效分攤價。

## 草稿來源關聯

文件內建立採購單前先持久化草稿，API 驗證草稿擁有者、客戶、車輛與可編輯狀態。採購單保存 sourceDraftId、sourceDocumentKind、documentId、customerId、vehicleId 與 workOrderId。新工單正式保存後可在工單的 Purchases 看見同一採購單。

正式提交前檢查採購是否已綁定其他文件，通過後回填來源關聯。採購下單與文件提交各有去重，重試沿用同一筆採購及文件。實作位於 [document-procurement.ts](../../lib/document-procurement.ts) 及 [document-draft-commit.ts](../../mocks/document-draft-commit.ts)。

## 文件關聯與編輯版本

採購單的 documentId 與 workOrderId 都納入來源文件刪除檢查。發票已有採購關聯時，需先處理關聯，刪除操作會保留完整資料並回傳驗證訊息。AccountingEditor 捕捉開啟時的版本，保存成功的重試使用相同 requestId，避免重複庫存／成本變動。
