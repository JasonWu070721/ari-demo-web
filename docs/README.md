# ARI Demo 專案文件索引

這份索引供開發者與 AI 查閱本專案的已實作功能、操作流程、資料合約及驗證方式。文件盤點日期為 2026-11-20，擴充資料版本為 `replica.schemaVersion = 14`。預約、工單與帳單的跨入口操作見 [排程文件](features/scheduling-inspections-reminders.md)，驗證結果與可重現入口集中於 [驗證文件](verification.md)。

櫃台接電話時可先填預約，再用電話找客戶、用車牌找車，或直接新增客戶與車輛。建檔後回到同一張預約，操作見 [電話預約建檔](features/scheduling-inspections-reminders.md#電話預約建檔)。

櫃台確認預約、替單筆預約選擇前一天提醒，以及改期或取消後核對通知紀錄的操作，見 [預約確認與提醒管道](features/scheduling-inspections-reminders.md#預約確認與提醒管道)。

從工單請求訂金、在車主入口付款，再回櫃台結清尾款的操作與原站證據，見 [訂金到尾款](features/payments-accounting.md#訂金到尾款)。

櫃台安排跨日維修、調整交車時間，以及車主預約接續時段的操作，見 [跨日預約與改期](features/scheduling-inspections-reminders.md#跨日預約與改期)。

## 按工作目的閱讀

| 工作目的 | 閱讀順序 |
| --- | --- |
| 第一次接手專案 | [啟動與示範資料](getting-started.md) → [架構](architecture.md) → [功能能力表](capabilities.md) |
| 與另一個專案比較功能 | [比較方法與原站依據](comparison-guide.md) → [功能能力表](capabilities.md) → 對應模組文件 → [已知缺口](known-gaps.md) |
| 擴充文件、折扣、草稿、收款或收據 | [文件與工單](features/documents.md) → [付款與會計](features/payments-accounting.md) → [API 合約](api.md) → [資料模型](data-model.md) |
| 尋找 API 與實作入口 | [API 合約](api.md) → [完整路由目錄](api-routes.md) → [架構模組表](architecture.md) |
| 驗收與部署 | [驗證](verification.md) → [私人網站部署](deployment.md) |

功能能力表使用固定的功能 ID。比較另一個專案時，以同一個 ID 記錄雙方的操作入口、狀態變化、資料結果與證據，再依缺口決定擴充順序。

## 所有文件

| 文件 | 內容 |
| --- | --- |
| [README.md](README.md) | 文件總索引與閱讀路徑 |
| [getting-started.md](getting-started.md) | 啟動、靜態預覽、假帳號、繁中資料、介面語言與重設 |
| [architecture.md](architecture.md) | Next.js 靜態前端、Context、SWR、MSW、瀏覽器儲存與程式模組 |
| [capabilities.md](capabilities.md) | 全專案功能 ID、實作狀態、入口及詳細文件 |
| [api.md](api.md) | 請求慣例、角色、版本檢查、重試、主要 payload 與錯誤合約 |
| [api-routes.md](api-routes.md) | 所有 MSW HTTP handler 路由與來源檔案 |
| [data-model.md](data-model.md) | 核心資料、擴充紀錄、快照、金額、日期、里程與遷移 |
| [verification.md](verification.md) | 可重現測試命令、人工驗收路徑與本次驗證結果 |
| [comparison-guide.md](comparison-guide.md) | ARI 分析文件來源、證據範圍、跨專案比較方式 |
| [known-gaps.md](known-gaps.md) | 仍待細化的介面、原站對齊程度及驗證邊界 |
| [deployment.md](deployment.md) | Codex Sites 私人網站、靜態輸出、來源與封裝一致性 |
| [features/customer-vehicle.md](features/customer-vehicle.md) | 客戶、車輛、帳單列操作、抵用金、履歷與詳情中心 |
| [features/documents.md](features/documents.md) | 工單、報價、發票、定價、逐筆設定、跨頁草稿與衝突恢復 |
| [features/inventory-procurement.md](features/inventory-procurement.md) | 庫存四分頁、輪胎、工資、套裝、供應商、採購驗收與成本 |
| [features/payments-accounting.md](features/payments-accounting.md) | 收款、完整帳單狀態、退款、收據、分期、費用與會計 |
| [features/scheduling-inspections-reminders.md](features/scheduling-inspections-reminders.md) | 日曆、線上預約、通知、檢查、保養提醒與貼紙 |
| [features/engagement-team-diagnostics.md](features/engagement-team-diagnostics.md) | 行銷、Reviews、Leads、Activity、對話、人員、工時、診斷與 OBD |
| [features/settings-templates.md](features/settings-templates.md) | 設定實際連動、角色、匯入、回收桶、文件與郵件模板、模板語法 |
| [features/dashboard-reports.md](features/dashboard-reports.md) | 首頁、Dashboard、報表欄位、日期基準、列印與資料匯出 |

## 文件維護

功能行為由對應模組文件說明，能力表保存功能摘要與入口，API 路由目錄保存可呼叫的路由。資料欄位與儲存遷移集中於資料模型文件，驗證結果集中於驗證文件。

修改功能時，同步更新對應模組文件與能力表。新增文件時，把連結加入本索引。`npm test` 會檢查索引完整性、Markdown 本機連結與路由目錄是否涵蓋目前的 handler。

根目錄的 `README.md` 與 `AGENTS.md` 保留專案與代理程式入口，詳細專案文件集中在本目錄。套件內建文件、`.agents/skills` 工具技能及外部 ARI 研究資料由各自的來源管理。
