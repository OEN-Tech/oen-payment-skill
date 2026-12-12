---
title: "查詢交易列表"
url: "https://developer.oen.tw/api/list-transactions/"
---

> 來源：https://developer.oen.tw/api/list-transactions/（自動產生，請勿手動修改）

# 查詢交易列表

GET `/transactions`

-   正式環境：`https://payment-api.oen.tw/transactions`
-   測試環境：`https://payment-api.testing.oen.tw/transactions`

依建立時間由新到舊列出交易，每頁 50 筆。**列出的是網域的所有款項**，除了 API 建立的交易，也包含商店訂單、捐款等其他收款，以及撥款後退款產生的負數調整款項。只要 API 交易時，請用 `orderId` 比對，或改用[用訂單編號查詢](list-order-transactions.md)。

Header 帶 `Authorization: Bearer <token>` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### 查詢參數

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `start` | `string` | 選填 | 起始日期，以台北時間的當天 00:00 起算。可以寫 `2026-09-01`，或 Unix 毫秒時間戳。 限制：要和 `end` 一起帶；只帶一個會回 500 `F0001`（`Invalid date`） |
| `end` | `string` | 選填 | 結束日期，算到台北時間的當天 23:59:59。 |
| `page` | `string` | 選填 | 下一頁的分頁標記。把上一頁回應的 `page` 原封不動帶入。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。

終端機視窗

```bash
curl --include -X GET "https://payment-api.testing.oen.tw/transactions?start=2026-09-01&end=2026-09-28" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}"
```

```js
const res = await fetch("https://payment-api.testing.oen.tw/transactions?start=2026-09-01&end=2026-09-28", {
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
$ch = curl_init('https://payment-api.testing.oen.tw/transactions?start=2026-09-01&end=2026-09-28');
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
    "https://payment-api.testing.oen.tw/transactions?start=2026-09-01&end=2026-09-28",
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
| `200` | 回傳交易列表與下一頁代碼 |
| `400` | 分頁標記無效（`V0001`） |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `500` | 日期格式或系統錯誤（`F0001`） |

### 回應欄位

| 欄位 | 型別 | 出現 | 說明 |
| --- | --- | --- | --- |
| `transactions` | `array<Transaction>` | 一定有 | [Transaction 物件](objects/transaction.md)的陣列，不含 `productDetails` |
| `page` | `string \| null` | 一定有 | 下一頁的分頁標記；沒有下一頁時是 `null` |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "transactions": [
      {
        "id": "P20260928AB12CD34",
        "transactionId": "2HhndgEquCbDzC5OyVxWSGZmd2l",
        "action": "onetime",
        "amount": 1200,
        "paymentMethod": "card",
        "status": "charged",
        "orderId": "A20260928001",
        "createdAt": "2026-09-28T02:40:25.502Z",
        "paidAt": "2026-09-28T02:41:03.118Z",
        "refundAmount": 0,
        "invoice": {
          "invoiceNumber": "ZZ00001234",
          "invoiceStatus": "issued",
          "invoiceDate": "2026-09-28T02:41:30.000Z",
          "randomNumber": "0000"
        }
      }
    ],
    "page": "eyJMaW1pdCI6NTAsIkxhc3RFdmFsdWF0ZWRLZXkiOnt9fQ=="
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | `page` 分頁標記無效（`INVALID_PAGE_TOKEN`）。請使用同一商家與查詢條件下取得的下一頁標記 |
| `F0001` | 500 | `start`、`end` 只帶一個或格式錯誤 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

對帳做法見[查詢與對帳](../developers/querying.md)。
