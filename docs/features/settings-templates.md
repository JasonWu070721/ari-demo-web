# 設定、共用工具與模板

[返回文件索引](../README.md) · 功能 ID SYS-02～SYS-04、SET-01～SET-03、TPL-01～TPL-05

## 設定入口與實際連動

`/settings/` 以分類開啟店家、偏好、文件、稅務、模板、預約、日曆、人員、角色、付款、整合、匯入及回收桶。`/profile/` 提供店家及帳戶相關入口。

| 設定 | 消費資料的畫面與流程 |
| --- | --- |
| 店家名稱、聯絡、標誌、簽章 | 文件、郵件、收據、報表與預約頁 |
| 工資費率、固定／時薪與利潤 | 新工料、工時指南、套裝及成本預設 |
| 零件加價比例／矩陣 | 庫存零件帶入文件時的售價 |
| 客戶付款條件與預設折扣 | 新文件到期日與百分比折扣 |
| 稅額及免稅 | 工料、文件稅額明細與三項稅務報表欄位 |
| 經常性費用與稅額 | 文件其他費用及相關稅額 |
| 簽名與自訂揭露欄位 | 表單顯示、必填驗證與輸出快照 |
| 文件顯示與模板 | 預覽中的店家／客戶／工料／費用顯示 |
| 里程單位 | 新車輛、提醒、診斷與文件預設，車輛單位優先 |
| 自訂工單狀態及看板 | 清單篩選、看板欄位及既有工單移轉 |
| 預約與通知 | 營業時間、容量、服務、欄位及通知排程 |
| 線上付款與 POS | 可用支付入口、示範手續費及終端機 |
| 評價與整合 | 評價邀請、連線狀態、郵件及供應商示範流程 |

設定定義與規則分別位於 [settings.ts](../../lib/settings.ts)、[business-rules.ts](../../lib/business-rules.ts)、[settings-page.tsx](../../components/settings-page.tsx) 及 [business-settings.tsx](../../components/business-settings.tsx)。

## 角色、帳戶與整合

使用者可選角色、員工、PIN 及啟用狀態，角色矩陣管理模組的 View／Create／Edit／Delete 與特殊權限。Owner 及系統角色的保護由 MSW 驗證，資料可見性也依 session 過濾。

整合設定提供供應商、付款、POS、SMTP／郵件等專用表單、示範測試、連接、同步、斷線或遷移入口。POS 配對要求完整終端機資料與六位數配對碼。郵件測試及第三方作業使用 MSW 結果與活動紀錄。

原站的部分地區／POS 欄位與帳戶深層設定仍待對齊，詳見 [已知缺口](../known-gaps.md)。

## 共用列表與全域工具

列表共用 [record-grid.tsx](../../components/record-grid.tsx)，提供欄位顯示、排序、雙條件篩選、日期區間、分頁、CSV／Excel、清單模式、封存顯示與批次刪除。顯示偏好可依使用者保存。

全域搜尋以 `Ctrl / ⌘ K` 開啟，結果導向對應資料。全域通知整合低庫存、逾期、工單與排程訊息。Home 快速筆記與捷徑也可新增／編輯及保存排序。

CSV 匯入提供檔案讀取、欄位對應、預覽、錯誤與重複資料處理，實際支援的資源與欄位由 [replica-handlers.ts](../../mocks/replica-handlers.ts) 驗證。回收桶提供還原、永久刪除及批次處理，還原會執行對應的關聯與財務／庫存約束。

## 文件模板編輯器

設定 → Custom templates 開啟模板管理。文件模板可選類型、名稱、字型、樣式、預覽對象及版型。支援下列操作。

- Tiptap 富文字、段落、標題、粗斜體、字級、色彩、對齊、清單與連結。
- 表格插入與列欄管理、圖片、本機圖檔、HTML 原始碼與佔位符。
- 九款版型、選取資料預覽、桌面／手機預覽。
- 匯入／匯出 HTML 或 JSON、儲存版本、歷史還原與版本衝突提示。
- 模擬 AI 輔助及圖片參考工作，完成後產生可繼續編輯的內容。

模板類型由 [documentTypes](../../lib/templates.ts) 定義，包含發票、報價、工單、放行單、檢查、客戶對帳、車輛履歷、保養提醒、薪資單及付款收據。各類型依指定實體建立預覽上下文。

UI 與版本 API 分別位於 [template-studio.tsx](../../components/template-studio.tsx) 及 [template-handlers.ts](../../mocks/template-handlers.ts)。預覽與列印共用 [template-preview.tsx](../../components/template-preview.tsx)。

## 郵件設計器

郵件模板涵蓋八種事件類型。視覺設計提供內容、區塊及整體設定，九種區塊可加入、拖曳／按鈕排序、複製及刪除，欄位可巢狀配置。完整設計以 JSON 保存，可切換桌面／手機預覽與 HTML。

文件寄送、預約確認、提醒與評價邀請使用對應模板，送出時保存內容快照。設計資料與渲染由 [templates.ts](../../lib/templates.ts) 及 [template-renderer.ts](../../lib/template-renderer.ts) 處理。

## 佔位符、重複列與運算式

常用上下文包含店家 `myDetails`、客戶 `client`、車輛 `vehicle`、文件 `selectedItem`、工料及收據。完整可插入欄位以 [templatePlaceholders](../../lib/templates.ts) 為準。

```html
<p>${myDetails.compName}</p>
<p>${client.Name}</p>
<p>${selectedItem.Number} · ${date(selectedItem.InvoiceDate)}</p>
<p>採購編號 ${selectedItem.PONumber}</p>
<p>里程 ${vehicle.milage} ${vehicle.OdoUnit}</p>
<p>${selectedItem.Total > 0 ? currency(selectedItem.Total) : '待確認'}</p>
<table>
  <tbody>
    <tr class="receiptClass">
      <td>${allocation.Invoice}</td>
      <td>${allocation.Method}</td>
      <td>${currency(allocation.Amount)}</td>
    </tr>
  </tbody>
</table>
```

重複資料列 class 包含 `partsClass`、`laborClass`、`diagClass`、`statementClass`、`historyClass`、`receiptClass`。同一列內的佔位符使用該列資料，其他佔位符使用目前預覽實體。

運算式支援算術、比較、條件、字串、限定的方法與 helpers，例如 `currency`、`formatCurrency`、`date`、`upper`、`lower`、`Number`、`String` 及允許的 Math 函式。數字可用 `toFixed`，字串可用指定的大小寫、trim、slice、substring、includes、startsWith、endsWith、replace 等方法。

[template-expressions.ts](../../lib/template-expressions.ts) 以 jsep AST 求值並限制可存取的成員及函式。無法解析的佔位符會保留並列入 unresolved 提示，便於校對。

HTML、樣式及圖片／連結 URL 經清理後放入 sandbox iframe。預設模板依列印偏好顯示區塊，自訂版面保存使用者的模板設定。

`customLayout` 自訂模板由模板內容控制列與區塊顯示。全域 Hide declined、data-print-option、公司名稱字級、Logo 尺寸與說明欄對齊設定只套用預設版面。自訂模板仍可透過佔位符使用文件資料，拒絕項目的金額仍依文件有效工料規則計算。

逐列資料包含 part.Name／Description／Unit、labor.Name／Description／Unit／PricingMode／FixedRate／Taxable。付款收據提供 receipt.FeeLabel 及 receipt.Fee。明細名稱、說明與單位由文件保存值取得，舊列提供相容的回退值。

Profile → Payment terms 可編輯付款資訊並切換 Show payment details。文字持續保存，預設版面的付款資訊區塊依開關顯示。Company email 支援逗號分隔多信箱，沿用共用 email 驗證。

## 模板驗收

先以發票插入客戶、車輛、日期、PO 與金額運算式，再加入工料重複列並切換不同文件預覽。另以 Payment Receipt 測試多張帳單分攤列及退款後狀態。儲存、還原版本、另一分頁更新與 HTML／JSON 往返均應保留預期內容。

## 匯入格式、期限與同步

Import 提供格式說明、欄位順序、繁中範例列及可下載模板，client 與 handler 均限制每次最多 500 筆。零件支援原站 CSV `id,name,price,stock_qty,cost,category,unit,warehouse,ymm,notes`，映射 `id→sku`、`stock_qty→stock`、`ymm→fitment`，亦接受既有內部欄名格式。含逗號文字以雙引號包住，數值採小數點格式。

回收桶顯示 Expires、7 天保留說明及 Empty Trash。單筆永久刪除與清空共用 Settings.Edit 權限，還原仍執行既有領域驗證。客戶及付款列表的 Send All to QuickBooks 使用各自 Edit 權限、連線狀態及傳入資料 ID，完成時顯示同步筆數。

## 模板數值與時間精度

`${selectedItem.OdoIn}`／`${selectedItem.OdoOut}` 保留有效的零值。`${labor.Hours}` 優先使用明細 hours，`${labor.Rate}` 使用 rate，缺少欄位的舊資料回退 quantity／price。Fixed 的計費次數、價格與工時顯示各自保存，Total 繼續以有效 quantity 乘 price 計算。
