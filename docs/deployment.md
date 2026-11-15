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

1. 在目前專案完成修改及 [驗證](verification.md)。
2. 讀取既有 Site 的身份與存取設定，延用 manifest 的 project ID。
3. 依 Sites skill 取得短期來源寫入憑證，以 source helper 開啟隔離 checkout。
4. 將版本控制中的專案來源與已驗證的 `out/` 同步至該 checkout，核對來源與產物一致。
5. 由 Sites source helper 提交、推送及封裝，保留其回傳 project_id、commit_sha 與 archive。
6. 使用確認為 owner-only 的 private deploy operation 部署同一份封裝。
7. 保存成功結果及版本，必要時驗證已部署 chunk／Service Worker 與本機位元組，並在 Codex 開啟網站。

來源憑證由工具記憶體及隱藏 stdin 傳遞。每次部署的 commit SHA 與封裝由 helper 回傳，實際值可由 Sites 版本記錄回查。

## 本次發布

功能提交為 `2411ed6`，第一次功能發布為 Site 第 11 版。文件集中化後另將最新來源同步至同一個私人網站，最終版本以 Sites 版本記錄及交付訊息為準。靜態 UI 的功能內容沿用已驗證建置，文件位於專案來源的 `docs/`。

Sites 訪問控制與瀏覽器 MSW 示範角色各有用途。網站為擁有者私人存取，業務資料仍由開啟網站的瀏覽器保存。
