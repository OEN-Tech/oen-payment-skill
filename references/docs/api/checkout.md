---
title: "建立單次付款"
url: "https://developer.oen.tw/api/checkout/"
---

> 來源：https://developer.oen.tw/api/checkout/（自動產生，請勿手動修改）

# 建立單次付款

POST `/checkout`

-   正式環境：`https://payment-api.oen.tw/checkout`
-   測試環境：`https://payment-api.testing.oen.tw/checkout`

建立一筆單次付款，回傳交易的 `id` 與 `transactionHid`。把消費者導到 `https://{merchantId}.oen.tw/checkout/{id}`（測試環境是 `{merchantId}.testing.oen.tw`）付款。**結帳頁從呼叫這支 API 起 5 分鐘內有效**，請在消費者按下付款時才建立。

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
| `amount` | `integer` | 必填 | 金額（新台幣元）。必須等於 `productDetails` 各品項「數量 × 單價」的合計。 限制：1 以上的整數 範例：`1200` |
| `currency` | `string` | 選填 | 幣別。目前只支援新台幣。 可用值：`TWD` 預設：`TWD` |
| `orderId` | `string` | 必填 | 你的訂單編號。之後可以用[用訂單編號查詢](list-order-transactions.md)找到這筆訂單的所有交易。 限制：不檢查重複。同一個 `orderId` 可以建立多筆交易 範例：`A20260928001` |
| `successUrl` | `string (uri) \| null` | 必填 | 付款成功後把消費者導回的網址。**導回時不帶任何參數**，請在網址裡放自己的訂單編號，例如 `https://shop.example.com/thanks?order=A001`。導回不代表付款成功，請以付款通知或查詢結果為準。 限制：公開串接請用 `https://` 或 `http://` 開頭、有主機名稱的完整網址，不能有空白或控制字元。未核准的 scheme（例如 `javascript:`、`myapp://`）回 400 `V0001`。可以是 `null`，但欄位一定要有 |
| `failureUrl` | `string (uri) \| null` | 必填 | 付款失敗或逾時後導回的網址，會加上 `payment_error` 參數，可能的值見[錯誤碼一覽](error-codes.md#結帳頁導回的-payment_error)。 限制：同 `successUrl`。建議不要自帶 `?` 參數與 `#` 片段 |
| `productDetails` | `array` | 必填 | 商品明細，用來開立電子發票與顯示在 CRM。**所有品項「數量 × 單價」的合計必須等於 `amount`**，否則回 400 `V0001`（`PRODUCT_AMOUNT_NOT_MATCH`）。 |
| `productDetails[].productionCode` | `string` | 必填 | 商品代碼 |
| `productDetails[].description` | `string` | 必填 | 商品名稱。第一個品項的名稱也會當成交易的商品描述 |
| `productDetails[].quantity` | `integer` | 必填 | 數量 限制：1 以上的整數 |
| `productDetails[].unit` | `string` | 必填 | 單位，例如「個」「份」 |
| `productDetails[].unitPrice` | `integer` | 必填 | 單價（新台幣元） |
| `allowedPaymentMethods` | `array<string>` | 選填 | 結帳頁可以選的付款方式。預設會自動加入信用卡，這裡是「加開」其他方式：`['cvs']` 會顯示信用卡與超商。沒帶就只有信用卡。結帳頁只顯示網域已開通的方式。帶 `strictPaymentMethods: true` 時只顯示清單裡的方式。Apple Pay 不用指定，清單有信用卡且條件符合時自動出現。詳見[付款方式](../developers/payment-methods.md)。 可用值：`card`、`cvs`、`linePay`、`atm` 範例：`["cvs"]` |
| `strictPaymentMethods` | `boolean` | 選填 | `true` 時結帳頁只顯示 `allowedPaymentMethods` 裡的方式，不會自動加上信用卡。建立時會檢查清單不是空的、每個方式都已開通、至少一個方式接受這個金額、幣別是 `TWD`，不符合回 `V0004`～`V0007`。 預設：`false` |
| `userId` | `string` | 選填 | 你系統裡的會員編號。 |
| `userName` | `string` | 條件必填 | 消費者姓名。網域有開通電子發票時必填。 |
| `userEmail` | `string (email) \| null` | 條件必填 | 消費者 Email。網域有開通電子發票時必填，發票通知會寄到這裡。 |
| `invoiceInfo` | `object` | 選填 | 電子發票資訊。網域有開通電子發票時才有作用；沒帶時開立雲端發票。 |
| `invoiceInfo.invoiceType` | `string` | 必填 | `cloud`：雲端發票；`company`：公司戶（打統編） 可用值：`cloud`、`company` |
| `invoiceInfo.carrierType` | `string` | 雲端發票必填 | 載具類型：`3J0002` 手機條碼、`CQ0001` 自然人憑證、空字串為會員載具 可用值：`3J0002`、`CQ0001`、 |
| `invoiceInfo.carrierId` | `string` | 選填 | 載具號碼。手機條碼格式為 `/` 加 7 碼，會即時向財政部驗證；自然人憑證為 2 個英文字母加 14 碼數字 |
| `invoiceInfo.buyerIdentifier` | `string` | 公司戶必填 | 買受人統一編號，8 碼，會檢查檢查碼 |
| `invoiceInfo.buyerName` | `string` | 選填 | 買受人名稱 |
| `invoiceInfo.email` | `string (email) \| null` | 選填 | 發票通知 Email |
| `customId` | `string` | 選填 | 你自訂的資料，會原樣出現在付款通知與查詢結果中。 |
| `note` | `string` | 選填 | 備註。 |
| `use3d` | `boolean` | 選填 | 是否走 3D 驗證。網域被設定為一律 3D 時會強制開啟。 預設：`false` |
| `expectedPayoutDate` | `string` | 選填 | 期望撥款日期（台北日期），會顯示在 CRM 金流明細。 限制：`yyyy/MM/dd` |

### 請求範例

以下是測試環境的單次請求片段。請在後端設定 `OEN_API_TOKEN`，替換範例資料。請同時檢查 HTTP 狀態與回應代碼，結果不明時[先查證](../developers/errors.md)。本次測試的 `OEN_IDEMPOTENCY_KEY` 只供這次操作使用。正式串接請從資料庫讀取各操作的[防重送金鑰](index.md#idempotency-key)。

終端機視窗

```bash
# 請讀取這次操作已保存的 key，不同操作請分別產生。
curl --include -X POST "https://payment-api.testing.oen.tw/checkout" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試環境 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
  "merchantId": "ming",
  "amount": 1200,
  "currency": "TWD",
  "orderId": "A20260928001",
  "successUrl": "https://shop.example.com/payment/success?order=A20260928001",
  "failureUrl": "https://shop.example.com/payment/failure/A20260928001",
  "userName": "王小明",
  "userEmail": "ming@example.com",
  "productDetails": [
    {
      "productionCode": "SKU-001",
      "description": "手沖咖啡豆 200g",
      "quantity": 2,
      "unit": "包",
      "unitPrice": 600
    }
  ],
  "allowedPaymentMethods": [
    "cvs"
  ],
  "customId": "cart-8812"
}'
```

```js
// 請讀取這次操作已保存的 key，不同操作請分別產生。
const key = process.env.OEN_IDEMPOTENCY_KEY;
if (!key) throw new Error("缺少這次操作的 key");
const res = await fetch("https://payment-api.testing.oen.tw/checkout", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
    "Idempotency-Key": key,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    "merchantId": "ming",
    "amount": 1200,
    "currency": "TWD",
    "orderId": "A20260928001",
    "successUrl": "https://shop.example.com/payment/success?order=A20260928001",
    "failureUrl": "https://shop.example.com/payment/failure/A20260928001",
    "userName": "王小明",
    "userEmail": "ming@example.com",
    "productDetails": [
      {
        "productionCode": "SKU-001",
        "description": "手沖咖啡豆 200g",
        "quantity": 2,
        "unit": "包",
        "unitPrice": 600
      }
    ],
    "allowedPaymentMethods": [
      "cvs"
    ],
    "customId": "cart-8812"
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
$ch = curl_init('https://payment-api.testing.oen.tw/checkout');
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
        'amount' => 1200,
        'currency' => 'TWD',
        'orderId' => 'A20260928001',
        'successUrl' => 'https://shop.example.com/payment/success?order=A20260928001',
        'failureUrl' => 'https://shop.example.com/payment/failure/A20260928001',
        'userName' => '王小明',
        'userEmail' => 'ming@example.com',
        'productDetails' => [
            [
                'productionCode' => 'SKU-001',
                'description' => '手沖咖啡豆 200g',
                'quantity' => 2,
                'unit' => '包',
                'unitPrice' => 600,
            ],
        ],
        'allowedPaymentMethods' => [
            'cvs',
        ],
        'customId' => 'cart-8812',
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
    "https://payment-api.testing.oen.tw/checkout",
    headers={"Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}", "Idempotency-Key": key},
    json={
        "merchantId": "ming",
        "amount": 1200,
        "currency": "TWD",
        "orderId": "A20260928001",
        "successUrl": "https://shop.example.com/payment/success?order=A20260928001",
        "failureUrl": "https://shop.example.com/payment/failure/A20260928001",
        "userName": "王小明",
        "userEmail": "ming@example.com",
        "productDetails": [
            {
                "productionCode": "SKU-001",
                "description": "手沖咖啡豆 200g",
                "quantity": 2,
                "unit": "包",
                "unitPrice": 600,
            },
        ],
        "allowedPaymentMethods": [
            "cvs",
        ],
        "customId": "cart-8812",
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
| `200` | 建立成功。`data.id` 用來組結帳頁網址，`data.transactionHid` 用來退款與對帳 |
| `400` | 參數錯誤、金流未開通或風控拒絕，見下方錯誤表 |
| `401` | API token 錯誤（`A0001`）或到期、超過輪替重疊期（`A0002`） |
| `403` | 正式環境的 IP 未開通，只有 `message`，沒有 `code`。見[固定 IP 白名單](../developers/ip-allowlist.md) |
| `409` | 原請求仍在處理（`I0002`），稍後用原 key 確認 |
| `422` | 同一把 key 的請求內容不同（`I0001`），先核對原始請求 |
| `500` | 系統錯誤（`F0001`）。如有扣款或退款疑慮，先查詢結果 |

### 回應欄位

| 欄位 | 型別 | 出現 | 說明 |
| --- | --- | --- | --- |
| `id` | `string` | 一定有 | 交易的內部 id（27 字元），組結帳頁網址用，也是付款通知裡的 `id` |
| `transactionHid` | `string` | 一定有 | 交易編號，`P` 開頭共 17 字元。退款要用這個 |

### 回應範例

```json
{
  "code": "S0000",
  "data": {
    "id": "2HhndgEquCbDzC5OyVxWSGZmd2l",
    "transactionHid": "P20260928AB12CD34"
  },
  "message": ""
}
```

## 可能的錯誤

| 錯誤碼 | HTTP | 什麼時候會發生 |
| --- | --- | --- |
| `V0001` | 400 | 欄位不符規則；`successUrl`／`failureUrl` 不是 `https://`、`http://` 網址；`merchantId` 與 token 不符；品項合計不等於金額（`PRODUCT_AMOUNT_NOT_MATCH`）；開通電子發票但缺姓名或 Email（`USER_NAME_AND_EMAIL_REQUIRED`）；發票資訊錯誤；指定 `linePay` 但 LINE Pay 未開通（`LINE_PAY_NOT_ACTIVE`） |
| `V0002` | 400 | 網域的金流服務尚未開通（`PAYMENT_SERVICE_NOT_ACTIVATE`） |
| `V0004` | 400 | `strictPaymentMethods: true` 但 `allowedPaymentMethods` 沒帶或是空陣列 |
| `V0005` | 400 | `strictPaymentMethods: true`，清單裡有網域未開通或不支援的方式（`CARD_NOT_ACTIVE`、`CVS_NOT_ACTIVE`、`ATM_NOT_ACTIVE`、`ATM_PROVIDER_NOT_SUPPORTED`、`ATM_SMART_ATM_NOT_SUPPORTED`、`LINE_PAY_NOT_ACTIVE`） |
| `V0006` | 400 | `strictPaymentMethods: true`，清單裡沒有任何方式接受這個金額（`CVS_AMOUNT_OUT_OF_RANGE`、`ATM_AMOUNT_OUT_OF_RANGE`） |
| `V0007` | 400 | `strictPaymentMethods: true` 但幣別不是 `TWD`（`CURRENCY_NOT_SUPPORTED`） |
| `K0001` | 400 | 個人身分商家的交易金額超過風控門檻 |
| `A0001` | 401 | token 錯誤 |
| `A0002` | 401 | token 已過期，或重新產生後超過保留期限的舊 token |
| `I0001` | 422 | 同一把 Idempotency-Key 用在不同的請求 |
| `I0002` | 409 | 同一把 Idempotency-Key 的第一次請求還在處理 |
| `F0001` | 500 | 系統錯誤，或 body 不是合法的 JSON |

完整清單與處理方式見[錯誤碼一覽](error-codes.md)。

## 相關說明

流程與注意事項見[單次付款](../developers/one-time.md)。付款方式的組合見[付款方式](../developers/payment-methods.md)。
