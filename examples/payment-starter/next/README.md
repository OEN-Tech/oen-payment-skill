# 用 Next.js App Router 接收應援付款通知

從 repo 根目錄進入範例，使用 Node.js 22.18 以上版本。安裝後即可離線跑測試，無需 API token。

```sh
cd examples/payment-starter
npm ci
npm run test:next
```

測試會建置 Next.js，在本機臨時連接埠啟動伺服器。它會檢查三條路由，確認重新排版的 JSON 無法沿用原簽章，同一則通知送兩次也只在 SQLite 留下一筆待處理事件。測試結束後會關閉伺服器、刪除暫存資料庫。

## 在本機操作

在 `examples/payment-starter` 內啟動開發伺服器。Next.js 和背景工作程序都要使用同一個 SQLite 檔案，所以請指定絕對路徑。

```sh
export OEN_MODE=mock OEN_DB="$PWD/next-demo.sqlite"
npm run dev:next -- --port 3100
```

另開終端機檢查服務。導回網址即使帶有付款成功參數，也只會提示需由商家回查。

```sh
curl -i http://127.0.0.1:3100/health
curl -i 'http://127.0.0.1:3100/return?success=true'
```

- `POST /webhook` 把未解析的請求交給 [共用處理程式](../src/http.ts)。此範例只接收帶簽章與事件 ID 的通知。HTTP 204 只表示事件已存入佇列或曾收過。
- 在另一個終端機使用相同的目錄與上述 `export` 設定，執行 `npm run cli -- worker` 處理佇列。結帳與對帳請見 [共用 CLI 說明](../README.md)。
- 這個本機範例需要 Node.js 和持久化磁碟。請勿把 mock 服務公開，或將金鑰放進 `NEXT_PUBLIC_*`。
- 為了離線執行，範例關閉了 Next.js 的升級提醒和自動產生的代理指示。整合到自己的專案時，請保留專案原本的更新檢查設定。
