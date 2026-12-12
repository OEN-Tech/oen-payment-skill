---
title: "查詢商店定期購訂單列表"
url: "https://developer.oen.tw/api/list-subscriptions/"
---

> 來源：https://developer.oen.tw/api/list-subscriptions/（自動產生，請勿手動修改）

# 查詢商店定期購訂單列表

GET `/subscriptions`

-   正式環境：`https://payment-api.oen.tw/subscriptions`
-   測試環境：`https://payment-api.testing.oen.tw/subscriptions`

**列出的是應援商店的「定期購」訂單**，不是用 Payment API 建立的定期定額。只有在應援商店販售訂閱制商品的商家才需要。Payment API 定期定額請用[查詢定期定額明細](get-subscription.md)。依建立時間由新到舊，每頁最多 50 筆；用 `status` 篩選時，一頁可能少於 50 筆但仍有下一頁；有沒有下一頁只看 `page` 是不是 `null`，不要看這一頁有幾筆。

Header 帶 `Authorization: Bearer <token>` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### 查詢參數

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `status` | `string` | 選填 | 用逗號分隔的狀態。不帶就是全部。 可用值：`ongoing`、`cancelled`、`done`、`error`、`retryScheduled` 範例：`ongoing,retryScheduled` |
| `page` | `string` | 選填 | 下一頁的分頁標記。把上一頁回應的 `page` 原封不動帶入。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。

終端機視窗

```bash
curl --include -X GET "https://payment-api.testing.oen.tw/subscriptions?status=ongoing" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}"
```

```js
const res = await fetch("https://payment-api.testing.oen.tw/subscriptions?status=ongoing", {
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
$ch = curl_init('https://payment-api.testing.oen.tw/subscriptions?status=ongoing');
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
    "https://payment-api.testing.oen.tw/subscriptions?status=ongoing",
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
| `200` | 回傳定期購訂單列表與下一頁代碼 |
| `400` | 分頁標記無效（`V0001`） |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應欄位

| 欄位 | 型別 | 出現 | 說明 |
| --- | --- | --- | --- |
| `subscriptions` | `array` | 一定有 | 定期購訂單 |
| `subscriptions[].id` | `string` | 一定有 | 訂單的內部 id |
| `subscriptions[].status` | `string` | 一定有 | `ongoing` 進行中、`retryScheduled` 待重扣、`error` 扣款失敗、`cancelled` 已取消、`done` 已完成 |
| `subscriptions[].items` | `array` | 一定有 | 訂購的商品 |
| `subscriptions[].totalAmount` | `number` | 可能沒有 | 每期金額 |
| `subscriptions[].period` | `integer` | 可能沒有 | 已扣期數 |
| `subscriptions[].numberOfPeriods` | `integer` | 可能沒有 | 總期數 |
| `subscriptions[].lastChargedAt` | `string \| null` | 可能沒有 | 最近一次扣款時間（台北時間，帶 `+08:00`） |
| `subscriptions[].user` | `object` | 一定有 | 訂購人 |
| `subscriptions[].user.name` | `string \| null` | 可能沒有 | 姓名 |
| `subscriptions[].user.email` | `string` | 一定有 | 電子信箱，沒有時是空字串 |
| `subscriptions[].createdAt` | `string` | 一定有 | 建立時間 |
| `subscriptions[].cancelledAt` | `string \| null` | 可能沒有 | 取消時間 |
| `subscriptions[].endedAt` | `string \| null` | 可能沒有 | 結束時間（台北時間，帶 `+08:00`） |
| `page` | `string \| null` | 一定有 | 下一頁的分頁標記；沒有下一頁時是 `null` |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "subscriptions": [],
    "page": null
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | `page` 分頁標記無效（`INVALID_PAGE_TOKEN`）。請使用同一商家與查詢條件下取得的下一頁標記 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

Payment API 建立的定期定額請用[查詢定期定額明細](get-subscription.md)。
