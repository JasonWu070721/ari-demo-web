# 已知缺口與對齊範圍

[返回文件索引](README.md)

本輪按 ARI 本地分析資料補齊稅額、應收、寄送版本、付款前置條件、採購來源、完整工資列、明細輸出、工時精度及預約／設定操作。可操作能力見 [能力表](capabilities.md)，驗證項目與結果見 [驗證文件](verification.md)。

## 本輪已處理的缺口

| 範圍 | 已提供流程 | 查找入口 |
| --- | --- | --- |
| 連動及版本 | Invoice Date、匯出權限、工資覆寫、模板指定 CAS、診斷上下文、提醒統一、工時完整識別、工時指南重設 | 各模組文件及 [API 合約](api.md) |
| 文件 | 就地零件／工資、Save to Inventory、採購帶回草稿、Unit／Taxable 與欄位設定 | [文件](features/documents.md) |
| CRM | 多 email、聯絡人／證件／VIN／車牌助手、地址／導航、客戶四分頁與完整帳單表 | [CRM](features/customer-vehicle.md) |
| 庫存 | My／Default Services、預設服務匯入、套裝逐列工料與總價 | [庫存](features/inventory-procurement.md) |
| 付款 | 完整帳單 selector、既有付款修正、支票／卡資料、交易操作、收據修訂 | [付款](features/payments-accounting.md) |
| 分析及共用工具 | 月圖表、利潤分項、Excel、批次 QuickBooks、500 筆匯入、7 天回收期限及清空 | [分析](features/dashboard-reports.md)、[設定](features/settings-templates.md) |
| 檢查及互動 | 專用模板外觀、聲明覆寫、相機／圖庫、Leads 月／年期間 | [排程與檢查](features/scheduling-inspections-reminders.md)、[互動](features/engagement-team-diagnostics.md) |
| 跨日預約 | 櫃台可輸入確切的開始與結束日期時間、調整交車時間。行事曆與車主可預約時段使用相同區間 | [跨日預約與改期](features/scheduling-inspections-reminders.md#跨日預約與改期) |
| 預約確認與提醒 | 清單、詳情與行事曆共用確認狀態，每筆預約可分別選 Email 與簡訊。改期及取消後可查同一筆的通知歷史 | [預約確認與提醒管道](features/scheduling-inspections-reminders.md#預約確認與提醒管道) |
| 電話預約建檔 | 可在未送出的預約內依電話查客戶、依車牌或 VIN 查車、新增客戶或名下車輛。完成或取消建檔均可回到原預約 | [電話預約建檔](features/scheduling-inspections-reminders.md#電話預約建檔) |

## 仍需原站證據與驗收的範圍

| 範圍 | 目前證據與後續比對內容 |
| --- | --- |
| 電話預約建檔 | 2026-06-30 的原站記錄顯示兩個選擇器、搜尋欄位和新增入口。建檔送出後是否自動選回、改選車主時的車輛篩選、返回時保留哪些欄位，以及取消預約是否保留已儲存的 CRM 資料，均待原站實際操作驗證。 |
| 訂金與結清 | `raw/deep/seventh-runtime-operational.json` 的 Request a deposit 頁記錄金額、Description、服務商提示，並說明數位發票將顯示 Pay Deposit。`raw/deep/eighth-runtime-gap-direct-core.json` 的 Mark As Paid 視窗記錄全額收款、八種方式與 Open Payments page。研究未實際送出這些付款。原站在服務商離線時能否保存、請求重開／取代、手續費認列時點、第三方交易與結算回應均待驗證。Demo 採用的規則見 [訂金到尾款](features/payments-accounting.md#訂金到尾款)。 |
| 像素級介面 | 本地研究主要為文字、JSON 及 accessibility snapshot。相同 ARI 版本的桌面／手機截圖可用於逐項核對字型、間距、圖示、Kendo widget 及局部工具列排列。 |
| 原站提交後行為 | 部分研究操作只安全開啟表單與選單。預約轉單後的精確計價、重複開立與改綁規則，以及 provider 回應仍須可重現的原站 runtime 證據。 |
| 地區與 provider 深層設定 | 現有示範整合、POS、付款連接及測試已可操作，原站各國家／地區專有欄位與帳戶細節仍可逐頁比對。 |
| 預約排程 | 原站表單可查到起訖日期時間及 Booking Duration。原站跨夜是否扣除休息時間、相接時段的容量判定、櫃台超額改期與衝突提示仍待實際提交驗證。Scheduler 拖曳與裝置掃描細節也待驗證。 |
| 預約提醒 | 原站表單可查到前一天的 Email／SMS 獨立選項。原站如何決定預設勾選、店家與單筆設定衝突時的優先順序、寄送時刻與時區、改期或取消後的歷史處理，以及舊確認旗標衝突的判定，均待提交與通知紀錄佐證。 |
| 裝置矩陣 | 本輪驗收涵蓋 Chromium 桌面與手機尺寸。原生相機選擇器依裝置提供，其他瀏覽器與裝置的互動需各自驗收。 |

## Demo 執行邊界

付款、退款、郵件、簡訊、融資審核、供應商、AI、車籍擷取、導航、診斷及 OBD 均以 MSW 與繁中假資料運作。檢查照片可由本機相機／圖庫匯入。資料以同來源瀏覽器儲存，跨裝置共同工作需要後端與同步機制。示範登入及角色供 UI 與 mock 邊界驗收，網站訪問由 Codex Sites 私人權限控制。

到期通知由網頁載入或操作觸發處理，持續背景排程需要伺服端工作機制。外部供應商的成功／失敗情境由本地假資料決定。

既有付款首次遷移成收據時，依當時可取得的店家及客戶資訊建立快照。Schema 10 後的新收據保存開立時資訊，Schema 11 的付款更正另保存修訂版本。舊付款費用依既有紀錄保留，新交易保存費用政策供更正重算。詳見 [付款文件](features/payments-accounting.md)。

全專案 lint 的工具技能警告與應用程式檢查結果各列於 [驗證文件](verification.md)。


## 2026-11-17 補齊項目

- 文件稅率 5→0→5、手動免稅與自訂率分開保存，0 元工資及舊套裝價格保留。
- Customer／Statement／報表／匯出的應收使用相同狀態規則，寄送提升文件版本並提供重試去重及快照。
- Pending 綁定 processor，服務商斷線會擋下後續處理。POS 配對、收款與更正共同檢查連線，費用政策及標籤有快照。
- 新工單／發票／報價的採購單可從草稿原子接至正式文件，明細保留獨立說明、單位、服務與計價方式。
- 工資列補齊原站分析所列編輯欄位及 Save to Inventory，工時 Notes 編輯保留秒數與毫秒。
- Dashboard 明細帶入分頁及期間，預約清單／QR／分享、付款資訊顯示與檢查外觀控制已加入。

目前以本地文字／JSON／accessibility 證據與本專案可重現操作驗收。像素級一致與原站未實際提交的第三方細節，仍屬上表列出的驗證範圍。

## 2026-11-17 跨模組操作補齊

本次補上工單編號／模板與限用優惠轉單、免稅來源與舊資料推定、主清單應收／利潤、逐列工時讀寫與複製、固定計價工時、提醒編輯重排、採購與分期引用檢查、Pending Card POS、團隊留言與 session 欄位、Leads 新客戶權限、零里程模板及明細匯出範圍。對應案例集中於 [跨模組回歸](../tests/replication-consistency.test.ts)。

舊免稅客戶明細的手動意圖因原資料缺少來源欄位，Schema 13 依原客戶免稅推定 Default。既有歷史金額保留，後續更換客戶按此來源恢復稅務預設。Fixed 工時採用已保存的 hours，原站 Fixed 欄位的精確顯示仍可補 runtime 證據。像素級與外部服務提交後規則的驗收範圍沿用上表。

早期複製工單的同名工資若遺失 item／task 對照，顯示未指派供逐筆重新指定，保留既有 task 紀錄。回歸案例涵蓋無法唯一配對與從 Activities 修復指派。

## 2026-11-18 預約轉單與帳單關聯

原站研究 `seventh-runtime-customer-workflows.json` 記錄預約詳情可建立 JobCard、Invoice、Estimate。Demo 補齊兩個入口的關聯查找與重試，讓同一筆預約的兩條開單路徑共用既有發票。已存在的重複帳單可在帳單清單中核對。操作與規則見 [排程文件](features/scheduling-inspections-reminders.md)。
