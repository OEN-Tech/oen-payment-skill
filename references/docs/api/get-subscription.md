---
title: "查詢定期定額明細"
url: "https://developer.oen.tw/api/get-subscription/"
---

> 來源：https://developer.oen.tw/api/get-subscription/（自動產生，請勿手動修改）

# 查詢定期定額明細

GET `/subscriptions/:subscriptionHid`

-   正式環境：`https://payment-api.oen.tw/subscriptions/:subscriptionHid`
-   測試環境：`https://payment-api.testing.oen.tw/subscriptions/:subscriptionHid`

查詢一筆 Payment API 定期定額的狀態、期數與下次扣款時間。

Header 帶 `Authorization: Bearer <token>` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### 路徑參數

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `subscriptionHid` | `string` | 必填 | `S` 開頭的定期定額編號，或定期定額的內部 id。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。

終端機視窗

```bash
curl --include -X GET "https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}"
```

```js
const res = await fetch("https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78", {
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
$ch = curl_init('https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78');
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
    "https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78",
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
| `200` | 回傳 [Subscription 物件](objects/subscription.md) |
| `400` | 找不到，或不屬於你的網域（`V0001`） |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "id": "S20260928EF56GH78",
    "status": "ongoing",
    "period": 1,
    "numberOfPeriods": 12,
    "paymentInterval": 1,
    "startedAt": "2026-09-28T02:44:35.592Z",
    "endedAt": "2027-08-28T02:44:35.592Z",
    "nextChargeAt": "2026-10-28T01:00:00.000Z",
    "createdAt": "2026-09-28T02:44:35.592Z",
    "amount": 299,
    "userName": "王小明",
    "orderId": "SUB20260928001"
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | 找不到定期定額，或不屬於你的網域 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

狀態說明見 [Subscription 物件](objects/subscription.md)。
