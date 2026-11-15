# ARI · Auto Repair Workspace

依據 ARI Web Demo 分析文件製作的**汽車維修管理 SaaS 後台 Demo**。使用現有 Next.js 16 App Router 專案，介面支援繁體中文與英文，預設使用繁體中文。客戶、維修項目、備註、供應商等示範資料為繁體中文，金額為新臺幣。

這個版本可匯出成靜態網站，透過 MSW 在瀏覽器攔截 API，不需要後端、資料庫或 API key。

## 本機開發

```bash
npm ci
npm run dev
```

開啟 http://localhost:3000 。需要支援 Service Worker 的瀏覽器，使用 localhost 或 HTTPS。

```bash
npm run lint
npx tsc --noEmit
npm run build
```

`npm run build` 將所有頁面輸出到 `out/`，可部署至靜態網站服務。可用以下指令直接檢查匯出版本：

```bash
python3 -m http.server 3001 --directory out
```

開啟 http://localhost:3001 。所有模組都有對應路徑，支援直接進入與重新整理。

## 可操作的模組

| 路徑 | 功能 |
| --- | --- |
| `/` | 營收、未結款、工單、客戶 KPI，累計營收圖，日期範圍、今日預約與近期工單 |
| `/work-orders/` | 清單／看板、搜尋、狀態與技師篩選、分頁、CSV、新增工單、更新狀態、工料明細、建立發票 |
| `/invoices/` | 報價／發票、狀態與逾期篩選、新增報價、轉發票、部分／全額模擬收款、付款紀錄、列印／存為 PDF、CSV |
| `/appointments/` | 週曆／日程、日期切換、技師篩選、新增預約、報到、完成／取消、從預約建立工單 |
| `/customers/` | 客戶搜尋、分類、聯絡資料、關聯車輛與歷史工單、新增、CSV |
| `/vehicles/` | 車牌／車型／車主搜尋、廠牌篩選、車輛詳細資料、歷史維修、新增、CSV |
| `/inventory/` | 零件搜尋、分類、低庫存篩選、庫存價值、手動庫存調整、新增、CSV |
| `/reports/` | 日期範圍、實際種子資料計算的指標、工單分布、營運／應收帳款／庫存估值報表匯出 |
| `/settings/` | 店家資料、預設工資設定、Demo 資料重設 |

全域搜尋支援 `Ctrl / ⌘ K`，通知根據逾期發票、低庫存與待交車工單產生。手機使用側欄抽屜，寬表格及週曆可橫向捲動。

### 建議試走的流程

1. 在 Customers 新增客戶，再在 Vehicles 新增該客戶的車輛。
2. 建立預約，報到後從預約建立工單；也能直接建立工單。
3. 在工單詳細資料更新狀態，並從工單建立發票。
4. 登記部分或全額收款；回到 Dashboard 查看金額更新。
5. 在 Settings → Reset demo data 恢復初始資料。

## 介面語言

右上角與 Settings／設定頁可切換「繁體中文」和「English」，切換後立即套用。首次開啟預設為繁體中文，選擇會儲存在 `localStorage` 的 `ari-interface-locale`，重新整理與跨頁導覽會保留，並同步同一瀏覽器其他分頁。

- `components/i18n-provider.tsx` 管理語言狀態、儲存、日期與 CSV 欄名格式。
- `lib/translations/zh-TW.ts` 集中管理繁中翻譯，以英文原文為訊息鍵，支援具名插值。
- `lib/i18n.ts` 提供語言型別與翻譯函式。
- 畫面切換會同步文件的 `lang`、標題、導覽、狀態、表單、提示與報表文字。
- API 列舉值和表單選項值維持穩定，翻譯在顯示時套用。示範資料重設與語言偏好使用各自的儲存鍵。

## 假資料與 MSW

使用固定且有關聯的 TypeScript 種子資料，方便修改及重現展示情境。首度開啟或重設時，日期以當日為基準生成。

- 12 位客戶、16 輛車、14 張工單、13 筆預約、12 種零件。
- 28 張發票及 3 張報價，包含已付款、部分付款、逾期與前月資料。
- 付款、營收圖、應收帳款、庫存估值與報表由相同資料計算。
- 客戶／車輛關聯、付款不得超額、工單狀態、SKU／車牌重複及數量由 mock handlers 檢查。
- 業務資料、模板版本、郵件設計與照片保存在此網站來源的 IndexedDB，會自動匯入既有 localStorage 資料。重新整理會保留，不同瀏覽器或裝置各有自己的 Demo。
- IndexedDB 不可用時使用 localStorage，儲存失敗會回報錯誤，編輯器可匯出 HTML／JSON。
- 此為 Demo：收款僅記錄假資料，不會向付款服務請款，也不發送郵件或簡訊。

| 檔案 | 用途 |
| --- | --- |
| `lib/types.ts` | 共用資料模型與狀態 |
| `lib/api.ts` | 集中管理 API 請求與錯誤 |
| `lib/selectors.ts` | 日期範圍、營收、工單與應收帳款計算 |
| `mocks/seed.ts` | 可重現的繁中關聯種子資料 |
| `mocks/database.ts` | IndexedDB 保存與舊資料遷移 |
| `mocks/handlers.ts` | MSW 3 HTTP API 與資料驗證 |
| `mocks/browser.ts` | Service Worker 單次啟動 |
| `components/browser-workspace.tsx` | 等待 MSW 啟動後才載入 API，避免初始化競態 |
| `public/mockServiceWorker.js` | MSW CLI 產生的 Service Worker，請勿手改 |

MSW 的瀏覽器入口不支援 Node，因此透過 `next/dynamic` 的 `ssr: false` 隔離啟動層。MSW 在 development 與靜態 production 皆啟用，讓已部署 Demo 保持可操作。

### Mock API

所有 API 位於 `/api/v1`：

```text
GET   /workspace
GET   /customers | /vehicles | /work-orders | /invoices | /appointments | /parts | /payments
POST  /customers | /vehicles | /work-orders | /estimates | /appointments | /parts
PATCH /work-orders/:id
POST  /work-orders/:id/invoice
POST  /invoices/:id/convert
POST  /invoices/:id/payments
PATCH /appointments/:id
POST  /appointments/:id/work-order
PATCH /parts/:id
PATCH /settings
POST  /reset
```

`/workspace` 是 Demo 使用的聚合資料合約。此專案固定啟動 MSW，API 請求統一使用本站 `/api/v1`，開發與靜態部署都使用假資料。

## 部署

Next.js 設定 `output: 'export'` 與 `trailingSlash: true`，所有模組在建置時產生靜態頁面。Sites 資訊記錄於 `.openai/hosting.json`，靜態輸出目錄為 `out`。

使用 Codex Sites 私有部署；僅擁有者可存取。認證由 Sites 託管層保護，與瀏覽器中的 mock API／假資料分開。

## 復刻擴充

依原站盤點補上 Home 的 All／Work／Track／Report／Custom 分類、Shortcuts 與首頁排序，並保留獨立 Dashboard。共用列表提供欄位顯示、排序、雙條件篩選、日期區間、分頁、CSV、清單檢視與批次移至回收桶。

- `/vendors/`、`/accounting/` 提供供應商、費用、採購單、採購入庫及付款狀態。重複入庫會回傳既有結果，修改、刪除與還原已入庫單據會同步調整庫存。
- `/inventory/` 包含零件、輪胎、工資服務、套裝工項與營業資產。
- `/inspections/`、`/service-reminders/` 提供檢查項目、車損、照片附件、保養到期與模擬發送。
- `/work-orders/`、`/invoices/`、`/invoice-list/`、`/estimates/` 共用工料編輯器，支援庫存／服務／套餐選取、成本、稅額、折扣、優惠券、簽名、模板、狀態與預覽。
- `/payments/` 提供付款方式、訂金請求、待收款確認、部分／全額收款與付款紀錄回收還原。付款不得超過發票餘額，已收款單據的總額不得調低至已收款金額以下。
- `/appointments/` 提供日／週／月行事曆、編輯與確認預約、轉工單／估價單／發票。`/booking/` 是相同私人網站內的模擬預約頁，會建立客戶、車輛、預約與潛在客戶資料。
- `/time-tracking/`、`/financing/`、`/marketing/`、`/reviews/`、`/leads/`、`/portal-chats/`、`/activity/` 提供相應的示範紀錄與可操作流程。
- `/diagnose/`、`/obd-scanner/`、`/labor-guides/` 提供固定繁中診斷內容、模擬即時 PID、故障碼清除、工時服務選取及建立工單。
- `/reports/` 提供 17 種財務、稅額、工料、薪資、名冊與資料匯出檢視，計算來源皆為同一份瀏覽器假資料。
- `/settings/` 包含店家、偏好、文件、稅務、模板、線上預約、行事曆、人員、角色權限矩陣、付款／POS／供應商整合、郵件測試、CSV 匯入與回收桶。`/profile/`、`/shortcuts/`、`/pro-tips/` 提供對應入口。

所有付款、訊息、分期、SMTP、第三方連接、同步、診斷與 OBD 操作都經由 MSW 模擬。資料只儲存在此網站來源的瀏覽器儲存空間。擴充資料有獨立 schema version，會保留第一版已建立的核心紀錄。

新增程式集中於 `lib/replica.ts`、`lib/settings.ts`、`mocks/replica-seed.ts`、`mocks/replica-handlers.ts` 與共用 `record-grid`、`record-form`、`document-editor` 元件。繁中新增訊息集中於 `lib/translations/replica-zh-TW.ts`。

本版依文字與 runtime 盤點還原主要模組及互動，電路與施工程序採繁中模擬內容。原始資料夾未保留畫面截圖，尚未進行原站逐像素驗收。

## 模板與檢查流程擴充

- 在設定的自訂模板開啟編輯器，可使用 Tiptap 富文字、字型／字級／色彩、表格操作、重複資料列、圖片、HTML、九款版型與佔位符。可匯入／匯出 HTML、JSON，儲存版本與還原，並處理多人分頁的儲存版本衝突。
- 郵件模板涵蓋八種事件，提供內容／區塊／整體設定、九種區塊、巢狀欄位、拖曳及按鈕排序、複製／刪除、桌面／手機預覽，並保存完整 JSON 設計。
- AI 輔助編輯與圖片匯入由 MSW 工作模擬，會產生可編輯的示範內容。
- 發票、工單、放行單、客戶對帳單、車輛履歷、薪資單、檢查與保養提醒可透過正常操作入口預覽及列印。發票模擬寄送會保存文件與郵件快照。
- 檢查模板可新增／排序分類與項目，儲存並用於新檢查。檢查單包含逐項狀態與備註、損傷、最多五十張照片及摘要。
- 發票顯示設定提供六組選項，包含標誌、字級、QR 碼、車輛／工料資料與格式。店家規則提供加價矩陣、工資費率、三組稅率、附加費、聲明、確認欄位及付款條件。
- `/client-portal/` 可選擇假客戶，檢視單據／檢查、同意估價、模擬支付與傳送對話訊息。
- 整合服務均有假帳戶設定、儲存、測試與連線操作。角色設定提供模組權限矩陣。

新增的模板、檢查、稅務、整合服務與客戶入口請求均由 `mocks/` 中的 MSW handlers 處理。
