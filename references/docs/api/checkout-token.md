---
title: "建立綁卡頁"
url: "https://developer.oen.tw/api/checkout-token/"
---

> 來源：https://developer.oen.tw/api/checkout-token/（自動產生，請勿手動修改）

# 建立綁卡頁

POST `/checkout-token`

-   正式環境：`https://payment-api.oen.tw/checkout-token`
-   測試環境：`https://payment-api.testing.oen.tw/checkout-token`

建立綁卡頁，回傳 `id`。把消費者導到 `https://{merchantId}.oen.tw/checkout/subscription/create/{id}` 完成 3D 驗證並綁卡。**綁卡頁 10 分鐘內有效。token 只會透過付款通知（`purpose` 為 `token`）送給你**，導回網址不帶 token，也沒有查詢 API。

Header 帶 `Authorization: Bearer <token>` 與 `Content-Type: application/json` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### Header

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `Idempotency-Key` | `string` | 選填 | 每筆操作產生並保存不同的 key，範例值不可共用。限同一商家、端點與請求，24 小時內沿用原 key 可回放已保存的回應。若建單後未保存回應，超過 5 分鐘再送仍可能重建。先依原訂單查證。綁卡沒有訂單回查，請核對綁卡通知，結果不明時聯絡應援。見 [Idempotency-Key](index.md#idempotency-key)。 限制：1 到 255 個 ASCII 可見字元，不含空白。建議用訂單編號加上用途與次數 範例：`A20260928001-1` |

### Body 欄位

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `merchantId` | `string` | 必填 | 你的網域名稱。例如應援頁是 `https://ming.oen.tw`，就填 `ming`。必須與 token 所屬的網域相同，不同會回 400 `V0001`。 範例：`ming` |
| `successUrl` | `string (uri) \| null` | 必填 | 綁卡成功後導回的網址。**不帶 token**。 限制：公開串接請用 `https://` 或 `http://` 開頭、有主機名稱的完整網址，不能有空白或控制字元。未核准的 scheme（例如 `javascript:`、`myapp://`）回 400 `V0001`。可以是 `null`，但欄位一定要有 |
| `failureUrl` | `string (uri) \| null` | 必填 | 綁卡失敗或逾時後導回的網址，會加上 `payment_error`。 限制：同 `successUrl`。建議不要自帶 `?` 參數與 `#` 片段 |
| `customId` | `string` | 選填 | 你自訂的資料，會出現在 token 通知裡，方便你對應是哪一位會員。 |
| `note` | `string` | 選填 | 備註。 |
| `payerEmail` | `string (email)` | 選填 | 持卡人 Email。沒帶時消費者要在綁卡頁自行填寫。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。本次測試的 `OEN_IDEMPOTENCY_KEY` 只供這次操作使用。正式串接請從資料庫讀取各操作的[防重送金鑰](index.md#idempotency-key)。

終端機視窗

```bash
# 請讀取這次操作已保存的 key，不同操作請分別產生。
curl --include -X POST "https://payment-api.testing.oen.tw/checkout-token" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
  "merchantId": "ming",
  "successUrl": "https://shop.example.com/cards/added?member=M001",
  "failureUrl": "https://shop.example.com/cards/failed/M001",
  "customId": "M001",
  "payerEmail": "ming@example.com"
}'
```

```js
// 請讀取這次操作已保存的 key，不同操作請分別產生。
const key = process.env.OEN_IDEMPOTENCY_KEY;
if (!key) throw new Error("缺少這次操作的 key");
const res = await fetch("https://payment-api.testing.oen.tw/checkout-token", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
    "Idempotency-Key": key,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    "merchantId": "ming",
    "successUrl": "https://shop.example.com/cards/added?member=M001",
    "failureUrl": "https://shop.example.com/cards/failed/M001",
    "customId": "M001",
    "payerEmail": "ming@example.com"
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
$ch = curl_init('https://payment-api.testing.oen.tw/checkout-token');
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
        'successUrl' => 'https://shop.example.com/cards/added?member=M001',
        'failureUrl' => 'https://shop.example.com/cards/failed/M001',
        'customId' => 'M001',
        'payerEmail' => 'ming@example.com',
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
    "https://payment-api.testing.oen.tw/checkout-token",
    headers={"Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}", "Idempotency-Key": key},
    json={
        "merchantId": "ming",
        "successUrl": "https://shop.example.com/cards/added?member=M001",
        "failureUrl": "https://shop.example.com/cards/failed/M001",
        "customId": "M001",
        "payerEmail": "ming@example.com",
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
| `200` | 建立成功 |
| `400` | 參數錯誤或金流未開通 |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `409` | 原請求仍在處理（`I0002`），稍後用原 key 確認 |
| `422` | 同一把 key 的請求內容不同（`I0001`），先核對原始請求 |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應欄位

| 欄位 | 型別 | 出現 | 說明 |
| --- | --- | --- | --- |
| `id` | `string` | 一定有 | 綁卡請求的 id。組綁卡頁網址用，也會出現在 token 通知的 `id` |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "id": "2HhngP9sVb3mK1xYdQe7Wc0RtUi"
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | 欄位不符規則；`successUrl`／`failureUrl` 不是 `https://`、`http://` 網址 |
| `V0002` | 400 | 網域的金流服務尚未開通 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |
| `I0001` | 422 | 同一把 Idempotency-Key 用在不同的請求 |
| `I0002` | 409 | 同一把 Idempotency-Key 的第一次請求還在處理 |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

完整流程見[存卡與後續扣款](../developers/saved-cards.md)。
