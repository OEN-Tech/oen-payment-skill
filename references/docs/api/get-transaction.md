---
title: "查詢交易明細"
url: "https://developer.oen.tw/api/get-transaction/"
---

> 來源：https://developer.oen.tw/api/get-transaction/（自動產生，請勿手動修改）

# 查詢交易明細

GET `/transactions/:id`

-   正式環境：`https://payment-api.oen.tw/transactions/:id`
-   測試環境：`https://payment-api.testing.oen.tw/transactions/:id`

查詢一筆交易的最新狀態。收到付款通知後，請用這支回查確認結果再出貨。**請用 27 字元的 `id` 查詢**；用 `P` 開頭的交易編號也查得到，但回應不會有 `productDetails` 與 `numberOfPeriods`。

Header 帶 `Authorization: Bearer <token>` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### 路徑參數

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `id` | `string` | 必填 | 交易的內部 id（建立交易時回傳的 `id`，或付款通知裡的 `id`），也可以是 `P` 開頭的交易編號。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。

終端機視窗

```bash
curl --include -X GET "https://payment-api.testing.oen.tw/transactions/2HhndgEquCbDzC5OyVxWSGZmd2l" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}"
```

```js
const res = await fetch("https://payment-api.testing.oen.tw/transactions/2HhndgEquCbDzC5OyVxWSGZmd2l", {
  method: "GET",
  headers: {
    Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
  },
});

const result = await res.json().catch(() => null);
if (!res.ok || result?.code !== "S0000") {
  throw new Error(`HTTP ${res.status} ${result?.code ?? ""}`.trim());
}
```

```php
<?php
$ch = curl_init('https://payment-api.testing.oen.tw/transactions/2HhndgEquCbDzC5OyVxWSGZmd2l');
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => 'GET',
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('OEN_API_TOKEN'),
    ],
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

res = requests.request(
    "GET",
    "https://payment-api.testing.oen.tw/transactions/2HhndgEquCbDzC5OyVxWSGZmd2l",
    headers={"Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}"},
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
| `200` | 回傳 [Transaction 物件](objects/transaction.md) |
| `400` | 找不到交易，或交易不屬於你的網域（`V0001`） |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "id": "P20260928AB12CD34",
    "transactionId": "2HhndgEquCbDzC5OyVxWSGZmd2l",
    "action": "onetime",
    "amount": 1200,
    "paymentMethod": "card",
    "paymentInfo": {
      "method": "card",
      "cardNum": "424242******4242",
      "cardName": "WANG XIAO MING",
      "cardType": "Visa",
      "cardIssuerCountry": "TW"
    },
    "status": "charged",
    "userName": "王小明",
    "userEmail": "ming@example.com",
    "orderId": "A20260928001",
    "createdAt": "2026-09-28T02:40:25.502Z",
    "paidAt": "2026-09-28T02:41:03.118Z",
    "refundAmount": 0,
    "authCode": "831000",
    "customId": "cart-8812",
    "use3d": false,
    "invoice": {
      "invoiceNumber": "ZZ00001234",
      "invoiceStatus": "issued",
      "invoiceDate": "2026-09-28T02:41:30.000Z",
      "randomNumber": "0000"
    },
    "productDetails": [
      {
        "productionCode": "SKU-001",
        "description": "手沖咖啡豆 200g",
        "quantity": 2,
        "unit": "包",
        "unitPrice": 600
      }
    ]
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | 找不到交易，或交易不屬於你的網域 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

收到付款通知後怎麼回查，見[付款通知](../developers/webhooks.md)。欄位說明見 [Transaction 物件](objects/transaction.md)。
