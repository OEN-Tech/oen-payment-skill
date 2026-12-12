---
title: "API 參考"
url: "https://developer.oen.tw/api/"
---

> 來源：https://developer.oen.tw/api/（自動產生，請勿手動修改）

# API 參考

這裡是 Payment API 每一支端點的完整規格。第一次串接請先看[快速開始](../developers/quickstart.md)。

本站列出 14 支公開端點。退款通路、續扣限制與防重送規則依 v10.3.16.4 核對。也可以下載 [OpenAPI 定義檔](https://developer.oen.tw/openapi/payment-api.json)，匯入 Postman 等工具。

## 網址

| 環境 | API | 結帳頁 |
| --- | --- | --- |
| 正式 | `https://payment-api.oen.tw` | `https://{merchantId}.oen.tw` |
| 測試 | `https://payment-api.testing.oen.tw` | `https://{merchantId}.testing.oen.tw` |

> 正式環境要先綁定固定 IP
>
> 正式環境只接受已綁定的 IP，其他來源一律回 HTTP 403。測試環境沒有這個限制。見[固定 IP 白名單](../developers/ip-allowlist.md)。

## 驗證

每個請求都帶：

```http
Authorization: Bearer <token>
Content-Type: application/json
```

-   token 在 CRM 產生，測試與正式環境各一把，不能互用。見[驗證與 token](../developers/authentication.md)。
-   `Bearer` 要照這個大小寫，中間只有一個空白。
-   有 body 的請求要帶 `merchantId`，而且必須是 token 所屬的網域。
-   **只能從伺服器呼叫**。API 不支援瀏覽器跨網域請求，token 也不能放在前端。

## 回應格式

成功時 HTTP 200：

```json
{ "code": "S0000", "data": { }, "message": "" }
```

失敗時：

```json
{ "code": "V0001", "data": {}, "message": "must have required property 'orderId'" }
```

-   程式判斷請看 `code`，`message` 的文字可能調整。
-   付款結果不明時是 HTTP 409，另外帶 `"retryable": false`，見 [C026](error-codes.md)。
-   個人身分商家被風控拒絕時（`K0001`），另外帶 `detail`。
-   選填欄位可能省略，部分欄位可為 `null`，例如 `invoice` 和分頁標記 `page`。
-   找不到路徑時回 404、不支援的 HTTP method 回 405，body 是純文字，不是上面的 JSON 格式。
-   被正式環境的 IP 白名單擋下時回 403，body 只有 `message` 欄位（通常是 `Forbidden`），沒有 `code`。

## 欄位驗證

-   body 必須是合法的 JSON，否則回 500 `F0001`。
-   規格以外的欄位可能被忽略，也可能被拒絕（如換卡頁），請對照各端點的欄位表。例如 Payment API 沒有 `webhookUrl`、`cancelUrl` 這類欄位，付款通知網址在 CRM 設定。
-   驗證失敗回 400 `V0001`，`message` 會列出所有不符合的規則，但不一定有欄位名稱。

## 分頁

[查詢交易列表](list-transactions.md)與[查詢商店定期購列表](list-subscriptions.md)每頁 50 筆。回應的 `page` 是下一頁的分頁標記，原封不動放進下一次請求的 `?page=`；沒有下一頁時是 `null`。請以 `page` 是不是 `null` 判斷有沒有下一頁，不要看這一頁有幾筆。標記無效時回 400 `V0001`（`INVALID_PAGE_TOKEN`）。

## 時間

-   回應的時間都是 UTC 的 ISO 8601 字串，例如 `2026-09-28T02:40:25.502Z`。
-   你送出的日期（`startDate`、`expectedPayoutDate`）格式是 `yyyy/MM/dd`，以台北日期解讀。
-   定期定額每天台北時間上午 9 點扣款。

## ID

| 名稱 | 格式 | 用在 |
| --- | --- | --- |
| 交易 `id`／`transactionId` | 27 字元英數 | 組結帳頁網址、付款通知、[查詢交易明細](get-transaction.md) |
| 交易編號 `transactionHid` | `P` + 日期 + 8 碼，共 17 字元，例如 `P20260928AB12CD34` | [退款](refund.md)、對帳、CRM 搜尋 |
| 定期定額編號 | `S` + 日期 + 8 碼，共 17 字元 | [查詢](get-subscription.md)與[取消定期定額](cancel-subscription.md) |
| `orderId` | 你自己的訂單編號 | [用訂單編號查詢](list-order-transactions.md) |

## 冪等性與頻率限制

### Idempotency-Key

建立一次業務操作時，先產生唯一的 key（例如 UUID），連同請求與建立時間一起存進資料庫。**同一個操作重試時讀回原 key，別把範例值設成全站共用常數。**

以下 8 支公開端點支援 `Idempotency-Key` header。

| 類型 | 端點 |
| --- | --- |
| 建立結帳或綁卡頁 | `POST /checkout`、`POST /checkout-subscription`、`POST /checkout-schedule`、`POST /checkout-token` |
| 綁卡扣款與退款 | `POST /token/transactions`、`POST /token/subscriptions`、`POST /refunds/{transactionHid}` |
| 取消定期定額 | `PUT /subscriptions/{subscriptionHid}` |

```http
Idempotency-Key: <saved-operation-key>
```

-   key 是 1 到 255 個 ASCII 可見字元（不含空白）。格式不符回 400 `V0001`（`INVALID_IDEMPOTENCY_KEY`）。建議用訂單編號加上用途與次數。
-   範圍是「你的網域＋端點」，同一把 key 用在不同端點互不影響。
-   同一把 key、相同的請求（method、實際路徑與 body 都相同）重送時，**已保存回應**才會回放原狀態碼與 body，並帶 `Idempotency-Replayed: true`。
-   同一把 key、不同的請求：回 422 `I0001`。
-   第一次的請求還在處理時回 409 `I0002`。先等候或查詢，有必要重送時，留意下列端點差異並沿用原 key。
-   `POST /token/transactions`、`POST /token/subscriptions`、`POST /refunds/{transactionHid}`：第一次的請求已經開始扣款或退款，超過 5 分鐘仍沒有結果時，回 409 `I0003`，`detail.resourceId` 是交易編號（`P` 開頭）或定期定額編號（`S` 開頭）。保留期內同一把 key 不會再執行。收到 `I0003` 或付款結果不明的 `C026`，停止自動重送，請用資源編號或訂單編號查詢，勿換 key 或另建訂單重扣。
-   四支建立結帳頁的 API（`/checkout`、`/checkout-subscription`、`/checkout-schedule`、`/checkout-token`）沒有這層保護：如果第一次的請求已經建立資料、但回應沒有保存下來（例如中途中斷），5 分鐘後用同一把 key 重送可能再建立一筆。結果不明時，請依資源種類查詢交易或定期定額；綁卡請求無法用訂單編號查回，請聯絡應援確認。
-   取消定期定額也沒有這層保護，但重送不會建立新的定期定額；結果不明時，請用定期定額編號查詢目前狀態。
-   進入處理前的欄位格式驗證失敗不會用掉這把 key。處理過程中回的 400 `V0001`（例如 `PRODUCT_AMOUNT_NOT_MATCH`）可能已經記住，修改內容後請換一把新的 key。
-   若還沒開始扣款或退款就回 5xx 或 429，或可確定退款沒有送出，系統可能不會記住結果。單看 `R0001` 或 5xx 無法判斷退款是否已送出，請[先查證](../developers/refunds.md#%E9%80%80%E6%AC%BE%E5%A4%B1%E6%95%97)。其他結果確定的 4xx（例如發卡銀行拒絕）會記住，同一把 key 重送會拿到同一個錯誤。
-   key 保留 24 小時，之後同一把 key 視為新的請求。
-   不帶這個 header 就沒有上述保護，可能重複建單或扣款。
-   [換卡頁](change-card-checkout.md)另用 `requestId`，重複請求回 409 `C0010`，不會回放原本的換卡網址。

### 頻率限制

-   目前沒有對個別商家限制請求頻率。請避免高頻率輪詢，優先依付款通知查證，另安排定期對帳。

## 端點一覽

| Method | Path | 說明 |
| --- | --- | --- |
| POST | [`/checkout`](checkout.md) | 建立單次付款 |
| POST | [`/checkout-subscription`](checkout-subscription.md) | 建立定期定額 |
| POST | [`/checkout-schedule`](checkout-schedule.md) | 建立預約定期定額 |
| POST | [`/checkout-token`](checkout-token.md) | 建立綁卡頁 |
| POST | [`/token/transactions`](token-transactions.md) | 用 token 扣款 |
| POST | [`/token/subscriptions`](token-subscriptions.md) | 用 token 建立定期定額 |
| GET | [`/transactions/{id}`](get-transaction.md) | 查詢交易明細 |
| GET | [`/transactions`](list-transactions.md) | 查詢交易列表 |
| GET | [`/order/{orderId}/transactions`](list-order-transactions.md) | 用訂單編號查詢交易 |
| POST | [`/refunds/{transactionHid}`](refund.md) | 退款 |
| GET | [`/subscriptions/{subscriptionHid}`](get-subscription.md) | 查詢定期定額明細 |
| PUT | [`/subscriptions/{subscriptionHid}`](cancel-subscription.md) | 取消定期定額 |
| POST | [`/subscriptions/{subscriptionHid}/change-card-checkout`](change-card-checkout.md) | 建立換卡頁 |
| GET | [`/subscriptions`](list-subscriptions.md) | 查詢商店定期購訂單列表 |

需要傳送完整卡號的 API 必須符合 PCI DSS 規範，不在本站公開。若你的情境確實需要，請聯絡業務人員個別討論。
