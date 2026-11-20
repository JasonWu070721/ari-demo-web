# 功能能力表

[返回文件索引](README.md)

下表列出目前程式提供的操作能力，供跨專案功能比較。狀態「可操作」代表 UI 與 MSW 有連動流程，「部分對齊」代表原站仍有介面或流程細節待補。第三方服務的執行結果皆為 Demo 模擬。驗證覆蓋範圍另見 [verification.md](verification.md)。

## 共用介面與 CRM

| ID | 能力 | 狀態 | 入口與結果 | 詳細文件 |
| --- | --- | --- | --- | --- |
| SYS-01 | SaaS shell、首頁分類、捷徑、快速筆記 | 可操作 | `/`、`/shortcuts/`，保存排序與偏好 | [首頁與報表](features/dashboard-reports.md) |
| SYS-02 | 搜尋與列表工具 | 可操作 | 全域搜尋、欄位、排序、雙條件篩選、日期、分頁、CSV／Excel、清單檢視及客戶／付款 QuickBooks | [設定與共用工具](features/settings-templates.md) |
| SYS-03 | 繁中／英文介面 | 可操作 | 頂部語言選單與設定，首次繁中、跨頁保存 | [啟動](getting-started.md) |
| SYS-04 | 示範登入與角色 | 可操作 | PIN、使用者啟停、權限矩陣、session 管理 | [設定](features/settings-templates.md) |
| SYS-05 | 持久假資料與分頁同步 | 可操作 | MSW、IndexedDB、舊資料遷移與重設 | [架構](architecture.md)、[資料](data-model.md) |
| CRM-01 | 客戶資料管理 | 可操作 | `/customers/`，多 email、座標與資料擷取助手、帳務／稅務／折扣／工資／車隊欄位 | [CRM](features/customer-vehicle.md) |
| CRM-02 | 客戶詳情中心 | 可操作 | 客戶四分頁、11 欄帳單表、提醒、對話、關聯新增與列操作 | [CRM](features/customer-vehicle.md) |
| CRM-03 | 客戶抵用金 | 可操作 | 調整台帳、餘額驗證、抵扣付款、退款及回收還原 | [CRM](features/customer-vehicle.md) |
| CRM-04 | 車輛管理與詳情 | 可操作 | `/vehicles/`，里程單位、歷史維修、延後維修備註及標籤 | [CRM](features/customer-vehicle.md) |
| CRM-05 | 車輛報告 | 可操作 | NHTSA、維修履歷與診斷示範報告，保留選取車輛 | [CRM](features/customer-vehicle.md) |
| CRM-06 | 客戶入口 | 可操作 | `/client-portal/`，文件、報價核准、依請求支付訂金、支付餘額、檢查及對話 | [預約與檢查](features/scheduling-inspections-reminders.md)、[訂金到尾款](features/payments-accounting.md#訂金到尾款) |

## 工單與文件

| ID | 能力 | 狀態 | 入口與結果 | 詳細文件 |
| --- | --- | --- | --- | --- |
| DOC-01 | 工單清單與看板 | 可操作 | `/work-orders/`，技師、狀態、排序及自訂看板欄位 | [文件](features/documents.md) |
| DOC-02 | 工單詳情操作 | 可操作 | 工料、事件、採購、工時、檢查、獨立編號／模板轉單、預約關聯單據、優惠沿用、重開及逐列分派複製 | [文件](features/documents.md) |
| DOC-03 | 報價與發票 | 可操作 | `/invoices/`、`/invoice-list/`、`/estimates/`，編輯及轉換 | [文件](features/documents.md) |
| DOC-04 | 共用工料編輯器 | 可操作 | 庫存／套裝、完整工資列、名稱／說明／單位、Hourly／Fixed、Taxable 來源與存回目錄 | [文件](features/documents.md) |
| DOC-05 | 百分比折扣與優惠券 | 可操作 | 保存規則、工料變更重算、客戶預設折扣及優惠券快照 | [文件](features/documents.md) |
| DOC-06 | 套裝定價 | 可操作 | 套裝售價分攤至工料，成本、稅別與套裝來源可追溯 | [文件](features/documents.md) |
| DOC-07 | 逐筆文件設定 | 可操作 | 類型、編號、PO、單據／下單／預定日、建立及生命週期時間 | [文件](features/documents.md) |
| DOC-08 | 跨頁草稿銜接 | 可操作 | 檢查／診斷／工時指南帶回同一份工料，保存完整表單值 | [文件](features/documents.md) |
| DOC-09 | 草稿衝突恢復 | 可操作 | 比較最新版、載入／套用／另存、原件刪除與回應遺失恢復 | [文件](features/documents.md) |
| DOC-10 | 文件輸出與模擬寄送 | 可操作 | 預覽、模板列印、HTML、客戶入口、寄送版本 CAS／去重與快照 | [模板](features/settings-templates.md) |

## 庫存、採購與金流

| ID | 能力 | 狀態 | 入口與結果 | 詳細文件 |
| --- | --- | --- | --- | --- |
| INV-01 | 零件四分頁 | 可操作 | `/inventory/`，My Inventory／Used／Default／Imported、預設新增與匯入編輯 | [庫存](features/inventory-procurement.md) |
| INV-02 | 輪胎、工資、套裝及資產 | 可操作 | My／Default Services 匯入、套裝逐列工料與價格、各分類管理及帶入文件 | [庫存](features/inventory-procurement.md) |
| INV-03 | 庫存調整 | 可操作 | 庫存量、最低量、分類、倉位、SKU 檢查與成本事件 | [庫存](features/inventory-procurement.md) |
| INV-04 | 供應商 | 可操作 | `/vendors/`，聯絡資料、付款條件與交易紀錄 | [庫存](features/inventory-procurement.md) |
| INV-05 | 供應商零件採購 | 可操作 | 採購搜尋、購物車、Review、下單與草稿來源，正式提交原子回填工單／文件 | [庫存](features/inventory-procurement.md) |
| INV-06 | 採購驗收與成本連動 | 可操作 | 開始驗收、調整數量成本售價、完成入庫、修改／刪除／還原回算 | [庫存](features/inventory-procurement.md) |
| PAY-01 | 單筆與批次收款 | 可操作 | 發票與關聯工單的八種快速結清方式、含角分的部分收款、帶入原發票的完整收款頁、同客戶分攤與重試去重 | [付款](features/payments-accounting.md) |
| PAY-02 | 帳單狀態與版本 | 可操作 | 手動完整狀態、金流保留手動狀態、版本與歷史連動 | [付款](features/payments-accounting.md) |
| PAY-03 | Pending、訂金與費用 | 可操作 | 訂金金額與說明、車主付款、待收轉實收與收據。線上付款綁定服務商、Pending Card 終端刷卡、POS 費用與抵用金 | [付款](features/payments-accounting.md) |
| PAY-04 | 退款、作廢與回收還原 | 可操作 | 部分／全額退款、作廢、淨實收與有效收款日期回算 | [付款](features/payments-accounting.md) |
| PAY-05 | 付款收據 | 可操作 | 成功收款、付款編輯與更正歷史、快照、分攤、列印、PDF | [付款](features/payments-accounting.md) |
| PAY-06 | 維修分期 | 可操作 | `/financing/`，商家設定、預審、申請、審核、入帳及取消 | [付款](features/payments-accounting.md) |
| ACC-01 | 會計單據 | 可操作 | `/accounting/`，費用、採購、採購單、收入、附件與付款狀態 | [付款與會計](features/payments-accounting.md) |
| ACC-02 | 應收／應付聯動 | 可操作 | Customer／Statement／報表共用應收規則，採購／費用付款連動應付 | [報表](features/dashboard-reports.md) |

## 排程、檢查與互動

| ID | 能力 | 狀態 | 入口與結果 | 詳細文件 |
| --- | --- | --- | --- | --- |
| SCH-01 | 櫃台預約與日／週／月行事曆 | 可操作 | `/appointments/`，電話接單時查找或新增車主與名下車輛、保留未送出的預約，跨日改期、日曆／獨立清單、QR 模擬查找，開啟或建立關聯工單／報價／發票 | [電話預約建檔](features/scheduling-inspections-reminders.md#電話預約建檔)、[跨日預約與改期](features/scheduling-inspections-reminders.md#跨日預約與改期) |
| SCH-02 | 線上預約設定 | 可操作 | 時段、店休、容量、服務／欄位／樣式及分享連結／HTML／QR 列印 | [排程](features/scheduling-inspections-reminders.md) |
| SCH-03 | 車主預約 | 可操作 | `/booking/`，按跨日起訖驗證每個時段的剩餘容量，送出時再次核對，建立／關聯客戶、車輛、預約及 Lead | [排程](features/scheduling-inspections-reminders.md#跨日預約與改期) |
| SCH-04 | 預約確認與通知 | 可操作 | 清單、詳情與行事曆共用狀態。逐筆選擇前一天 Email／簡訊，改期重排、取消撤銷，可查看通知歷史及重試 | [預約確認與提醒管道](features/scheduling-inspections-reminders.md#預約確認與提醒管道) |
| INS-01 | 檢查模板與 DVI | 可操作 | `/inspections/`，分類、結果、照片、完整外觀快照、完成及模擬寄送 | [檢查](features/scheduling-inspections-reminders.md) |
| INS-02 | 檢查與工料銜接 | 可操作 | 選取檢查附至草稿、診斷內容帶回、工單詳情開啟檢查 | [檢查](features/scheduling-inspections-reminders.md) |
| REM-01 | 服務提醒 | 可操作 | `/service-reminders/`，依日期／里程到期、預覽、發送、完成、刪除及轉工單 | [提醒](features/scheduling-inspections-reminders.md) |
| REM-02 | 保養貼紙 | 可操作 | 預設尺寸、下次日期及里程、標誌、預覽與列印 | [提醒](features/scheduling-inspections-reminders.md) |
| ENG-01 | Email／SMS 行銷 | 可操作 | `/marketing/`，草稿、聯絡人、驗證、預覽、確認發送、複製與快照 | [互動](features/engagement-team-diagnostics.md) |
| ENG-02 | Reviews 專用介面 | 可操作 | `/reviews/`，狀態、邀請與文件關聯、模擬評價及回覆 | [互動](features/engagement-team-diagnostics.md) |
| ENG-03 | Leads 專用介面 | 可操作 | `/leads/`，來源指標、日期／事件圖、店家資訊與新客戶權限檢查 | [互動](features/engagement-team-diagnostics.md) |
| ENG-04 | Activity 專用介面 | 可操作 | `/activity/`，群組／系統／客戶活動、團隊留言、角色／平台與登入 session | [互動](features/engagement-team-diagnostics.md) |
| ENG-05 | 客戶對話 | 可操作 | `/portal-chats/` 與客戶詳情、車主入口的模擬雙向訊息 | [互動](features/engagement-team-diagnostics.md) |
| TEAM-01 | 員工與薪資 | 可操作 | 設定人員資料、時薪與薪資記錄，薪資單模板及報表 | [團隊](features/engagement-team-diagnostics.md) |
| TEAM-02 | 工時追蹤 | 可操作 | `/time-tracking/`，手動與計時、個人／全部、暫停及活動連結 | [團隊](features/engagement-team-diagnostics.md) |
| TEAM-03 | 分配工時與差異 | 可操作 | 逐列 ID 指派／完成、固定計價工時、實際比對及報表連動 | [團隊](features/engagement-team-diagnostics.md) |
| DIA-01 | 診斷報告 | 可操作 | `/diagnose/`，CarMD 示範各節、選取內容與文件／草稿銜接 | [診斷](features/engagement-team-diagnostics.md) |
| DIA-02 | OBD 示範 | 可操作 | `/obd-scanner/`，裝置、即時 PID、故障碼清除、紀錄與帶回 | [診斷](features/engagement-team-diagnostics.md) |
| DIA-03 | 工時指南 | 可操作 | `/labor-guides/`，查詢、Parts 選取／完整重設、ProDemand 連線及帶回 | [診斷](features/engagement-team-diagnostics.md) |

## 設定、模板與分析

| ID | 能力 | 狀態 | 入口與結果 | 詳細文件 |
| --- | --- | --- | --- | --- |
| SET-01 | 店家與業務規則 | 可操作 | 店家、工資、零件加價、稅額、付款條件、折扣、揭露欄位、文件顯示 | [設定](features/settings-templates.md) |
| SET-02 | 整合與付款設定 | 部分對齊 | 供應商、郵件、POS、付款服務連接與測試，部分原站區域欄位待對齊 | [設定](features/settings-templates.md) |
| SET-03 | CSV 匯入與回收桶 | 可操作 | 兩種零件 CSV、繁中範例與 500 筆限制、7 天到期、還原及清空 | [設定](features/settings-templates.md) |
| TPL-01 | 文件模板富文字與 HTML | 可操作 | 設定 → 自訂模板，Tiptap、字型色彩、表格、圖片、佔位符 | [模板](features/settings-templates.md) |
| TPL-02 | 模板版型、歷史與衝突 | 可操作 | 九款版型、版本儲存／還原、匯入匯出、過期版本提示 | [模板](features/settings-templates.md) |
| TPL-03 | 模板運算式與重複列 | 可操作 | 運算、條件、格式化、受限方法及零件／工資／收據列展開 | [模板](features/settings-templates.md) |
| TPL-04 | 郵件視覺設計器 | 可操作 | 八類事件、九類區塊、巢狀欄位、排序、複製刪除、桌面手機預覽 | [模板](features/settings-templates.md) |
| TPL-05 | AI／圖片參考模板 | 可操作 | MSW 工作佇列產生可編輯示範內容 | [模板](features/settings-templates.md) |
| REP-01 | Dashboard | 可操作 | `/dashboard/`，3／6／12 月圖表、利潤分項、widget、配置與分頁／期間明細導向 | [分析](features/dashboard-reports.md) |
| REP-02 | 財務與營運報表 | 可操作 | `/reports/`，13 個分類、17 類明細計算、現金／權責、稅額與工時 | [分析](features/dashboard-reports.md) |
| REP-03 | 列印與匯出 | 可操作 | 報表列印、CSV／Excel／PDF，繁中字型及多頁表格 | [分析](features/dashboard-reports.md) |
| REP-04 | 資料匯出 | 可操作 | 八種資料來源，完整記錄欄位與里程單位 | [分析](features/dashboard-reports.md) |

原站仍待補齊的深層控件、資料語意與像素級驗收集中在 [known-gaps.md](known-gaps.md)。
