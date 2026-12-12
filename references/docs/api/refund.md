---
title: "退款"
url: "https://developer.oen.tw/api/refund/"
---

> 來源：https://developer.oen.tw/api/refund/（自動產生，請勿手動修改）

# 退款

POST `/refunds/:transactionHid`

-   正式環境：`https://payment-api.oen.tw/refunds/:transactionHid`
-   測試環境：`https://payment-api.testing.oen.tw/refunds/:transactionHid`

為一筆交易退款。**每筆交易只能用 API 成功退款一次**，部分退款後剩下的金額不能再退，請一次決定好金額。信用卡、Apple Pay、LINE Pay 為即時退款。已付款的超商代碼與 ATM 請先確認商家設定與收款通路，不能只看 `cvs` 或 `atm`。PAYUNi（`R0002`）與藍新（`R0003`）由商家處理。通路不明請聯絡應援，不要試送退款。尚未繳費的超商代碼可取消。結果未明時請保留原 key，先查詢退款狀態與金額，不要另送一筆。

Header 帶 `Authorization: Bearer <token>` 與 `Content-Type: application/json` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### 路徑參數

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `transactionHid` | `string` | 必填 | `P` 開頭的交易編號（17 字元）。不接受 27 字元的內部 id。 |

### Header

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `Idempotency-Key` | `string` | 選填 | 每筆操作產生並保存不同的 key，範例值不可共用。限同一商家、端點與請求，24 小時內沿用原 key 可回放已保存的回應。逾期或未帶 key 就沒有這層保護。結果未明時先查證，見 [Idempotency-Key](index.md#idempotency-key)。 限制：1 到 255 個 ASCII 可見字元，不含空白。建議用訂單編號加上用途與次數 範例：`A20260928001-1` |

### Body 欄位

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `merchantId` | `string` | 必填 | 你的網域名稱。例如應援頁是 `https://ming.oen.tw`，就填 `ming`。必須與 token 所屬的網域相同，不同會回 400 `V0001`。 範例：`ming` |
| `amount` | `integer` | 選填 | 退款金額。不帶就是全額退款。 限制：1 以上，不能大於原交易金額 |
| `reason` | `string` | 選填 | 退款原因。 |
| `productDetails` | `array` | 條件必填 | 原交易有開立電子發票時必填，用來開立折讓。查詢的 `invoice` 為 `null` 時仍須核對原開票狀況。品項合計必須等於退款金額。欄位同建立交易時的 `productDetails`。 |
| `productDetails[].productionCode` | `string` | 必填 | 商品代碼 |
| `productDetails[].description` | `string` | 必填 | 商品名稱。第一個品項的名稱也會當成交易的商品描述 |
| `productDetails[].quantity` | `integer` | 必填 | 數量 限制：1 以上的整數 |
| `productDetails[].unit` | `string` | 必填 | 單位，例如「個」「份」 |
| `productDetails[].unitPrice` | `integer` | 必填 | 單價（新台幣元） |
| `remitInfo` | `object` | 條件必填 | 退款匯款帳戶。僅限已繳費且確認由應援匯款的超商代碼或 ATM 交易，此時六個欄位都必填。其他通路請勿收集。 |
| `remitInfo.bankCode` | `string` | 必填 | 銀行代碼 |
| `remitInfo.bankName` | `string` | 必填 | 銀行名稱 |
| `remitInfo.branchCode` | `string` | 必填 | 分行代碼 |
| `remitInfo.branchName` | `string` | 必填 | 分行名稱 |
| `remitInfo.account` | `string` | 必填 | 帳號 限制：8 到 14 字元 |
| `remitInfo.accountName` | `string` | 必填 | 戶名 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。本次測試的 `OEN_IDEMPOTENCY_KEY` 只供這次操作使用。正式串接請從資料庫讀取各操作的[防重送金鑰](index.md#idempotency-key)。

終端機視窗

```bash
# 請讀取這次操作已保存的 key，不同操作請分別產生。
curl --include -X POST "https://payment-api.testing.oen.tw/refunds/P20260928AB12CD34" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
  "merchantId": "ming",
  "amount": 600,
  "reason": "消費者取消一包",
  "productDetails": [
    {
      "productionCode": "SKU-001",
      "description": "手沖咖啡豆 200g",
      "quantity": 1,
      "unit": "包",
      "unitPrice": 600
    }
  ]
}'
```

```js
// 請讀取這次操作已保存的 key，不同操作請分別產生。
const key = process.env.OEN_IDEMPOTENCY_KEY;
if (!key) throw new Error("缺少這次操作的 key");
const res = await fetch("https://payment-api.testing.oen.tw/refunds/P20260928AB12CD34", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
    "Idempotency-Key": key,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    "merchantId": "ming",
    "amount": 600,
    "reason": "消費者取消一包",
    "productDetails": [
      {
        "productionCode": "SKU-001",
        "description": "手沖咖啡豆 200g",
        "quantity": 1,
        "unit": "包",
        "unitPrice": 600
      }
    ]
  }),
});

const result = await res.json().catch(() => null);
if (!res.ok || result?.code !== "S0000") {
  throw new Error(`HTTP ${res.status} ${result?.code ?? ""}`.trim());
}
```

```php
<?php
// 請讀取這次操作已保存的 key，不同操作請分別產生。
$key = getenv('OEN_IDEMPOTENCY_KEY');
if ($key === false || $key === '') throw new RuntimeException('缺少這次操作的 key');
$ch = curl_init('https://payment-api.testing.oen.tw/refunds/P20260928AB12CD34');
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => 'POST',
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('OEN_API_TOKEN'),
        'Idempotency-Key: ' . $key,
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'merchantId' => 'ming',
        'amount' => 600,
        'reason' => '消費者取消一包',
        'productDetails' => [
            [
                'productionCode' => 'SKU-001',
                'description' => '手沖咖啡豆 200g',
                'quantity' => 1,
                'unit' => '包',
                'unitPrice' => 600,
            ],
        ],
    ]),
]);

$body = curl_exec($ch);
if ($body === false) throw new RuntimeException('連線失敗，請查證結果');
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$result = json_decode($body, true);
if ($status !== 200 || ($result['code'] ?? '') !== 'S0000') {
    throw new RuntimeException(trim("HTTP $status " . ($result['code'] ?? '')));
}
```

```python
import os
import requests

# 請讀取這次操作已保存的 key，不同操作請分別產生。
key = os.environ["OEN_IDEMPOTENCY_KEY"]
if not key:
    raise ValueError("缺少這次操作的 key")
res = requests.request(
    "POST",
    "https://payment-api.testing.oen.tw/refunds/P20260928AB12CD34",
    headers={"Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}", "Idempotency-Key": key},
    json={
        "merchantId": "ming",
        "amount": 600,
        "reason": "消費者取消一包",
        "productDetails": [
            {
                "productionCode": "SKU-001",
                "description": "手沖咖啡豆 200g",
                "quantity": 1,
                "unit": "包",
                "unitPrice": 600,
            },
        ],
    },
    allow_redirects=False,
    timeout=30,
)

try:
    result = res.json()
except ValueError:
    raise RuntimeError(f"HTTP {res.status_code}") from None
if res.status_code != 200 or result.get("code") != "S0000":
    raise RuntimeError(f"HTTP {res.status_code} {result.get('code', '')}".strip())
```

## 回應

| HTTP | 說明 |
| --- | --- |
| `200` | 退款已受理。回傳更新後的 [Transaction 物件](objects/transaction.md)，另加 `success: true` |
| `400` | 參數錯誤、交易狀態不能退款，或收單機構退款失敗 |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `409` | 原請求處理中（`I0002`）、結果待查（`I0003`）或請款尚未完成（`M0003`） |
| `422` | 同一把 key 的請求內容不同（`I0001`），先核對原始請求 |
| `500` | 系統錯誤，或網域待撥款金額不足（見下方錯誤表） |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "success": true,
    "id": "P20260928AB12CD34",
    "transactionId": "2HhndgEquCbDzC5OyVxWSGZmd2l",
    "action": "onetime",
    "amount": 1200,
    "paymentMethod": "card",
    "status": "refunded",
    "orderId": "A20260928001",
    "createdAt": "2026-09-28T02:40:25.502Z",
    "paidAt": "2026-09-28T02:41:03.118Z",
    "refundAmount": 600,
    "refundedAt": "2026-09-28T03:00:00.000Z",
    "authCode": "831000"
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | 找不到交易或不屬於你的網域；金額錯誤（`INVALID_REFUND_AMOUNT`）或超過原金額（`REFUND_AMOUNT_EXCEED_CHARGE_AMOUNT`）；缺少折讓品項（`PRODUCT_DETAILS_REQUIRED`、`PRODUCT_AMOUNT_NOT_MATCH`）；缺少退款帳戶（`REMITTANCE_INFO_REQUIRED`） |
| `V0002` | 400 | 交易狀態不能退款，例如尚未付款、已經退過款 |
| `R0001` | 400 | 退款未成功確認，結果可能仍不明。先查詢交易狀態與退款金額，無法判定時請聯絡應援，不要直接重試 |
| `R0002` | 400 | 已繳費的 PAYUNi ATM／超商交易，請商家至 PAYUNi 後台辦理退款 |
| `R0003` | 400 | 已繳費的藍新 ATM／超商交易，請商家至藍新後台辦理或自行退款 |
| `M0003` | 409 | 請款仍在處理，請稍後回查原交易再決定是否退款 |
| `F0001` | 500 | 訊息為 `Current charged amount too low`：你的網域尚未撥款的已收款淨額低於 200 元，暫時無法退款，請聯絡應援。其他訊息為系統錯誤 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |
| `I0001` | 422 | 同一把 Idempotency-Key 用在不同的請求 |
| `I0002` | 409 | 同一把 Idempotency-Key 的第一次請求還在處理 |
| `I0003` | 409 | 原請求已開始處理，結果不明。請停止重送並回查。回應帶 `detail.resourceId` |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

各付款方式的退款規則見[退款](../developers/refunds.md)。
