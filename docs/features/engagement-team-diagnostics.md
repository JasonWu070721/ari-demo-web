# 行銷、互動、團隊、工時與診斷

[返回文件索引](../README.md) · 功能 ID ENG-01～ENG-05、TEAM-01～TEAM-03、DIA-01～DIA-03

## Email／SMS 行銷

`/marketing/` 提供 Email／SMS 活動、草稿編輯、寄件人、主旨、富文字或簡訊內容、收件人搜尋與多選，以及手動聯絡人。聯絡人來自客戶與行銷聯絡資料。

流程依序為保存草稿、驗證聯絡人、預覽、確認發送。驗證保存缺少聯絡方式、重複或無效資料，內容變更後可重新驗證。送出以 requestId 去重，保存內容與收件人快照、送達結果及活動紀錄。已發送活動可查看結果與複製成新草稿。

UI 位於 [marketing-workspace.tsx](../../components/marketing-workspace.tsx)，資料與驗證位於 [campaigns.ts](../../lib/campaigns.ts) 及 [campaign-handlers.ts](../../mocks/campaign-handlers.ts)。

## Reviews

`/reviews/` 使用專用工作區顯示評價與邀請狀態，可搜尋、篩選、關聯客戶及文件、請求評價、查看回覆與結果。設定中的評價連結及發送偏好影響預覽與邀請。

發票或檢查的邀請使用來源文件與 requestId 防止重複。車主入口可進入對應示範評價，事件記錄到 Reviews 與 Activity。發送失敗可從通知與邀請記錄重試。

## Leads

`/leads/` 顯示店家公開資訊、來源統計、日期區間、事件趨勢及潛在客戶。可預覽 Listing、記錄瀏覽／聯絡／預約等示範事件，將 Lead 轉成客戶並沿用既有關聯，避免重複建立。

車主線上預約可建立來源為預約的 Lead，店家頁事件採 requestId 去重。圖表與清單使用相同事件資料，見 [leads.ts](../../lib/leads.ts) 及 [engagement-handlers.ts](../../mocks/engagement-handlers.ts)。

## Activity 與客戶對話

`/activity/` 提供專用的團隊、系統及客戶活動檢視、日期、搜尋、狀態與明細。狀態、付款、通知、登入與其他動作會產生事件。使用者 session 可查看啟動、最後活動與結束資訊，操作依角色授權。

`/portal-chats/`、客戶詳情與 `/client-portal/` 共用對話資料。店家與車主可發送繁中示範訊息，封閉對話限制回覆。資料來源為 [activity.ts](../../lib/activity.ts)、[engagement-workspaces.tsx](../../components/engagement-workspaces.tsx)、[portal-handlers.ts](../../mocks/portal-handlers.ts) 及 [resource-page.tsx](../../components/resource-page.tsx)。

## 人員、角色與薪資

設定頁可管理員工、時薪、使用者、PIN、啟用狀態與角色權限矩陣。Owner 及系統角色有保護條件，相關驗證位於 [access.ts](../../mocks/access.ts) 與通用資源 handler。

薪資記錄可連結員工、工時、付款及薪資單模板，員工與薪資報表讀取相同資料。個人工時權限會限制使用者可操作的員工範圍。

## 工時追蹤

`/time-tracking/` 支援手動工時、開始／暫停／停止計時、日期與人員篩選、活動選取、自訂活動及編輯。每位員工同時可有一個 Running 計時，回收桶還原也會重新驗證此條件。

活動可連結工單、獨立發票的工資列或自訂項目。可將工資列指派給員工，保存預估分配工時，再與實際追蹤工時比較。報表的 Work assigned／Time Tracked 可回到來源活動及工時編輯，修改後更新實際值與差異。

核心計算由 [time-tracking.ts](../../lib/time-tracking.ts) 提供，UI 與 API 位於 [time-tracking-workspace.tsx](../../components/time-tracking-workspace.tsx) 及 [time-tracking-handlers.ts](../../mocks/time-tracking-handlers.ts)。

## 診斷報告

`/diagnose/` 依選取車輛顯示固定繁中 CarMD 示範報告，涵蓋故障、保養與其他可選資訊節。可保存報告、選取建議內容或工料並建立工單，從文件草稿開啟時可帶回原稿。

車輛 ID 與里程單位沿用目前上下文。報告標示模擬來源，內容由 [diagnostics.ts](../../lib/diagnostics.ts) 產生，操作位於 [diagnostic-workspace.tsx](../../components/diagnostic-workspace.tsx) 及 [diagnostic-handlers.ts](../../mocks/diagnostic-handlers.ts)。

## OBD 與工時指南

`/obd-scanner/` 提供示範裝置、連線狀態、即時 PID、故障碼、清除及保存紀錄。數值以固定邏輯模擬變動，選取結果可附加至文件草稿或建立工單。

`/labor-guides/` 提供來源、車輛及服務查詢，選取工時後可建立工單／報價，或帶回目前草稿。新增工資會保留當時工時與價格，百分比折扣隨更新工料重算。My／Default Services 的目錄與匯入流程見 [庫存文件](inventory-procurement.md)。

## 比較情境

行銷比較可走一次聯絡人驗證、內容變更、重新驗證、發送與重試。工時比較可指派獨立發票工資列、開始計時、停止與編輯，再比對分配／實際報表。診斷比較可從未保存文件開始，前往診斷及工時指南並確認完整表單返回。

## 診斷上下文、重設與工時識別

CarMD 報告保存 vehicleId、vin、odometer、unit 及 section。切換車輛、VIN 或頁籤會中止舊請求並清除顯示，延遲結果須符合目前上下文才能呈現。Upcoming maintenance 轉提醒綁定報告車輛，重試使用同一來源鍵。另提供 Full maintenance 及 Read DTC from OBD，後者要求此車輛已有連接的 mock OBD session。

Labor Guides 的 Reset／Clear 與車輛切換會重設 Parts 子介面的來源、選取、服務及轉入狀態。ProDemand 目錄及轉入要求設定中的示範帳戶連線，失敗時提供設定入口。

Time Sheet 的 Current Service 以 invoiceId／workOrderId、laborItemId 或 customActivityId 完整配對。不同文件可使用相同的本地工料 ID，編輯工時時仍能選回正確文件與活動。Leads 提供 This Month、Last Month、This Year、Last Year 及 Custom 期間。

Time Sheet 日期時間輸入保留秒與毫秒。僅修改 Notes 時保留原始時間字串及時區，避免進出時間截至分鐘造成工時變更。明確修改時間時依輸入值保存，工時報表使用同一紀錄重新計算。

## 團隊留言、Session 與名單轉換

Activity 的 Team Activity 提供 Comment 及 Save。留言以目前使用者與角色保存，內容保留繁中輸入，空白及超過 4,000 字會驗證失敗。Settings.Edit 可新增團隊留言，相同 requestId 重試只建立一筆。提交時鎖定文字欄位，失敗時保留內容。User Sessions 另顯示 Role 與 Activity On，此網頁 Demo 的來源為 Web。

Leads 轉換成新客戶另檢查 Customers.Create，連結已存在的客戶沿用原本的 Appointments.Edit。介面與 MSW 使用一致的權限結果。

## 逐列工時與固定計價

工單同名 Labor 以 item ID 分別指派及完成。Time Tracking Activities 的改派、工時活動讀取與 Work assigned 報表共用 exact-ID 優先規則。複製工單會建立新 item ID，task 使用同一對照，原指派保留且完成狀態重設。

Fixed 工資的 hours 作為工時預算，quantity 作為計費次數。舊明細缺少 hours 時沿用 quantity。單一 2 小時、總價 3,000 元的工資顯示 2 小時預算及 1 次計費，模板另讀取其時薪與固定價。
