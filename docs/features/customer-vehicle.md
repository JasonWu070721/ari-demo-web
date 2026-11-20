# 客戶與車輛

[返回文件索引](../README.md) · 功能 ID CRM-01～CRM-06

## 入口與資料

`/customers/` 及 `/vehicles/` 提供搜尋、欄位、排序、篩選、CSV／Excel 與新增／編輯。客戶以 `customerId` 關聯車輛、工單、帳單、預約、提醒、檢查、評價及對話。車輛屬於一位客戶，文件 handler 驗證車輛與客戶配對。

| 範圍 | 可編輯內容 | 實作來源 |
| --- | --- | --- |
| 客戶 | 姓名、電話、email、地址、分類、公司、統編、來源、帳單資料、標籤、車隊、免稅、預設折扣、工資、零件加價與付款條件 | [coreFields](../../lib/replica.ts)、[record-form.tsx](../../components/record-form.tsx) |
| 車輛 | 車主、類型、車牌、VIN、廠牌、車型、年份、規格、引擎、傳動、里程與單位、顏色、標籤、車隊及延後維修備註 | [types.ts](../../lib/types.ts)、[odometer.ts](../../lib/odometer.ts) |
| 詳情中心 | 關聯記錄與帶入客戶／車輛的新增操作 | [detail-hubs.tsx](../../components/detail-hubs.tsx)、[detail-dialog.tsx](../../components/detail-dialog.tsx) |

櫃台也能從電話預約就地建立客戶或名下車輛，沿用相同 CRM 與建立權限。已儲存的客戶和車輛可在這兩個清單繼續編輯。查找、取消與回到預約的方式見 [電話預約建檔](scheduling-inspections-reminders.md#電話預約建檔)。

## 客戶詳情工作流程

開啟客戶列後，可查看聯絡資料、關聯車輛與歷史工單。詳情中心提供關聯文件、保養提醒、對話、抵用金及建立工單／報價／發票／預約的入口。可用操作依角色 Create／Edit 權限顯示。

帳單列可開啟對應文件、編輯、收款與預覽。收款入口帶入該張帳單，文件輸出使用該張文件 ID，操作結果經 Workspace 重新取得後同步顯示。跨詳情新增文件會帶入客戶與已知車輛，減少重複選取。

## 抵用金

客戶詳情中的 Account Credit 顯示目前餘額與調整台帳。新增調整需要金額、日期與原因，requestId 避免重複執行。扣減後餘額須大於或等於零。

付款方式選 Account Credit 時，MSW 檢查客戶餘額並與付款一併扣減。退款、刪除付款與還原付款會依淨實收調整抵用金，還原時再次檢查可用額度。

資料與 API 位於 [customer-credit.ts](../../lib/customer-credit.ts) 及 [detail-hub-handlers.ts](../../mocks/detail-hub-handlers.ts)。

## 車輛詳情工作流程

車輛詳情顯示車主、規格、當前里程、單位與歷史維修。可管理 Deferred Work 備註及標籤，也可進入車輛履歷、NHTSA 示範資訊與診斷報告。

從車輛詳情新增文件或預約會帶入該車主與車輛。文件編輯器可前往檢查、診斷或工時指南，再把結果加入已保存的草稿。跨頁流程見 [文件功能](documents.md)。

里程單位使用 `km`／`Miles`／`Hours`。車輛的明確單位優先於店家預設，畫面、提醒、診斷、模板與報表共用正規化規則。正式文件保存當時里程與單位快照，規則見 [資料模型](../data-model.md)。

## 客戶入口

`/client-portal/` 可選取示範客戶，查看 Invoice／Estimate、核准報價、模擬支付帳單、檢查結果與對話。客戶端互動可產生活動記錄與評價邀請。此入口位於同一個私人網站內，讀寫仍經由 MSW。

## 比較另一專案時檢查

1. 新增客戶與車輛後，從詳情建立預約與文件，確認選取資料一致。
2. 從客戶帳單列逐一開啟、編輯、收款及預覽，確認文件 ID 正確。
3. 使用抵用金部分付款、退款、刪除與還原，確認台帳與餘額相符。
4. 切換車輛單位後檢查提醒、診斷與新文件，並確認舊正式文件仍能重現其里程快照。

原站視覺比對與驗證範圍見 [已知缺口](../known-gaps.md)。

## 四分頁與表單輔助

客戶詳情提供 Contact Information、Invoices & Estimates、Vehicles、Appointments。帳單表列出文件編號、類型、狀態、日期、車輛、車牌、總額、已付、餘額、利潤及操作，並顯示金額彙總。各列支援開啟、編輯、收款與狀態操作，Total billed 與詳情中心採相同的 Voided 排除規則。

客戶表單支援多 email，以逗號分隔，保存時逐一驗證。行銷 email 展開成個別收件地址，SMS 仍以客戶電話為收件資料。付款條件包含 Due on Receipt、Net 7／10／15／30／45／60／90。

Import Contacts、Scan ID、地址座標、GPS、導航及撥號採示範資料預覽與 Apply 流程。車輛提供 VIN／車牌掃描、圖片擷取、解析及 Vehicle Selector。輔助工具回傳繁中假資料，欄位套用後仍可手動校對，再由原表單儲存。程式入口為 [record-assistants.tsx](../../components/record-assistants.tsx)、[record-assists.ts](../../lib/record-assists.ts) 及 [crm-assist-handlers.ts](../../mocks/crm-assist-handlers.ts)。
