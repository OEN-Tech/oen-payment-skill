---
title: "用 token 建立定期定額"
url: "https://developer.oen.tw/api/token-subscriptions/"
---

> 來源：https://developer.oen.tw/api/token-subscriptions/（自動產生，請勿手動修改）

# 用 token 建立定期定額

POST `/token/subscriptions`

-   正式環境：`https://payment-api.oen.tw/token/subscriptions`
-   測試環境：`https://payment-api.testing.oen.tw/token/subscriptions`

用綁卡取得的 token 建立定期定額。不帶 `startDate` 時當下扣第一期，結果以回應為準（第一期不送付款通知，之後每期會送）；帶未來日期時只建立排程，到期才扣款。結果未明時先查訂閱與訂單，保留原 key，切勿另建訂閱重扣。

Header 帶 `Authorization: Bearer <token>` 與 `Content-Type: application/json` 。token 的取得方式見[驗證與 token](../developers/authentication.md)。

## 請求

### Header

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `Idempotency-Key` | `string` | 選填 | 每筆操作產生並保存不同的 key，範例值不可共用。限同一商家、端點與請求，24 小時內沿用原 key 可回放已保存的回應。逾期或未帶 key 就沒有這層保護。結果未明時先查證，見 [Idempotency-Key](index.md#idempotency-key)。 限制：1 到 255 個 ASCII 可見字元，不含空白。建議用訂單編號加上用途與次數 範例：`A20260928001-1` |

### Body 欄位

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `merchantId` | `string` | 必填 | 你的網域名稱。例如應援頁是 `https://ming.oen.tw`，就填 `ming`。必須與 token 所屬的網域相同，不同會回 400 `V0001`。 範例：`ming` |
| `amount` | `integer` | 必填 | 每期金額（新台幣元）。必須等於 `productDetails` 的合計。 限制：1 以上的整數 範例：`1200` |
| `currency` | `string` | 選填 | 幣別，只能是 `TWD`。 可用值：`TWD` 預設：`TWD` |
| `token` | `string` | 必填 | 綁卡通知裡的 `token`。僅限後端取用，請勿使用 API token 或傳送真實卡號。 |
| `numberOfPeriods` | `integer` | 選填 | 總期數。不帶就是不限期，直到取消。 限制：2 以上 |
| `paymentInterval` | `integer` | 選填 | 每幾個月扣款一次。 限制：1 到 12 預設：`1` |
| `startDate` | `string` | 選填 | 首期扣款日（台北日期）。不帶就立即扣第一期。 限制：`yyyy/MM/dd`；**必須晚於今天**，最晚 12 個月內 |
| `orderId` | `string` | 必填 | 你的訂單編號。之後可以用[用訂單編號查詢](list-order-transactions.md)找到這筆訂單的所有交易。 限制：不檢查重複。同一個 `orderId` 可以建立多筆交易 範例：`A20260928001` |
| `productDetails` | `array` | 必填 | 商品明細，用來開立電子發票與顯示在 CRM。**所有品項「數量 × 單價」的合計必須等於 `amount`**，否則回 400 `V0001`（`PRODUCT_AMOUNT_NOT_MATCH`）。 |
| `productDetails[].productionCode` | `string` | 必填 | 商品代碼 |
| `productDetails[].description` | `string` | 必填 | 商品名稱。第一個品項的名稱也會當成交易的商品描述 |
| `productDetails[].quantity` | `integer` | 必填 | 數量 限制：1 以上的整數 |
| `productDetails[].unit` | `string` | 必填 | 單位，例如「個」「份」 |
| `productDetails[].unitPrice` | `integer` | 必填 | 單價（新台幣元） |
| `userId` | `string` | 選填 | 你系統裡的會員編號。 |
| `userName` | `string` | 條件必填 | 消費者姓名。網域有開通電子發票時必填。 |
| `userEmail` | `string (email) \| null` | 條件必填 | 消費者 Email。網域有開通電子發票時必填，發票通知會寄到這裡。 |
| `userPhone` | `string` | 選填 | 消費者手機號碼。網域設定為手機必填時，必須是有效的電話號碼。 |
| `invoiceInfo` | `object` | 選填 | 電子發票資訊。網域有開通電子發票時才有作用；沒帶時開立雲端發票。 |
| `invoiceInfo.invoiceType` | `string` | 必填 | `cloud`：雲端發票；`company`：公司戶（打統編） 可用值：`cloud`、`company` |
| `invoiceInfo.carrierType` | `string` | 雲端發票必填 | 載具類型：`3J0002` 手機條碼、`CQ0001` 自然人憑證、空字串為會員載具 可用值：`3J0002`、`CQ0001`、 |
| `invoiceInfo.carrierId` | `string` | 選填 | 載具號碼。手機條碼格式為 `/` 加 7 碼，會即時向財政部驗證；自然人憑證為 2 個英文字母加 14 碼數字 |
| `invoiceInfo.buyerIdentifier` | `string` | 公司戶必填 | 買受人統一編號，8 碼，會檢查檢查碼 |
| `invoiceInfo.buyerName` | `string` | 選填 | 買受人名稱 |
| `invoiceInfo.email` | `string (email) \| null` | 選填 | 發票通知 Email |
| `note` | `string` | 選填 | 備註。 |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。本次測試的 `OEN_IDEMPOTENCY_KEY` 只供這次操作使用。正式串接請從資料庫讀取各操作的[防重送金鑰](index.md#idempotency-key)。

終端機視窗

```bash
# 請讀取這次操作已保存的 key，不同操作請分別產生。
curl --include -X POST "https://payment-api.testing.oen.tw/token/subscriptions" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
  "merchantId": "ming",
  "amount": 299,
  "token": "2HhnhWm8Qe0sPz4LbXv9KdYt1Ra",
  "numberOfPeriods": 12,
  "paymentInterval": 1,
  "orderId": "SUB20260928003",
  "userName": "王小明",
  "userEmail": "ming@example.com",
  "productDetails": [
    {
      "productionCode": "PLAN-M",
      "description": "月費會員",
      "quantity": 1,
      "unit": "月",
      "unitPrice": 299
    }
  ]
}'
```

```js
// 請讀取這次操作已保存的 key，不同操作請分別產生。
const key = process.env.OEN_IDEMPOTENCY_KEY;
if (!key) throw new Error("缺少這次操作的 key");
const res = await fetch("https://payment-api.testing.oen.tw/token/subscriptions", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
    "Idempotency-Key": key,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    "merchantId": "ming",
    "amount": 299,
    "token": "2HhnhWm8Qe0sPz4LbXv9KdYt1Ra",
    "numberOfPeriods": 12,
    "paymentInterval": 1,
    "orderId": "SUB20260928003",
    "userName": "王小明",
    "userEmail": "ming@example.com",
    "productDetails": [
      {
        "productionCode": "PLAN-M",
        "description": "月費會員",
        "quantity": 1,
        "unit": "月",
        "unitPrice": 299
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
$ch = curl_init('https://payment-api.testing.oen.tw/token/subscriptions');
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
        'amount' => 299,
        'token' => '2HhnhWm8Qe0sPz4LbXv9KdYt1Ra',
        'numberOfPeriods' => 12,
        'paymentInterval' => 1,
        'orderId' => 'SUB20260928003',
        'userName' => '王小明',
        'userEmail' => 'ming@example.com',
        'productDetails' => [
            [
                'productionCode' => 'PLAN-M',
                'description' => '月費會員',
                'quantity' => 1,
                'unit' => '月',
                'unitPrice' => 299,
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
    "https://payment-api.testing.oen.tw/token/subscriptions",
    headers={"Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}", "Idempotency-Key": key},
    json={
        "merchantId": "ming",
        "amount": 299,
        "token": "2HhnhWm8Qe0sPz4LbXv9KdYt1Ra",
        "numberOfPeriods": 12,
        "paymentInterval": 1,
        "orderId": "SUB20260928003",
        "userName": "王小明",
        "userEmail": "ming@example.com",
        "productDetails": [
            {
                "productionCode": "PLAN-M",
                "description": "月費會員",
                "quantity": 1,
                "unit": "月",
                "unitPrice": 299,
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
| `200` | 建立成功 |
| `400` | 第一期扣款失敗（`T0001`～`T0005`）或參數錯誤 |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `409` | 原請求處理中（`I0002`），或結果未明（`C026`、`I0003`）。結果未明時停止重扣，回查交易或訂閱 |
| `422` | 同一把 key 的請求內容不同（`I0001`），先核對原始請求 |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應欄位

| 欄位 | 型別 | 出現 | 說明 |
| --- | --- | --- | --- |
| `subscriptionId` | `string` | 一定有 | 定期定額編號（`S` 開頭） |
| `transactionId` | `string` | 可能沒有 | 第一期交易編號（`P` 開頭）。帶未來 `startDate` 時沒有 |
| `authCode` | `string` | 可能沒有 | 第一期的授權碼。帶未來 `startDate` 時沒有 |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "subscriptionId": "S20260928MN34OP56",
    "transactionId": "P20260928QR78ST90",
    "authCode": "831000"
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `T0011` | 400 | 此商家不支援這類續扣，請先確認資格或改用單次付款。重送或換卡無法解決 |
| `K0001` | 400 | 個人身分商家的交易金額超過風控門檻 |
| `T0001` | 400 | 第一期扣款失敗。先查詢訂單與訂閱狀態 |
| `T0002` | 400 | 安全碼錯誤 |
| `T0003` | 400 | 卡片過期 |
| `T0004` | 400 | 額度不足 |
| `T0005` | 400 | 發卡銀行拒絕授權 |
| `V0003` | 400 | 單筆金額超過商家額度 |
| `V0001` | 400 | 欄位不符規則；首期日不存在（`INVALID_START_DATE`）、不晚於今天（`START_DATE_MUST_GREATER_THAN_TODAY`）或超過 12 個月 |
| `V0002` | 400 | 網域的金流服務尚未開通 |
| `T0009` | 400 | 網域的信用卡設定還不能做免 3D 扣款（缺少特店代號）。定期定額不會建立，請聯絡應援 |
| `T0010` | 400 | 要當下扣第一期，但同一個 token 短時間內被明確拒絕太多次。定期定額不會建立 |
| `C026` | 409 | 第一期付款結果不明 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |
| `I0001` | 422 | 同一把 Idempotency-Key 用在不同的請求 |
| `I0002` | 409 | 同一把 Idempotency-Key 的第一次請求還在處理 |
| `I0003` | 409 | 原請求已開始處理，結果不明。請停止重送並回查。回應帶 `detail.resourceId` |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

見[存卡與後續扣款](../developers/saved-cards.md)與[定期定額](../developers/subscriptions.md)。
