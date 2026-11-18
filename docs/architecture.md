# 架構與實作入口

[返回文件索引](README.md)

## 執行流程

```mermaid
flowchart LR
  Route[Next.js 靜態路由] --> Browser[BrowserWorkspace]
  Browser --> Session[SessionProvider]
  Session --> Workspace[WorkspaceProvider 與 SWR]
  Workspace --> UI[模組頁面與 Dialog]
  UI --> API[lib/api.ts]
  API --> MSW[MSW handlers]
  MSW --> Auth[角色與資料權限]
  Auth --> Rules[領域驗證與計算]
  Rules --> Store[IndexedDB 假資料]
  Store --> Sync[BroadcastChannel 與 SWR 更新]
  Sync --> Workspace
```

[瀏覽器啟動程式](../mocks/browser.ts) 先向目前來源註冊 `/mockServiceWorker.js`，等待啟用並核對分頁的控制程式後，才掛載會傳送 API 請求的工作區。如果重新整理後仍由舊分頁持有註冊、目前頁面尚未受控，啟動程式會讓該分頁重新載入一次。此流程也適用於正式靜態輸出。

[app/[section]/page.tsx](../app/[section]/page.tsx) 由 `modules` 產生靜態頁面，`dynamicParams = false`。模組導向集中在 [components/workspace-page.tsx](../components/workspace-page.tsx)，根頁面使用 Home。`/booking/` 與 `/client-portal/` 提供同網站內的車主端模擬流程。

## 狀態與資料邊界

| 層次 | 狀態與責任 | 程式來源 |
| --- | --- | --- |
| 語言 | locale、翻譯、日期與匯出欄名 | [i18n-provider.tsx](../components/i18n-provider.tsx)、[i18n.ts](../lib/i18n.ts) |
| 登入 | session token、角色、模組訪問、失效處理 | [session-provider.tsx](../components/session-provider.tsx)、[session.ts](../lib/session.ts) |
| Workspace | 聚合資料、全域搜尋、通知、單一主要 modal、重新載入 | [workspace-provider.tsx](../components/workspace-provider.tsx) |
| 列表 | 排序、欄位、篩選、日期、分頁、匯出與批次選取 | [record-grid.tsx](../components/record-grid.tsx) |
| 表單 | 尚未保存的編輯值、錯誤與 busy 狀態 | [document-editor.tsx](../components/document-editor.tsx)、各工作區元件 |
| 持久草稿 | 使用者擁有權、內容快照、來源版本與跨頁回傳 | [document-drafts.ts](../lib/document-drafts.ts)、[document-draft-handlers.ts](../mocks/document-draft-handlers.ts) |
| 資料庫 | 種子、遷移、讀寫與儲存模式 | [database.ts](../mocks/database.ts) |

工料 metadata 與稅率來源集中於 [document-lines.ts](../lib/document-lines.ts)，正式 API 的型別與範圍驗證由 [editor-helpers.ts](../mocks/editor-helpers.ts) 共用。應收由 [payments.ts](../lib/payments.ts) 的 invoiceBalanceDue 計算。

寄送流程在 [document-send.ts](../mocks/document-send.ts) 驗證版本及重試識別，於複本完成渲染後交給 handler 保存。採購草稿的 preflight／正式關聯回填由 [document-procurement.ts](../lib/document-procurement.ts) 與 draft commit 共用，與正式文件同一個寫入流程完成。

Dashboard 明細網址與日期初始值集中於 [workspace-navigation.ts](../lib/workspace-navigation.ts)，預約清單及 QR 模擬查找使用 [appointment-list.ts](../lib/appointment-list.ts)。新功能沿用既有 SWR reload、MSW 寫入序列與瀏覽器資料庫。

`setModal` 取代目前主要 modal。`inspect` 與 `create` 透過相同入口開啟詳情或新增流程。`reload` 重新驗證 Workspace 與相關 SWR 資料。跨頁工具先將表單存成草稿，再關閉原 modal 並導航，返回時以草稿 ID 還原。

## MSW 請求生命週期

`BrowserWorkspace` 等待 MSW 啟動後才掛載業務畫面。MSW 在開發與 production 靜態輸出均啟用。[lib/api.ts](../lib/api.ts) 統一請求 `/api/v1`，附帶示範 session，將失敗轉成含 HTTP status 的 `ApiError`。

[mocks/http.ts](../mocks/http.ts) 包裝所有業務 handler。每次請求依序初始化與刷新瀏覽器資料、檢查角色、執行 handler、flush 儲存。單分頁採 Promise queue，支援 Web Locks 的瀏覽器另使用 `ari-demo-workspace-write` 排他鎖。成功寫入後送出 `BroadcastChannel` 更新事件，其他分頁重新取得資料。

有版本的文件仍以 `expectedVersion` 偵測過期操作，重試以各流程的 request ID 處理。Web Locks、版本檢查及 request ID 共同覆蓋不同的操作衝突。合約見 [API 文件](api.md)。

## 模組對應

| 功能範圍 | UI 入口 | 計算與狀態 | MSW |
| --- | --- | --- | --- |
| 客戶／車輛 | `directories`、`detail-hubs` | `customer-credit`、`odometer` | `detail-hub-handlers`、`replica-handlers` |
| 工單／文件 | `work-orders`、`document-editor`、`work-order-operations` | `job-cards`、`workflow`、`document-*`、`business-rules` | `job-card-handlers`、`document-draft-*`、`replica-handlers` |
| 庫存／採購 | `directories`、`inventory-parts`、`procurement-dialog` | `stock`、`procurement`、`inventory-costs` | `inventory-handlers`、`procurement-handlers` |
| 付款／會計 | `payments`、`payment-receipt`、`accounting-workspace`、`financing-workspace` | `payments`、`invoice-status`、`payment-receipts`、`accounting` | `payment-handlers`、`receipt-handlers`、`accounting-handlers`、`financing-handlers` |
| 預約／通知 | `appointments`、`booking-page`、`notification-center` | `booking`、`notifications` | `booking-handlers`、`notification-handlers` |
| 檢查／提醒 | `inspection-workspace`、`service-reminders-workspace` | `inspections`、`service-reminders`、`sticker-presets` | `inspection-handlers`、`reminder-handlers` |
| 行銷／互動 | `marketing-workspace`、`engagement-workspaces`、`resource-page` | `campaigns`、`leads`、`activity` | `campaign-handlers`、`engagement-handlers`、`portal-handlers` |
| 人員／工時 | `time-tracking-workspace`、設定中的人員與角色 | `time-tracking`、`permissions`、`session` | `time-tracking-handlers`、`session-handlers` |
| 診斷／OBD／工時指南 | `diagnostic-pages`、`diagnostic-workspace` | `diagnostics` | `diagnostic-handlers` |
| 模板／設定 | `settings-page`、`template-studio`、`email-template-builder` | `settings`、`templates`、`template-renderer`、`template-expressions` | `template-handlers`、`integration-handlers`、`settings-handlers` |
| Dashboard／報表 | `dashboard`、`reports-hub` | `dashboard`、`reporting`、`reporting-details`、`report-export` | `report-handlers`、`workspace-settings-handlers` |

UI 元件檔案位於 `components/`，領域檔案位於 `lib/`，handler 位於 `mocks/`。通用資源的欄位及模組清單集中在 [lib/replica.ts](../lib/replica.ts)。

## 文件、模板與 PDF

正式文件保存工料及政策快照，草稿另外保存尚未提交的表單值。模板 HTML 經 DOMPurify、受限 CSS 及 URL 處理後，於 sandbox iframe 預覽。模板運算式經 jsep AST 求值，文件列資料由指定 class 展開。

畫面列印使用瀏覽器 print CSS，文件模板列印使用 iframe 的 print。報表與收據下載 PDF 使用 `pdf-lib`、`@pdf-lib/fontkit` 與本機繁中字型。兩種輸出入口在 [報表文件](features/dashboard-reports.md) 及 [收據文件](features/payments-accounting.md) 有各自的驗收條件。

## 樣式載入

全域 Tailwind CSS 使用 Turbopack loader，規則排除 `*.module.css`。CSS Modules 由 Next.js 原生處理 scoped class exports，工資／套裝／付款專用元件使用 [operations.module.css](../components/operations.module.css)。修改 loader 時，以 production build 後的瀏覽器 computed style 驗證兩種樣式來源。
