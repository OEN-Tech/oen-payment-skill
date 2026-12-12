---
title: "電子發票號碼與狀態"
url: "https://developer.oen.tw/developers/invoices/"
---

> 來源：https://developer.oen.tw/developers/invoices/（自動產生，請勿手動修改）

# 電子發票號碼與狀態

網域開通「應援代開電子發票」後，API 交易在付款成功後會自動開立發票（建立交易時怎麼帶發票資訊，見[單次付款](one-time.md#%E9%9B%BB%E5%AD%90%E7%99%BC%E7%A5%A8)）。你的系統可以用兩種方式取得發票號碼與狀態：

| 方式 | 怎麼取得 | 要先開啟嗎 |
| --- | --- | --- |
| [查詢交易](#%E6%9F%A5%E8%A9%A2%E4%BA%A4%E6%98%93) | 查詢交易的回應裡，每筆交易都有 `invoice` 欄位，可能是 `null` | 不用 |
| [發票通知](#%E7%99%BC%E7%A5%A8%E9%80%9A%E7%9F%A5) | 發票開立、作廢時，應援 `POST` 一則通知到你的網址 | 要請應援開啟 |

> 付款通知不帶發票號碼
>
> 發票在付款成功**之後**才開立，`charge` 付款通知送出時通常還沒有號碼，所以 `charge` 通知沒有發票欄位。請用上面兩種方式取得。

> 測試前先確認功能
>
> 請向應援確認測試網域是否支援發票查詢與發票通知，並確認已開啟所需事件。無法收通知時先用合成資料測試，勿改用正式環境試送交易。

## 查詢交易

下面三支 API 回傳的每一筆交易都有 `invoice` 欄位，不用多帶參數：

-   [`GET /transactions/{id}`](../api/get-transaction.md)：查詢交易明細
-   [`GET /transactions`](../api/list-transactions.md)：查詢交易列表
-   [`GET /order/{orderId}/transactions`](../api/list-order-transactions.md)：用訂單編號查詢

### 請求範例

終端機視窗

```bash
curl "https://payment-api.testing.oen.tw/transactions/2HhndgEquCbDzC5OyVxWSGZmd2l" \
  -H "Authorization: Bearer $OEN_API_TOKEN"
```

### 回應範例

其他欄位省略，完整欄位見 [Transaction 物件](../api/objects/transaction.md)。

```json
{
  "code": "S0000",
  "data": {
    "id": "P20260928AB12CD34",
    "transactionId": "2HhndgEquCbDzC5OyVxWSGZmd2l",
    "amount": 1200,
    "status": "charged",
    "orderId": "A20260928001",
    "paidAt": "2026-09-28T02:41:03.118Z",
    "invoice": {
      "invoiceNumber": "ZZ00001234",
      "invoiceStatus": "issued",
      "invoiceDate": "2026-09-28T02:41:30.000Z",
      "randomNumber": "0000"
    }
  },
  "message": ""
}
```

### invoice 物件

| 欄位 | 說明 |
| --- | --- |
| `invoiceNumber` | 發票號碼。只在 `issued`、`voided` 時有值，其他狀態是 `null` |
| `invoiceStatus` | 發票狀態，見下表 |
| `invoiceDate` | 開立時間（UTC，ISO 8601）。換算成台北時間就是發票日期。只在 `issued`、`voided` 時有值 |
| `randomNumber` | 4 碼隨機碼。只在 `issued`、`voided` 時有值 |

| invoiceStatus | 意思 | 建議做法 |
| --- | --- | --- |
| `issuing` | 開立中，還沒拿到號碼 | 稍後再查 |
| `issued` | 已開立，發票有效。作廢處理中、作廢失敗的發票也是這個狀態 | 記下號碼 |
| `failed` | 開立失敗 | 聯絡應援客服 |
| `voided` | 已作廢。`invoiceNumber` 是 `null` 時，表示發票還沒開出就隨全額退款取消 | 依你的流程更新訂單 |
| `unknown` | 其他狀態 | 稍後再查，或聯絡應援 |

-   `invoice` 一定會出現。網域沒開通電子發票、交易還沒付款，或發票暫時讀不到時，都可能回 `null`。
-   剛付款完成時查詢，`invoice` 可能還是 `null` 或 `issuing`，稍後再查。**不能從 `null` 判定沒開發票。** 退款前核對原交易與開票紀錄，有開票就要帶合計等於退款金額的 `productDetails`，不確定時請聯絡應援。
-   退款開立折讓不會改變發票狀態，部分退款後仍是 `issued`。
-   發票作廢後由應援重新開立、並對應到原交易時，查到的是新的那張發票。
-   `invoice` 物件不含買受人資料（統編、姓名、地址、電話、Email、載具、捐贈碼）。

## 發票通知

### 開啟方式

1.  請聯絡應援，為你的網域開啟「Webhook 新版事件」。測試環境與正式環境分別開啟。
2.  通知送到你在 CRM 設定的「交易資料回傳網址位置」，和付款通知是同一個網址，不用另外設定。
3.  這個開關也會開啟 `refund`、`subscription_cancelled`、`subscription_retry` 三種通知。用不到的請依 `purpose` 略過，不要回錯誤。

開啟之前發生的開立、作廢，開啟後不會補送。

### 什麼時候送

| purpose | 什麼時候送 |
| --- | --- |
| `invoice_issued` | 發票開立成功、拿到發票號碼之後。應援在後台重試開立成功時也會送 |
| `invoice_voided` | 發票作廢成功之後。作廢由應援客服處理，見[電子發票](https://developer.oen.tw/merchant/invoices/#%E4%BD%9C%E5%BB%A2%E8%88%87%E6%8A%98%E8%AE%93) |

同一張發票的同一種事件可能重複投遞。發票作廢後由應援重新開立、並對應到原交易時，舊發票送 `invoice_voided`，新發票送 `invoice_issued`，兩則的 `chargeId` 相同、`id` 不同。

**不會**送通知的情況：

-   不是 API 交易的發票，例如 Embed、商店訂單、POS 的發票。
-   退款開立的折讓。
-   發票還沒開出就隨全額退款取消（沒有發票號碼）。查詢交易會回 `voided`，`invoiceNumber` 是 `null`。
-   開立失敗的發票。查詢交易會回 `failed`。

### 通知範例

以下只列事件內容，已設定簽章時請另驗證 HTTP header。

```http
POST /webhooks/oen HTTP/1.1
Host: shop.example.com
Content-Type: application/json

{
  "purpose": "invoice_issued",
  "id": "invoice#2HhnqT4cWz0mR8bLxN3vYs6KdPa#issued",
  "transactionId": "invoice#2HhnqT4cWz0mR8bLxN3vYs6KdPa#issued",
  "merchantId": "ming",
  "chargeId": "2HhndgEquCbDzC5OyVxWSGZmd2l",
  "orderId": "A20260928001",
  "invoiceNumber": "ZZ00001234",
  "invoiceStatus": "issued",
  "invoiceDate": "2026-09-28T02:41:30.000Z",
  "randomNumber": "0000",
  "invoiceAmount": 1200,
  "createdAt": "2026-09-28T02:41:31.204Z",
  "message": ""
}
```

`invoice_voided` 的格式相同：`purpose` 是 `invoice_voided`、`invoiceStatus` 是 `voided`、`id` 結尾是 `#voided`，號碼、日期、隨機碼是被作廢的那張發票。

幾個容易弄錯的欄位（完整欄位見[付款通知內容](../api/objects/webhook.md)）：

-   `id`：這則通知的事件編號，同一張發票的同一種通知固定不變，可以用來判斷重複。
-   `chargeId`：發票所屬交易的內部 id，和 `charge` 通知的 `id` 相同。
-   `transactionId`：和 `id` 相同，**不是交易編號**。沿用 `charge` 通知的程式時請特別注意。
-   `invoiceAmount`：發票金額（含稅），是發票品項的加總；品項資料不完整時是 `null`。
-   `createdAt`：這則通知建立的時間，不是交易建立時間。

### 處理方式

1.  已產生密鑰時，先用原始 body [驗證 `OenPay-Signature`](webhooks.md#%E7%A2%BA%E8%AA%8D%E9%80%9A%E7%9F%A5%E7%9A%84%E7%9C%9F%E5%81%87)，缺簽或驗證失敗就拒收。未啟用時只能將通知當成查詢提示。
2.  從驗證過的 body 重算事件 ID 並可靠保存，成功才回 2xx，寫入失敗回 503。
3.  背景工作用 `chargeId` 呼叫 [`GET /transactions/{id}`](../api/get-transaction.md)，核對訂單、`invoiceNumber` 與 `invoiceStatus`，暫時讀不到請補查。
4.  以最新查詢結果更新正確的發票紀錄。發票事件不能當成付款成功或出貨依據。

-   送出規則和付款通知相同：最多送 3 次，間隔約 2 秒、4 秒；不跟隨轉址；3 次都失敗就不會再送。見[付款通知（webhook）](webhooks.md#%E9%80%81%E5%87%BA%E8%A6%8F%E5%89%87)。
-   重新開立時，`invoice_voided` 與 `invoice_issued` 可能順序顛倒送達。請以 `invoiceStatus` 與 `invoiceNumber` 判斷，不要依收到的順序。
-   發票狀態更新後如果系統中斷，這則通知不會補送。請定期用[用訂單編號查詢](../api/list-order-transactions.md)或[查詢交易列表](../api/list-transactions.md)對帳，補上還沒有發票號碼的訂單。
