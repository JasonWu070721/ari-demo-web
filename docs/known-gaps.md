# 已知缺口與對齊範圍

[返回文件索引](README.md)

目前已提供主要 SaaS 模組及多個跨模組流程。本文件記錄仍待細化或額外驗證的部分，功能實作清單見 [能力表](capabilities.md)。本輪完成的收款狀態、折扣與套裝、草稿恢復、報表列印、逐筆設定及付款收據各有程式與測試依據。

## 仍待原站對齊的介面

| 範圍 | 目前提供 | 可繼續比對的內容 | 優先查找 |
| --- | --- | --- | --- |
| 客戶／車輛深層表單 | 主要聯絡、帳務、規格、詳情中心與關聯入口 | 原站更多欄位輔助、分頁排列與局部工具列 | 原研究 operational forms／detail、[CRM 文件](features/customer-vehicle.md) |
| 工資與套裝目錄 | 工資、套裝 CRUD、選取帶入與總價分攤 | My／Default Services、原站完整 canned-service 表單及更細項目編排 | 原研究 inventory／labor options、[庫存文件](features/inventory-procurement.md) |
| 付款表單與 provider 設定 | 多帳單、方式、費用、POS、退款、收據 | 原站卡片／支票等逐方式欄位、國家與地區費用選項、局部步驟 | 原研究 payment／POS／provider、[付款文件](features/payments-accounting.md) |
| 匯入與回收桶 | 欄位對應、預覽、錯誤／重複處理及資料還原 | 原站 CSV 格式／筆數限制、回收期限與進階批次選項 | 原研究 import／recycle snapshots、[設定文件](features/settings-templates.md) |
| 預約呈現 | 日／週／月、車主預約、容量與通知 | 原站其他 list 模式、QR／分享控件及頁面切換細節 | 原研究 appointments／booking、[排程文件](features/scheduling-inspections-reminders.md) |
| 全站畫面一致性 | 保留模組、表單與操作語彙，採一致的響應式 SaaS 介面 | 原站逐像素配置、圖示、間距、Kendo widget 與裝置差異 | 需取得相同版本原站畫面證據 |

以上項目描述下一輪對齊方向。每個原站選項的實際資料行為仍需相應 runtime 證據，研究中的靜態 view 可作為查找入口。

## Demo 執行邊界

所有付款、退款、郵件、簡訊、融資審核、供應商、AI、診斷及 OBD 都由 MSW 模擬。資料保存在同來源瀏覽器內，跨裝置共同工作需要另行設計後端與同步。示範登入及角色用於 UI 與 mock 邊界驗收，網站訪問由 Codex Sites 私人權限控制。

通知的到期佇列由網頁載入或操作觸發處理，持續背景排程需伺服端工作機制。外部供應商的成功／失敗情境由本機假資料決定。

既有付款首次遷移成收據時，只能依當時可取得的店家及客戶資料建立快照。Schema 10 後的新收據則保存開立時資訊。表格式收據 PDF 與使用者編輯的 HTML 模板各有輸出格式，詳見 [付款文件](features/payments-accounting.md)。

## 驗證邊界

本次已完成特定文件與金流回歸、桌面及手機介面、報表列印與收據 PDF 驗證。原站全流程逐項提交、逐像素比對及所有裝置／瀏覽器矩陣仍需專門驗收。

`npm run lint` 的既有警告來自工作區 `.agents/skills/impeccable` 工具檔案。應用程式範圍另執行 ESLint，結果記錄於 [驗證文件](verification.md)。

部分報表的匯出顯示條件讀取 `Reports.Export`，權限選項定義另有 `Reports.Create`。Owner 可使用匯出，自訂角色的匯出授權對齊可作為下一輪檢查項目，來源為 [reports-hub.tsx](../components/reports-hub.tsx) 與 [permissions.ts](../lib/permissions.ts)。
