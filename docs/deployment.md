# Codex Sites 私人網站部署

[返回文件索引](README.md)

## 網站與靜態產物

| 項目 | 值 |
| --- | --- |
| Site project ID | `appgprj_6af7acc533748191a747dca7d8f7d252` |
| 網址 | [ARI 私人 Demo](https://ari-workshop-demo-jason.jasonwushare070721.chatgpt.site) |
| 存取 | Codex Sites 擁有者專用權限 |
| manifest | [.openai/hosting.json](../.openai/hosting.json) |
| 建置 | `npm run build` |
| 靜態目錄 | `out/` |

網站保存版本與部署狀態可透過 Sites 的 get_site／get_site_version 讀取。Git 主專案與 Sites 來源倉庫使用各自的提交歷史，來源檔案及靜態封裝須逐位元組相符。

## 更新流程

1. 讀取既有 Site 的身份與存取設定，延用 manifest 的 project ID。
2. 依 Sites skill 取得短期來源寫入憑證，以 source helper 開啟隔離 checkout。
3. 在目前專案完成修改及 [驗證](verification.md)。
4. 將版本控制中的專案來源與已驗證的 `out/` 同步至該 checkout，核對來源與產物一致。
5. 由 Sites source helper 提交、推送及封裝，保留其回傳 project_id、commit_sha 與 archive。
6. 使用確認為 owner-only 的 private deploy operation 部署同一份封裝。
7. 保存成功結果及版本，必要時驗證已部署 chunk／Service Worker 與本機位元組，並在 Codex 開啟網站。

來源憑證由工具記憶體及隱藏 stdin 傳遞。每次部署的 commit SHA 與封裝由 helper 回傳，實際值可由 Sites 版本記錄回查。

## 本次發布

2026-11-17 版本包含工單轉單、稅務來源、應收與利潤、逐列工時、提醒重排、採購與分期關聯、POS、Activity、模板及匯出連動，使用 Schema 13。來源包含更新後的 19 份 docs 文件與完整 API 目錄。實際提交 SHA、發布版本及部署狀態由 Git／Sites 記錄與交付訊息核對。

## 預約轉單部署驗收

以擁有者專用權限部署靜態輸出後，確認未授權請求須登入，並在部署版執行預約、工單、報價、發票、模擬收款及雙語切換。核對同一發票與收款結果可從各入口開啟，並確認實際請求由部署版 Service Worker 處理。驗收步驟見 [預約到收款驗收](verification.md#2026-11-18-預約到收款驗收)。

## 訂金與結清的部署驗收

本輪發布前核對 Sites 的自訂存取清單，唯一使用者角色為 owner，群組、額外編輯者及外部訪客皆為零。匿名請求工單頁回 401，一般瀏覽器顯示 ChatGPT 登入頁。

發布採用與本機驗收逐檔相符的靜態輸出。部署後以獨立 Chromium 測試環境及 Sites 專屬服務憑證直連私人 HTTPS 網址，在同一網域註冊 MSW 並重跑 [訂金與尾款驗收](verification.md#2026-11-18-訂金與尾款驗收)。測試使用瀏覽器內的示範櫃台及車主資料，發布版號與部署結果由 Sites 記錄核對。

## 跨日預約的部署驗收

使用同一份已在本機驗收的靜態輸出。發布前後核對 Sites 存取清單，並以匿名請求檢查預約頁的登入限制。部署版使用 Sites 限定於該網域的測試憑證，以兩個分頁分別操作櫃台與車主，重跑 [跨日預約改期與接續預約](verification.md#跨日預約改期與接續預約)。驗收資料存放在獨立的測試瀏覽器。

## 單筆預約提醒的部署驗收

發布使用既有站點的擁有者專用部署操作。發布前後以 Sites 權限清單核對目前使用者為擁有者、允許名單只有該擁有者、編輯者及群組清單空白、外部訪客為零。匿名 GET 預約頁應回傳 401。

在正式 HTTPS 網址開啟獨立的測試瀏覽器，以限於該站點的 Sites 服務憑證載入靜態頁及 Service Worker。比對部署版 Worker 檔案的 SHA-256，從設定及預約畫面重跑週二只選簡訊、改週四、取消及切換語言。測試資料僅寫入該瀏覽器的 IndexedDB。逐步核對方式見 [單筆預約簡訊改期與撤銷](verification.md#單筆預約簡訊改期與撤銷)。

## 電話預約建檔的部署驗收

對照本機與既有私人站點的來源樹，逐檔比對部署封裝及已驗收的 `out/`。在發布前後核對擁有者、允許的使用者、編輯者、群組及外部訪客，另以匿名 GET 檢查預約頁。使用該站點限定的測試憑證在獨立瀏覽器重跑新客建車、取消試填、既有車主加車、簡訊與語言切換。核對正式網域的 Worker 雜湊、MSW 回應及重新載入後的 IndexedDB 資料。[電話預約驗收](verification.md#電話預約與車主建檔)
