# 預約、通知、檢查與服務提醒

[返回文件索引](../README.md) · 功能 ID SCH-01～SCH-04、INS-01～INS-02、REM-01～REM-02

## 預約日曆

`/appointments/` 提供日／週／月檢視、日期切換、技師篩選、多日預約、服務時間、顏色、搜尋與新增／編輯。可確認、報到、完成、取消，再由預約建立工單、報價或發票，保留關聯與避免重複轉單。

預約帶入客戶、車輛、服務、技師、開始時間與時長。車主預約的時段驗證涵蓋店家開放日、午休、店休、服務時間及容量。

由預約建立工單時，帶入預定日、車主、車輛、服務、技師和備註，依報到狀態進入看板的 Created 或 Work In Progress 欄。預約已連結工單時，從預約開立單據會沿用工單的工料、價格、稅額及折扣。先開立報價或發票也可，後續建立工單會關聯相同客戶與車輛的既有文件，保留原單據金額與內容。

預約詳情依記錄顯示「建立」或「查看」操作。預約與工單可開啟同一份關聯報價或發票，取消後可查看既有單據。報價已有關聯發票時，詳情提供查看該發票。早期只保存預約 ID 的文件也可從同一工單找到。

主要來源為 [appointments.tsx](../../components/appointments.tsx)、[booking.ts](../../lib/booking.ts)、[booking-handlers.ts](../../mocks/booking-handlers.ts) 及 [appointment-document-handlers.ts](../../mocks/appointment-document-handlers.ts)。

## 電話預約建檔

在「預約 → 新增預約」填好時段、維修項目、技師、備註及提醒後，按「查找或新增客戶」。輸入姓名、電話、地址或標籤即可選取客戶。用電話查無資料時按「新增客戶」，剛輸入的電話會帶入表單。儲存後回到原預約，客戶欄會選取剛建立的人。

按「查找或新增車輛」可用車牌、VIN、廠牌、車型或車隊單位編號查找。選好客戶後，清單只顯示該客戶的車。先從車輛查起則會帶入車主。既有車主可再新增一輛車，車主欄會鎖定。以完整 VIN 查無資料時，新增表單會帶入該 VIN。改選另一位客戶會清除先前的車輛。已連結工單的預約沿用工單上的車主與車輛。

例如先填週四 10:00 至 11:00「煞車異音檢查」，只勾簡訊。中途取消新增車輛，已填的預約與客戶選擇都會保留，試填的車牌會捨棄。完成建車後再儲存預約，通知紀錄即可查到週三 09:00 排給該車主的一則簡訊。客戶和車輛在各自按下儲存時寫入 CRM，之後取消整張預約仍可在 CRM 找到它們。

原站研究 `raw/deep/ari-2026-06-30-lists-forms-workflows.json` 的 Add appointment 記錄了 Select Client、Select Vehicle 兩個入口、上述搜尋欄位與 New client／New Vehicle 按鈕。建檔後自動選回、取消時保留表單及已存 CRM 資料的規則為本 Demo 的設計，仍待原站操作驗證。[查找與建檔實作](../../components/appointment-contact-picker.tsx) · [驗收步驟](../verification.md#電話預約與車主建檔)

## 跨日預約與改期

從行事曆新增、由工單建立或重新開啟預約編輯時，填寫「預約開始日期與時間」及「預約結束日期與時間」。表單即時計算總時長，移動開始時間會平移原有時長，結束時間也可單獨修改。詳情會顯示完整的結束日期與時間。總時長計入跨夜的經過時間。

例如週一 15:30 進廠、週二 10:00 交車，總時長為 18 小時 30 分鐘。店家營業時間若為 09:00 至 18:00，週曆分別顯示週一 15:30 至 18:00、週二 09:00 至 10:00。改到週二 11:00 交車後，容量為一的線上預約頁會開放 11:00 接續預約。車主若已選好舊時段，送出時會取得最新可用時段，可保留已填聯絡資料直接重選。取消預約會釋出容量。關閉多日顯示僅影響行事曆呈現，線上容量仍使用完整起訖。

原站 `raw/deep/ninth-runtime-forms-c2.json` 的新增表單包含綁定開始及結束值的兩個日期時間欄位。`raw/deep/seventh-runtime-customer-workflows.json` 的編輯視窗亦列出起訖、時長及儲存編輯。上述跨日容量、顯示與衝突處理為此 Demo 可重現的規則。[時間計算](../../lib/appointment-time.ts) · [驗收步驟](../verification.md#跨日預約改期與接續預約)

## 線上預約設定與車主預約

設定的 Online booking 提供以下連動項目。

| 設定 | 影響 |
| --- | --- |
| 欄位 | 可見、必填、自訂欄位、客戶及車輛資料 |
| 服務 | 可選工資服務、自訂服務、服務時長與標題 |
| 營業時間 | 每週開放、開始／結束、午休與指定店休日 |
| 容量與時段 | 同時預約上限、slot 間隔、最早提前時數 |
| 多日與智慧時長 | 多日呈現及依服務推算時長 |
| 外觀與聯絡 | 文字顏色、強調色、背景、聯絡方式及頁面形式 |

`/booking/` 根據設定呈現可填欄位、服務、日期及可用時段。容量按同時重疊的最高預約數計算，可處理相接但未同時重疊的時段。送出前重新驗證，使用 requestId 避免重試產生重複預約。

成功後建立或關聯客戶與車輛、建立預約與 Lead，並排入確認通知。此預約頁與管理端位於同一份私人網站，資料保存在同來源瀏覽器內。

車主可從關聯發票進入 `/client-portal/?documentId=…` 查看訂金說明並付款，櫃台可從原工單核對已收金額。完整操作見 [訂金到尾款](payments-accounting.md#訂金到尾款)。

## 通知與重試

[notifications.ts](../../lib/notifications.ts) 管理確認、預約提醒、服務提醒及評價邀請。排程保存來源、預計發送時間、目的地、狀態、嘗試次數、錯誤與訊息／模板快照。

預約新建、變更時間、取消或刪除時會重新對齊通知。已取消的來源可取消待送通知。通知中心可查看、處理到期佇列、模擬送達及重試失敗項目。自動處理以網頁啟動或操作時的示範佇列為基礎。

發送設定、可用聯絡資料與模板影響結果，成功後保留當次寄送內容。重試以來源事件及 requestId 避免重複排程。實作位於 [notification-handlers.ts](../../mocks/notification-handlers.ts) 與 [notification-center.tsx](../../components/notification-center.tsx)。

## 預約確認與提醒管道

在預約清單新增「冬季冷車啟動檢查」，狀態可選「待確認」。清單、詳情與日程顯示相同狀態，週曆與月曆依來源及同一狀態標色。從詳情按「確認預約」後各處都顯示已確認。報到及完成沿用已確認的語意，取消有自己的行事曆圖例。

新增或編輯預約時可獨立勾選預約前一天的電子郵件和簡訊，兩個管道都能關閉。詳情會列出所選管道。新預約預設採用「設定 → 預約確認」當下啟用的提醒管道。排程同時檢查店家開關及單筆選擇，停用店家管道會撤銷該管道尚待寄送的提醒，並保留單筆選擇。店家的「預約確認通知」另外控制即時通知。

例如店家啟用兩種提醒，這筆週二預約只勾簡訊，通知紀錄會有一筆週一 09:00 的待送簡訊。改到週四，週一那筆改為已取消，週三 09:00 新增一筆待送簡訊。取消預約後仍可從詳情開啟通知紀錄，兩筆都顯示已取消。已模擬送達的歷史紀錄會保留。此 Demo 以瀏覽器當地時間排程。

原站研究 `raw/deep/ninth-runtime-forms-c2.json` 的新增表單及 `raw/deep/seventh-runtime-customer-workflows.json` 的編輯表單，均顯示確認預約、前一天 Email、前一天 SMS 及有效聯絡資料提示。確切寄送時間、店家開關的優先順序及提交後的佇列行為仍待原站驗證。[待驗證規則](../known-gaps.md) · [操作驗收](../verification.md#單筆預約簡訊改期與撤銷)

## 檢查模板與 DVI

`/inspections/` 提供檢查列表、建立／編輯、模板套用、結果填寫、車損／備註、照片、完成、模擬寄送及文件預覽。設定中的檢查模板管理分類與項目，可重新排序並供後續新檢查套用。

檢查結果保存各項狀態、說明及附件。圖片以瀏覽器本機資料保存，重新整理後仍可預覽。模板或來源記錄的修改經版本檢查處理。

檢查可從工單、客戶、車輛或文件草稿的上下文開啟。選取完成結果帶回原草稿時，保存 inspectionIds 及相應維修資訊。工單詳情可開啟已連結的檢查，客戶入口可查看對應結果。

資料 parser 與舊檢查欄位相容處理位於 [inspections.ts](../../lib/inspections.ts)，UI 與專用 API 位於 [inspection-workspace.tsx](../../components/inspection-workspace.tsx) 及 [inspection-handlers.ts](../../mocks/inspection-handlers.ts)。

## 服務提醒

`/service-reminders/` 提供日期／里程到期篩選、服務、車主、車輛與狀態。可新增、編輯、預覽提醒、排程／模擬發送、完成、建立工單及刪除。刪除使用正常回收流程，來源變動會重新對齊待發通知。

提醒可依已知服務日期、月數及里程間隔計算下次服務日期與里程，包含機油、輪胎及一般保養等示範項目。日期與月份計算會處理月底，里程使用車輛單位。已發送提醒保留訊息快照，轉工單以相同來源保留關聯及重試結果。

主要來源為 [service-reminders.ts](../../lib/service-reminders.ts)、[service-reminders-workspace.tsx](../../components/service-reminders-workspace.tsx) 及 [reminder-handlers.ts](../../mocks/reminder-handlers.ts)。

## 保養貼紙

提醒與相關詳情可開啟 Service Sticker，選擇預設尺寸、顯示店家標誌、下次日期與里程，預覽及列印。尺寸定義位於 [sticker-presets.ts](../../lib/sticker-presets.ts)，模板也可使用 Service Reminder 的相關佔位符。

## 驗收順序

先設定營業時間、午休與同時容量，再從 `/booking/` 建立有效及衝突時段。回管理端確認預約與 Lead，修改或取消後檢查通知。由預約轉工單，建立檢查並帶回文件，再建立服務提醒，依序驗證發送、完成、刪除及貼紙列印。

## 提醒共用入口與檢查模板外觀

工單的 Create service reminder 與獨立提醒共用編輯器。提醒包含服務日期、當前里程、月份週期、里程週期、到期日期／里程、km／Miles／Hours、Email／SMS 及提前通知天數。工單來源會固定車輛並保存 workOrderId，診斷轉提醒使用該份報告的車輛與里程資訊。提醒建立工單會使用 Workflow 的 created 欄位狀態，並加入看板順序及工單歷程。

Inspection Template Settings 提供 Arial、Georgia、Verdana、Times New Roman、Tahoma、Trebuchet MS、Andale Mono、Comic Sans MS，字級、標題／檢查表色彩、logo／banner、聲明覆寫及還原預設外觀。建立檢查時保存外觀快照，後續模板調整可與既有檢查結果各自追溯。

Pictures 的 Photo source 提供 Camera／Gallery，點選既有照片可開啟 Delete image。相機使用裝置原生 capture 選擇器，檔案保存在本機示範檢查資料。每批最多 10 張、每份檢查最多 50 張，支援註解、排序與刪除。程式入口為 [inspection-settings.ts](../../lib/inspection-settings.ts)、[inspection-workspace.tsx](../../components/inspection-workspace.tsx) 及 [service-reminders.ts](../../lib/service-reminders.ts)。

## 預約清單與分享控制

Appointments header 提供 Appointment list／Calendar、About booking、Booking settings 與 Refresh。獨立清單可選 Today、Tomorrow、Next 7 Days、Next 30 Days、All upcoming 與 ALL，搜尋包含客戶、車牌、服務及技師。清單列可開啟原預約詳情。

Scan QR code 使用示範輸入，可填 appointmentId、`ari:appointment:<id>` 或含 appointmentId 的連結，查找到資料後開啟詳情。日曆提供 Offline Unconfirmed／Confirmed、Online Unconfirmed／Confirmed 與 Online Canceled 圖例，取消的預約保留可檢視狀態。

Booking settings 的分享區提供 Copy Link、Copy HTML Code 與 Print QR Code。複製結果有操作回饋，QR 列印等待 iframe 內容載入。分享連結使用目前網站來源，網站訪問仍由 Codex 私人權限控制。

Inspection appearance 除字型、本文字級、標題及檢查表色彩，另有本文顏色、橫幅顏色、Logo 尺寸與公司名稱字級。全域設定作為新模板／檢查的預設，模板設定可覆寫。建立檢查時保存生效外觀，列印與預覽依檢查快照呈現。

## 提醒編輯與通知重排

修改服務提醒的提前通知天數、名稱、里程、收件人或訊息後，相同提醒與到期日的 Queued 通知更新排程及內容，清除舊 email HTML 以便重建。Failed 通知在內容確實變更後重新排程，未變更時保留失敗狀態供明確重試。

Sent 通知保留已送出快照。同到期日的編輯維持原送出紀錄。完成／停用提醒會取消待送通知，重新開啟時恢復排程。預約確認通知沿用同 key 的首次排程時間，重讀資料本身維持原失敗次數。
