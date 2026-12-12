---
title: "取消定期定額"
url: "https://developer.oen.tw/api/cancel-subscription/"
---

> 來源：https://developer.oen.tw/api/cancel-subscription/（自動產生，請勿手動修改）

# 取消定期定額

PUT `/subscriptions/:subscriptionHid`

-   正式環境：`https://payment-api.oen.tw/subscriptions/:subscriptionHid`
-   測試環境：`https://payment-api.testing.oen.tw/subscriptions/:subscriptionHid`

取消一筆 Payment API 定期定額，之後不會再扣款。只能取消進行中、已排程、扣款失敗待重扣的定期定額。**請一定要送 body**，至少帶 `merchantId`。若結果未明，先查詢這筆訂閱是否已取消。

Header 帶 `Authorization: Bearer <token>` 與 `Content-Type: application/json` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### 路徑參數

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `subscriptionHid` | `string` | 必填 | `S` 開頭的定期定額編號（17 字元）。不接受內部 id。 |

### Header

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `Idempotency-Key` | `string` | 選填 | 每筆操作產生並保存不同的 key，範例值不可共用。限同一商家、端點與請求，24 小時內沿用原 key 可回放已保存的回應。逾期或未帶 key 就沒有這層保護。結果未明時先查證，見 [Idempotency-Key](index.md#idempotency-key)。 限制：1 到 255 個 ASCII 可見字元，不含空白。建議用訂單編號加上用途與次數 範例：`A20260928001-1` |

### Body 欄位

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `merchantId` | `string` | 必填 | 你的網域名稱。例如應援頁是 `https://ming.oen.tw`，就填 `ming`。必須與 token 所屬的網域相同，不同會回 400 `V0001`。 範例：`ming` |
| `reason` | `string` | 選填 | 取消原因。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。本次測試的 `OEN_IDEMPOTENCY_KEY` 只供這次操作使用。正式串接請從資料庫讀取各操作的[防重送金鑰](index.md#idempotency-key)。

終端機視窗

```bash
# 請讀取這次操作已保存的 key，不同操作請分別產生。
curl --include -X PUT "https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
  "merchantId": "ming",
  "reason": "會員申請取消"
}'
```

```js
// 請讀取這次操作已保存的 key，不同操作請分別產生。
const key = process.env.OEN_IDEMPOTENCY_KEY;
if (!key) throw new Error("缺少這次操作的 key");
const res = await fetch("https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78", {
  method: "PUT",
  headers: {
    Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
    "Idempotency-Key": key,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    "merchantId": "ming",
    "reason": "會員申請取消"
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
$ch = curl_init('https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78');
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => 'PUT',
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('OEN_API_TOKEN'),
        'Idempotency-Key: ' . $key,
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'merchantId' => 'ming',
        'reason' => '會員申請取消',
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
    "PUT",
    "https://payment-api.testing.oen.tw/subscriptions/S20260928EF56GH78",
    headers={"Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}", "Idempotency-Key": key},
    json={
        "merchantId": "ming",
        "reason": "會員申請取消",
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
| `200` | 取消成功，回傳更新後的定期定額 |
| `400` | 找不到，或目前狀態不能取消 |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `409` | 原請求仍在處理（`I0002`），稍後用原 key 確認 |
| `422` | 同一把 key 的請求內容不同（`I0001`），先核對原始請求 |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "id": "S20260928EF56GH78",
    "status": "cancelled",
    "period": 1,
    "paymentInterval": 1,
    "startedAt": "2026-09-28T02:31:46.640Z",
    "cancelledAt": "2026-09-28T02:35:00.000Z",
    "reason": "會員申請取消",
    "createdAt": "2026-09-28T02:31:46.640Z"
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | 沒帶 body、找不到定期定額、不屬於你的網域，或用了內部 id |
| `V0002` | 400 | 目前狀態不能取消（例如消費者還沒完成結帳、已取消、已完成、已停止），或取消當下剛好在扣款 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |
| `I0001` | 422 | 同一把 Idempotency-Key 用在不同的請求 |
| `I0002` | 409 | 同一把 Idempotency-Key 的第一次請求還在處理 |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

消費者提出取消時就應該取消，見[定期定額](../developers/subscriptions.md)。
