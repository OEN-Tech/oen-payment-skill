# 用 TypeScript 跑通第一筆測試付款

這個範例用 Express 或 Next.js App Router 收付款通知，用本機 CLI 建單、查款及管理訂閱。預設離線模擬。只支援測試站，不提供正式環境切換。固定品項為單次電子書 NT$300，或每月 NT$300、共 12 期的訂閱。數位權益就是 SQLite 的 `grants` 資料列，沒有實際寄信或出貨。

## 先跑離線範例

在 macOS 或 Linux 使用 Node.js 22.18 以上版本（建議 24 LTS）和 npm。Node.js 22 可能會顯示內建 SQLite 和模擬時鐘的實驗性提示。

```sh
cd examples/payment-starter
npm ci --ignore-scripts
npm run demo
npm run typecheck
npm test
npm run test:next
```

安裝需要套件來源。其餘指令都能離線跑，不用金鑰。demo 強制使用臨時資料庫，會模擬重複和亂序通知、漏通知補查、建立換卡頁、取消與全額退款。結尾預期 `BOOK` 的 `active` 為 0，`MONTH` 第一期仍為 1，訂閱狀態為 `cancelled`。

若想逐步檢查每一次變化，從同一個目錄執行下列指令。再次練習請換一個新的**模擬**訂單編號。

```sh
export OEN_MODE=mock OEN_DB="$PWD/offline.sqlite"
npm run cli -- checkout BOOK01
npm run cli -- monthly MONTH01
npm run cli -- mock-paid BOOK01
npm run cli -- mock-paid MONTH01
npm run cli -- reconcile
npm run cli -- status
npm run cli -- change-card MONTH01
npm run cli -- cancel MONTH01
```

`mock-paid` 只修改本機模擬回應，刻意不送通知。執行 `reconcile` 才會核對並新增權益。模擬的結帳網址無法瀏覽。測試退款時，從 `status` 找到該筆的 P 編號，再執行 `npm run cli -- refund BOOK01 <P編號>`，以實際編號取代整個括號內容。

## 接收通知

只啟動一個伺服器。Express 用 `npm run dev:express`，Next.js 用 `npm run dev:next`，預設都在 `127.0.0.1:3000`。[Next.js 範例](next/README.md)另有實際請求測試。所有終端機都要使用相同的模式、商家與資料庫設定。

| 路由 | 行為 |
| --- | --- |
| `GET /health` | 回應 `ok`，只驗證 HTTP 服務 |
| `GET /return` | 提示以查款結果為準，任何網址參數都不會發放權益 |
| `POST /webhook` | 驗證簽章及事件編號並寫入 SQLite。成功或重複回 204，無效回 400，保存失敗回 503 |

[接收端](src/http.ts)限制 64 KiB，使用未解析的原始內容，以 HMAC-SHA256 驗證 `OenPay-Signature` 和正負 300 秒時差，再用已驗證的五個欄位重算 `OenPay-Event-Id`。不信任投遞次數。只保存去重及查詢所需欄位。綁卡、預約與未知事件記為 `ignored`。模擬密鑰公開，只能在本機使用。

## 連接應援測試站

1. 請先確認商家已開通測試網域、API、信用卡與需要的訂閱功能。在測試 CRM 產生 API token 及付款通知簽章密鑰。金鑰用伺服器的秘密管理工具注入，勿寫入程式碼、指令歷史、`NEXT_PUBLIC_*` 或分享的日誌。
2. 設定下表環境變數並啟動伺服器。測試 CRM 的「總設定 → 開發者 → 應援金流設定」需設定可公開連線的 HTTPS 443 通知網址，路徑為 `/webhook`。對外僅轉送需要的路由，禁止公開開發伺服器、啟用原文日誌或改寫 body。
3. 執行 `npm run cli -- checkout TEST01` 或 `npm run cli -- monthly TEST02`。立即在瀏覽器開啟回傳的 `checkoutUrl`，只用[官方測試卡](https://developer.oen.tw/developers/test-cards/)。結帳頁 5 分鐘失效，付款結果仍可能稍後才確定。
4. 在另一個使用相同設定的終端機執行 `npm run cli -- worker`，再執行 `npm run cli -- status`。確認查款結果是 `charged` 或 `claimed`，且該筆訂單、期數只有一筆有效權益。沒收到通知時執行 `npm run cli -- reconcile`。

| 環境變數 | 測試站設定 |
| --- | --- |
| `OEN_MODE` | 明確指定 `testing`。未設定時只用 `mock` |
| `OEN_MERCHANT_ID` | 測試網域名稱，不含 `.testing.oen.tw` |
| `OEN_API_TOKEN`、`OEN_PAYMENT_WEBHOOK_SECRET` | 同商家的測試站 token、完整 `pay_whsec_` 密鑰 |
| `OEN_RETURN_ORIGIN` | 自己的 HTTPS 網站來源，不帶路徑與結尾斜線。成功及失敗都導回 `/return` |
| `OEN_TEST_NAME`、`OEN_TEST_EMAIL` | 已開通代開電子發票時兩者都要設，用受控的測試資料及信箱 |
| `OEN_DB` | 可省略。指定時請用專屬目錄內的絕對路徑，檔案權限 0600。預設位於家目錄 `.oen-payment-starter/`，不同商家、模式不可共用 |

[測試站用戶端](src/api.ts)僅連線至 `https://payment-api.testing.oen.tw` 且禁止跟隨轉址。測試站會實際送出通知。測試結束後請關閉公開轉送、移除敏感檔案，勿將測試資料庫與網址檔加入版本控制。

## 訂閱、退款與異常處理

- **建單**會保存內部 `id` 與 `transactionHid`。商家訂單編號限 1 至 48 個英數字、底線或連字號。單次付款指定 `strictPaymentMethods` 和 `card`，支援的裝置仍可能顯示 Apple Pay。每個訂單只建立一次結帳。
- **換卡**先確認使用 CyberSource，執行 `npm run cli -- change-card TEST02`。程式以 `requestId` 建立 15 分鐘的連結。CLI 只印出受限檔案路徑。用本機受信任的工具讀取，完成後刪除網址檔。有效期內重複執行會沿用首次結果。換卡成功不代表補扣成功，只有查款後才會新增權益。
- **取消**用 `npm run cli -- cancel TEST02`，會附上 `merchantId`，並回查訂閱狀態。取消無法復原。保留已交付期數。收到取消通知或送出取消請求後，即使查詢仍是進行中，也暫停新增權益，未交付期數交人工確認。若取消明確回 400 `V0002`，該次記為 `rejected`，請用測試 CRM 和 `reconcile` 核對。仍有效且能取消時才手動再執行，程式會重新查詢並使用新操作金鑰。逾時、結果未知或尚未確認成功時不開放重送。
- **退款**只允許已核對的信用卡交易全額退一次，送出前重新查款，附上原品項並再次查證退款金額。發票為 `null` 仍可能只是暫時查不到。部分退款、其他通路或金額不符需人工處理，不自動停權或重退。
- **結果不明**時，[操作記錄](src/actions.ts)保留首次請求摘要和隨機 `Idempotency-Key`（換卡用 `requestId`）。逾時、`C026`、`I0002`、`I0003` 都停止寫入，先對帳或查 CRM。`I0001` 先比對請求。24 小時後不可假設同 key 仍能防重。建單後回應若未保存，5 分鐘後原 key 也可能再建單。本範例只以唯一匹配的 `customId` 找回原交易。
- **換卡回應遺失**或收到 `C0004`、`C0010` 時，先查本機首次結果和原換卡頁到期時間。原連結無法靠重送取回。已確認且到期才可再建頁。未確認的操作會一直保留 `pending`，請聯絡應援核實後人工處理，本範例無強制解鎖功能。

## 背景工作與驗收範圍

[背景工作](src/ledger.ts)每次執行一輪，不會自行排程。收到通知就跑 `worker`，`pending` 未清時稍後補跑。付款用內部 `id`，發票與退款用 `chargeId`，訂閱類通知用 `subscriptionId`。漏通知請至少每 15 分鐘執行一次 `reconcile`，它會逐一查詢本機訂單並核對交易、訂單、金額與期數。`review` 或操作 `pending` 非空時，對帳指令以非零狀態結束。若同一期有多筆成功，需查明哪筆多收，避免重複交付。

這是單機小量測試用範例。單筆查款逐一執行，不含全商家每日分頁對帳、排程、跨主機共享佇列或對外出貨。整合實際服務時，請加上身分與權限驗證、持久化資料庫、可重跑的外部交付流程、異常告警與[每日對帳](https://developer.oen.tw/developers/querying/)。離線測試無法證明商家開通或實際收單結果。
