---
title: "錯誤處理"
url: "https://developer.oen.tw/developers/errors/"
---

> 來源：https://developer.oen.tw/developers/errors/（自動產生，請勿手動修改）

# 錯誤處理

## 錯誤回應

```json
{ "code": "V0001", "data": {}, "message": "PRODUCT_AMOUNT_NOT_MATCH" }
```

-   程式判斷請看 HTTP 狀態碼與 `code`。`message` 的文字可能調整，只用來記錄與除錯。
-   所有錯誤碼見[錯誤碼一覽](../api/error-codes.md)。

## 可不可以重試

| 你收到 | 可以重試嗎 | 怎麼做 |
| --- | --- | --- |
| 400 `V0001` | 不行 | 依 `message` 修正參數 |
| 400 `V0002` | 不行 | 先查詢目前狀態 |
| 400 `T0001`～`T0005` | 先查證 | 核對交易與訂閱狀態。確認為卡片問題才請消費者換卡或聯絡發卡銀行 |
| 400 `T0009` | 不行 | 網域的信用卡設定問題，聯絡應援 |
| 400 `T0010` | 不行 | 同一個 token 短時間內被拒絕太多次。不要繼續重試，請消費者確認卡片或重新綁卡 |
| 400 `T0011` | 不行 | 商家不支援這類續扣。核對商家資格或改用單次結帳，請消費者換卡無法解決 |
| 400 `T0012` | 不行 | 此 token 不適用該商家，請持卡人在該商家重新綁卡或改用付款頁 |
| 400 `R0001` | 先查證 | 退款可能已送出，核對 `status`、`refundAmount` 與原請求 |
| 400 `R0002`、`R0003` | 不行 | 已付超商、ATM 由商家退款，分別到 PAYUNi 後台、藍新後台或自行處理，見[退款](refunds.md) |
| 400 `K0001`、`V0003` | 不行 | 聯絡應援 |
| 401 `A0001`、`A0002` | 不行 | `A0001` 查環境、網域及格式。`A0002` 查到期日與輪替紀錄，改用有效的 token。見[驗證與 token](authentication.md) |
| 403（沒有 `code`） | 不行 | 先核對實際出口 IP，見[固定 IP 白名單](ip-allowlist.md) |
| 409 `C0010` | 不行 | 換卡請求的 `requestId` 已用過，請找出首次保存的換卡網址 |
| 409 `C026` | **不行** | 付款結果不明，見下方 |
| 409 `I0002` | 先等候或查詢 | 第一次請求仍在處理。確認可以重送時才在保留期內沿用原 key，留意結帳與綁卡的 5 分鐘限制 |
| 409 `I0003` | **不行** | 用 `detail.resourceId` 或訂單編號查詢結果，不要換 key 重送 |
| 422 `I0001` | 不行 | 同一把 key 用在不同的請求。確認真的要建立新的請求再換 key |
| 500 `F0001` | 看情況 | 先看 `message`，見下方 |
| 504、逾時、連線中斷 | **先查再說** | 請求可能已經成功，見下方 |

## 付款結果不明時，不要再扣一次

> 不要用新 key 試探結果
>
> 8 支端點支援 [`Idempotency-Key`](../api/index.md#idempotency-key)。先保存每次操作專屬的 key，只有同一商家、端點與請求才能沿用。24 小時後視為新請求。沒帶 key 就沒有防重送保護。結果不明時一律先查證。

### 409 C026

回應是：

```json
{ "code": "C026", "data": {}, "message": "PAYMENT_STATUS_UNKNOWN", "retryable": false }
```

扣款可能已經發生，只是結果還沒確定。交易會停在 `charging`：

1.  停止自動重扣，不要換 key 或新建訂單。原 key 在保留期內可能回 409 `I0002` 或 `I0003`。
2.  稍後用[訂單編號查詢](../api/list-order-transactions.md)確認交易狀態。
3.  一段時間後仍是 `charging`，請帶交易編號聯絡應援。

### 504、逾時、連線中斷

即使連線逾時，後端仍可能在處理請求，甚至已經成功。

1.  依原交易、[訂單編號](../api/list-order-transactions.md)或[定期定額編號](../api/get-subscription.md)回查。退款要核對原交易的 `status` 和 `refundAmount`。
2.  已成功或處理中就不要重送。暫時查不到也不能認定失敗，稍後補查。久未確定時請聯絡應援。
3.  確認原操作未執行且可重試時，在保留期內沿用原 key 與相同請求。結帳或綁卡已建立但回應沒存到，5 分鐘後同 key 仍可能重建。綁卡無法用訂單編號回查，請聯絡應援。

### 500 F0001

| `message` | 原因 | 怎麼做 |
| --- | --- | --- |
| `Invalid date` | 查詢列表的 `start`、`end` 格式錯誤，或只帶一個 | 修正參數 |
| `Current charged amount too low` | 退款時，網域尚未撥款的金額低於 200 元 | 聯絡應援 |
| JSON 解析錯誤 | body 不是合法的 JSON | 修正 body |
| 其他（正式環境固定是 `SYSTEM_ERROR`，不帶 `detail`） | 系統錯誤 | 查詢類可以稍後重試；建立交易、退款類請先查詢再決定 |

## 欄位驗證錯誤

-   驗證失敗回 400 `V0001`，`message` 會列出所有不符合的規則，例如 `must have required property 'productDetails'; must be >= 1`。
-   `message` 不一定有欄位名稱，請對照 API 參考的欄位表逐一檢查。
-   分頁標記無效回 400 `V0001`（`INVALID_PAGE_TOKEN`），請用上一頁回傳的原值。
-   規格裡沒有的欄位可能被忽略或被拒絕。欄位名稱拼錯時，常見的現象是「送了但沒效果」或「必填欄位缺少」。

## 常見錯誤

| message | 原因 |
| --- | --- |
| `must have required property 'productDetails'` | 沒帶商品明細。所有建立交易的 API 都要帶 |
| `PRODUCT_AMOUNT_NOT_MATCH` | 品項「數量 × 單價」的合計不等於 `amount` |
| `USER_NAME_AND_EMAIL_REQUIRED` | 網域有開通電子發票，但沒帶 `userName` 或 `userEmail` |
| `INVALID_PARAMS` | `merchantId` 和 token 的網域不同；或查詢的交易不屬於你的網域 |
| `PAYMENT_SERVICE_NOT_ACTIVATE` | 網域的金流服務還沒開通 |
| `LINE_PAY_NOT_ACTIVE` | 帶了 `linePay`，但 LINE Pay 還沒開通 |
| `START_DATE_MUST_GREATER_THAN_TODAY` | `startDate` 早於今天（用 token 建立定期定額時，今天也不行） |
| `must match format "uri"` | `successUrl` 或 `failureUrl` 不是完整網址，少了 `https://` |

## 回報問題時

請提供：網域名稱、環境（測試或正式）、呼叫時間、端點、交易編號或 `orderId`，以及 HTTP 狀態與錯誤代碼。**先移除 token、密鑰、換卡連結與個資。**
