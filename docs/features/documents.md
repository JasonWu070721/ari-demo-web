# 工單、報價、發票與草稿

[返回文件索引](../README.md) · 功能 ID DOC-01～DOC-10

## 入口

| 路徑 | 功能 |
| --- | --- |
| `/work-orders/` | 清單／看板、技師與狀態篩選、工單詳情、編輯、工料與相關作業 |
| `/invoices/` | Invoice／Estimate 合併列表、類型／日期／狀態篩選 |
| `/invoice-list/` | 發票列表 |
| `/estimates/` | 報價列表及轉發票 |
| 客戶／車輛詳情、預約與工單作業 | 帶入關聯資料建立文件 |

共用編輯器為 [document-editor.tsx](../../components/document-editor.tsx)，資料驗證位於 [replica-handlers.ts](../../mocks/replica-handlers.ts)。工單專用操作位於 [work-order-operations.tsx](../../components/work-order-operations.tsx) 與 [job-card-handlers.ts](../../mocks/job-card-handlers.ts)。

## 工單狀態與詳情

工單支援可設定的狀態與看板欄位、欄位顯示、技師篩選與搜尋。設定移除已使用狀態時，可指定替代狀態，既有工單一併移轉。狀態與看板的對照由 [workflow.ts](../../lib/workflow.ts) 管理。

詳情頁整合工料、相關文件、狀態時間與事件、檢查、採購及工時入口。建立報價／發票、複製、重開、完成及其他工單作業使用各自的版本與重試檢查。由工單建立的發票保存關聯，相關報表可從工單追到文件與付款。

工單已連到發票時，「收款紀錄」提供「請求訂金」與「標記已付款」。兩個入口都使用關聯發票的未收餘額，車主支付訂金後即可回工單結清。[訂金到尾款](payments-accounting.md#訂金到尾款)

## 共用工料編輯器

表單保存客戶、車輛、維修主旨、技師、優先度、標籤、進出廠里程、簽名、備註、到期日、模板、檢查連結及自訂揭露回答。工料可採詳細、精簡或分類顯示。

每筆工料分別保存名稱與說明，可編輯數量、單位、售價、成本及拒絕狀態。工資列另提供 Hourly／Fixed、工時、時薪、固定價、Taxable 及 Save to Inventory。可從庫存零件、工資服務或套裝加入。客戶／店家預設決定新工料的工資、加價與適用稅額，正式文件保存結果。

被拒絕的項目會保留供追溯，小計、折扣與費用計算使用有效工料。API 驗證客戶／車輛關係、有效數值、工料、稅率、必要簽名及揭露回答。已收款文件調整總額時，總額須大於或等於已收款。

## 折扣規則

[document-pricing.ts](../../lib/document-pricing.ts) 提供相同的前端與 MSW 計算。`discountRule` 包含下列欄位。

| 欄位 | 值與用途 |
| --- | --- |
| type | Fixed 或 Percentage |
| value | 固定金額或百分比，百分比範圍 0～100 |
| source | Manual、Customer 或 Coupon |

百分比折扣以有效工料小計重新計算，工料數量、價格、刪除、拒絕及跨頁帶回工時變更後會更新。固定折扣以工料小計為上限。介面顯示計算後折扣，無效百分比顯示表單錯誤，API 回傳 422。

新文件可採客戶預設百分比。優惠券套用時保存其規則，手動變更折扣會解除該次優惠券選取。新增或更換優惠券會檢查啟用、到期與使用次數。同一份歷史文件沿用已套用優惠券時，以文件保存的規則處理一般編輯。

Schema 10 將既有 `discount` 金額遷移為 Fixed。原先的金額可重現，百分比由新規則明確表達。

## 套裝價格

加入套裝時，`packageItems` 先建立各零件與工資列，再依原始延伸售價比例分攤套裝總售價。最後一列吸收兩位小數尾差，分攤結果合計等於套裝價格。原始成本與稅別保留在各工料列，並保存套裝 ID、加入實例 ID、名稱與價格。

空白預設列會由套裝工料取代，已填寫工料則保留並追加。加入後各列可繼續編輯，百分比折扣會以目前有效工料重新計算。套裝來源標示協助辨識分攤結果。目錄價格變更影響後續加入的工料。

## 逐筆文件設定

展開編輯器的 Document settings 可管理下列欄位。

| 欄位 | 行為 |
| --- | --- |
| Form type | 新文件可選 Job Card／Invoice／Estimate，已存在文件使用既有類型 |
| Document number | 新文件可自動編號或手填，跨工單與報價／發票檢查大小寫無關的唯一性 |
| PO number | 採購／車隊參考編號，保存於詳情、草稿與模板欄位 |
| Invoice date | 單據日期，發票列表與報表可採此日期 |
| Order date | 服務下單日期 |
| Scheduled date | 預定服務日期，可留空 |
| Created date & time | 建立時間 |
| WIP／Completed date & time | 工單施工及完工時間，可人工指定 |
| Paid date & time override | 發票付款時間中繼資料，可人工指定 |
| Due date | 原編輯器的到期日與付款條件 |

日期、時間與編號由 [document-settings.ts](../../lib/document-settings.ts) 驗證。人工生命週期時間在自動狀態處理後套用。付款時間覆寫屬文件資料，金額仍由實際付款紀錄決定，後續收款、退款與回收操作會重新計算有效收款日期。

Estimate 可先保存，也可從既有報價編輯器按 Save & Convert to invoice。轉換保留文件 ID、工料及已設定到期日，取得新的發票編號與版本。客戶／車輛及 PO、日期欄位可透過模板佔位符輸出。

## 跨頁草稿

按 Save draft，或前往檢查、診斷、OBD、工時指南等相關工具前，會保存完整表單快照。草稿由使用者擁有，保存 kind、documentId、sourceVersion、returnPath、version、工料、其他費用稅額、折扣規則、揭露回答及里程單位。

跨頁工具將結果以同一個 draft ID 帶回，requestId 防止重複追加。返回連結使用 `editDraft`，編輯器以草稿內容還原。正式 Save 也先保存草稿，成功後記錄 Saved 及 savedRecordId，重試可定位已建立文件。

相關程式為 [document-drafts.tsx](../../components/document-drafts.tsx)、[document-drafts.ts](../../lib/document-drafts.ts)、[document-draft-commit.ts](../../mocks/document-draft-commit.ts)。

## 衝突恢復

原件被另一分頁編輯、收款、轉換或刪除時，編輯器提示來源過期。正式提交發現 404／409 後開啟比較視窗，保留目前尚未提交的值。

| 操作 | 結果 |
| --- | --- |
| Refresh comparison | 重新取得原件與草稿版本 |
| Load latest document | 以目前原件內容開啟可編輯草稿 |
| Apply draft changes to latest version | 保留目前整份草稿值，更新其基礎版本，等待再次儲存 |
| Save as new document | 建立新草稿，保留內容及費用稅額，重設正式編號與生命週期欄位 |

比較視窗顯示文字欄位差異、客戶／車輛及雙方工料。套用草稿由使用者明確選擇整份內容，後續提交仍檢查版本。原件再次更新時需重新整理比較。

原件從 Estimate 轉成 Invoice 後，可依最新類型與權限恢復。原件已刪除時可另存。已提交成功但回應遺失，後續又追加修改時，UI 先比較已保存快照，提供恢復流程。建立指向已儲存文件的新編輯草稿時會帶入正式編號，原提交結果保留供重試使用。

恢復 API 以 requestId 保存結果對照，避免重試重建草稿。實作位於 [document-recovery.tsx](../../components/document-recovery.tsx)、[document-recovery.ts](../../lib/document-recovery.ts) 與 [document-draft-handlers.ts](../../mocks/document-draft-handlers.ts)。

## 驗收重點

先以套裝加入工料，設定 10% 折扣，再改數量與拒絕狀態，確認小計與折扣。保存草稿後從工時指南帶回服務，確認折扣再算。開啟兩個編輯入口造成版本衝突，分別驗證載入、套用及另存，最後確認正式文件與收款結果相符。可執行案例集中於 [tests/workflows.test.ts](../../tests/workflows.test.ts)。

## 就地建檔、採購與欄位設定

文件工具列提供 New Part、New Labor、Order Parts。手動零件列的 Save to Inventory 先保存目前草稿，再開啟建檔視窗，建立成功後把目錄參照與完整工料寫回同份草稿。New Labor 使用服務的 Hourly／Fixed 計價方式。尚未修改的預設空白工資列會在選取客戶後套用該客戶工資覆寫值，使用者已修改的列保留目前內容。

Order Parts 使用供應商搜尋、購物車、Review 及 Create PO，建立 mock 採購後將明細帶回文件草稿。callback 等待草稿保存成功才關閉，重試沿用已完成的採購結果。

尚未保存的工單、發票與報價先取得持久化 draftId，採購單保存 sourceDraftId 與來源類型。正式儲存文件時，在同一個 MSW 寫入流程回填 documentId，工單同時回填 workOrderId。提交與採購重試沿用原結果。另一份草稿另存時使用各自的採購關聯，已有正式文件的採購會檢查關聯一致性。

Column Settings 可依使用者保存工料欄位顯示，包含 Unit、Taxable 與逐列稅率。模板指定使用文件 `expectedVersion`，成功會增加版本並更新時間，其他已開啟的舊編輯器會進入既有衝突恢復流程。

新介面入口為 [document-catalog-dialog.tsx](../../components/document-catalog-dialog.tsx)、[document-column-settings.tsx](../../components/document-column-settings.tsx) 及 [document-editor.tsx](../../components/document-editor.tsx)。

## 稅額、明細與寄送版本

`taxable` 表達應稅選擇，`taxRateSource` 表達 Document／Custom。文件稅率從 5 改成 0 再改回 5，Document 應稅列跟著恢復。手動免稅列保留免稅，自訂稅率用 customTaxRate 保存，取消再勾回 Taxable 可恢復該自訂率。舊資料的明確 taxRate 0 依原免稅結果處理。

工資在 Hourly 與 Fixed 切換時保存兩種價格欄位，生效的 quantity／price 決定金額。0 元服務與套裝內免費工資保留明確的零值。服務參照、名稱、說明、單位與計價資料會經過目錄選取、跨頁草稿、採購帶回及正式 API 保存。

預設文件與自訂佔位符讀取工料自己的 description／unit 快照，舊資料回退至名稱及目錄單位。報表明細也使用相同說明。相關規則位於 [document-lines.ts](../../lib/document-lines.ts) 與 [editor-helpers.ts](../../mocks/editor-helpers.ts)。

寄送使用 expectedVersion 與 requestId。成功後提升文件版本，保存 updatedAt、sentAt、文件版本、文件與郵件渲染快照。報價 Draft 進入 Sent，寄送前已開啟的舊編輯器會收到 409。相同 requestId 重試取得原寄送結果。模板驗證與渲染完成後才保存變更，失敗時保留原狀態。流程位於 [document-send.ts](../../mocks/document-send.ts)。

## 工單轉單與客戶稅務連動

工單 Create invoice／Create estimate 產生各自編號及正確類型的模板，保留工料、折扣與工單關聯，建立新的文件日期及付款狀態。Invoice 重試取得同一關聯文件，Estimate 依 requestId 取得原結果。來源工單已消耗的限用優惠沿用原規則與使用關係，轉單維持同一份優惠使用次數。

已連結預約的工單會從同一流程查找報價和發票。既有單據可以從工單或預約開啟，並沿用原本的發票收款紀錄。流程與舊資料查找方式見 [排程文件](scheduling-inspections-reminders.md)。

客戶切換依 taxableSource 處理明細。Default 列跟隨客戶免稅與店家應稅預設，Manual 列保留 manualTaxable。客戶免稅優先使有效稅額為零，切回一般客戶會恢復原手動應稅選擇及自訂率。同一客戶的既有文件僅修改備註時保留已保存的稅額，客戶預設變更供新文件與切換客戶使用。Schema 13 的舊資料推定詳見 [資料模型](../data-model.md)。

單據主清單、客戶帳單表、工單清單及編輯器使用共用 documentProfit，排除 declined 明細後扣除文件折扣。Invoice 的應收使用 invoiceBalanceDue，保留免收及作廢狀態的原始文件總額供查核。文件時間欄支援秒及毫秒，僅改備註時保留原時間。
