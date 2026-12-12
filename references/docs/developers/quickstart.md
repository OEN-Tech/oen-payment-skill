---
title: "快速開始"
url: "https://developer.oen.tw/developers/quickstart/"
---

> 來源：https://developer.oen.tw/developers/quickstart/（自動產生，請勿手動修改）

# 快速開始

這一頁帶你在測試環境走完一筆單次付款：建立結帳 → 消費者付款 → 收到付款通知 → 回查確認。

## 先在本機試跑

若你安裝的 [Payment Skill](https://developer.oen.tw/ai/skill/) 2.0 版本含 `examples/payment-starter`，先在 Skill 根目錄用 Node.js 22.18 以上執行下列指令。安裝相依套件後，測試與示範都在本機執行，不用金鑰，也不會送出交易。

終端機視窗

```bash
cd examples/payment-starter
npm ci --ignore-scripts
npm test
npm run demo
```

確認單次付款與訂閱首期各履約一次，退款後只剩已付的訂閱首期有效。準備串接測試站時，請依範例的 README 設定 `OEN_MODE=testing`、測試憑證及其他環境變數。Express 或 Next.js 擇一啟動，只對外轉送 `/webhook`。建立測試結帳並付款後，執行 `npm run cli -- worker` 和 `npm run cli -- status`，漏通知時執行 `npm run cli -- reconcile`。

若沒有該資料夾，可依[安裝與更新說明](https://developer.oen.tw/ai/skill/#%E5%AE%89%E8%A3%9D)檢查版本，或直接照下面步驟實作。

## 開始前

-   **網域名稱**：例如應援頁是 `ming.oen.tw`，網域名稱就是 `ming`。以下範例都用 `ming`，請換成你的。
-   **測試環境的 token**：在測試環境 CRM（`https://{網域名稱}.testing.oen.tw/crm`）的「總設定」→「開發者」→「應援金流設定」產生。還沒有測試環境帳號請商家聯絡應援。詳見[交給工程師串接前的準備](https://developer.oen.tw/merchant/api-access/)。
-   **能接收 HTTPS 的網址**：付款通知會送到這裡。在測試 CRM 填入可從網際網路連到的 HTTPS 443「交易資料回傳網址位置」。本機開發可用 tunnel，只公開接收通知的路徑。請先[產生簽章密鑰](webhooks.md#%E7%94%A2%E7%94%9F%E7%B0%BD%E7%AB%A0%E5%AF%86%E9%91%B0)並設定接收端。

> 注意
>
> API 只能從你的伺服器呼叫。token 就像密碼，請放在伺服器的環境變數，不要放進前端程式或版本控制。

## 1. 設定 token

用伺服器的密鑰管理服務注入測試用 `OEN_API_TOKEN`、`OEN_PAYMENT_WEBHOOK_SECRET`，將 `OEN_MERCHANT_ID` 設成你的測試網域名稱。不要把金鑰寫入指令歷史或貼給 AI。

## 2. 建立結帳

在消費者按下「付款」時，由你的伺服器呼叫 `POST /checkout`。先由後端讀取訂單，核算金額，產生並保存本次操作專屬的 [`Idempotency-Key`](../api/index.md#idempotency-key)。

-   `productDetails` **必填**，各品項「數量 × 單價」的合計必須等於 `amount`。網域開通代開電子發票時也要帶 `userName` 與 `userEmail`。
-   回應不會給結帳頁網址，要用 `data.id` 自己組：`https://{網域名稱}.testing.oen.tw/checkout/{id}`（正式環境沒有 `.testing`）。
-   結帳頁從建立起 **5 分鐘內**有效。重播建單回應不會延長付款連結的效期。
-   逾時先用[訂單編號查詢](../api/list-order-transactions.md)，不要直接重建。同一請求沿用原 key，若已建單但回應沒保存，5 分鐘後用同 key 重送仍可能多建一筆。

以下是**單次請求片段**。cURL 要替換網域、訂單與導回網址，`OEN_IDEMPOTENCY_KEY` 只供這一次測試。執行一次後，用 `--include` 顯示的回應標頭確認 `Idempotency-Replayed`。先保存 `data.id` 與 `data.transactionHid`。只有首次送出、標頭明確為 `false` 且距離送出未滿 5 分鐘，才導向結帳頁。標頭為 `true`、缺少、無法辨認或已逾時，都請先回查，勿直接導轉或再建一筆。

其他語言請先實作以下訂單函式。回傳 `null` 或 `None` 時顯示訂單查證頁，不要自動重送。

-   `claimCheckoutOnce` 用資料庫條件寫入，把訂單的這次操作標成已送出、待查證，只有首次取得執行權才回傳真值。連線失敗、識別碼缺漏或程序中斷時，保留待查證紀錄，交給定期工作補查。
-   `saveOenTransaction` 保存兩個識別碼，若和舊紀錄衝突就停止並交由人工確認。
-   `reconcileCheckout` 優先依已保存的 `id` [查交易](../api/get-transaction.md)，沒有識別碼時依[原訂單查所有交易](../api/list-order-transactions.md)。核對訂單、交易和金額，結果未明就安排補查，不直接重建。Python 範例採用對應的底線命名。

終端機視窗

```bash
curl --include -X POST "https://payment-api.testing.oen.tw/checkout" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
    "merchantId": "ming",
    "amount": 1200,
    "orderId": "A20260928001",
    "successUrl": "https://shop.example.com/payment/success?order=A20260928001",
    "failureUrl": "https://shop.example.com/payment/failure/A20260928001",
    "productDetails": [
      { "productionCode": "SKU-001", "description": "手沖咖啡豆 200g", "quantity": 2, "unit": "包", "unitPrice": 600 }
    ]
  }'
```

```js
const API = "https://payment-api.testing.oen.tw";
const CHECKOUT_HOST = `https://${process.env.OEN_MERCHANT_ID}.testing.oen.tw`;

export async function createCheckout(order) {
  if (!order.checkoutKey) throw new Error("請先保存本次結帳的 key");
  if (!await claimCheckoutOnce(order.id, order.checkoutKey)) {
    await reconcileCheckout(order.id);
    return null;
  }
  const started = performance.now();
  const res = await fetch(`${API}/checkout`, {
    redirect: "error",
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OEN_API_TOKEN}`,
      "Content-Type": "application/json",
      "Idempotency-Key": order.checkoutKey,
    },
    body: JSON.stringify({
      merchantId: process.env.OEN_MERCHANT_ID,
      amount: order.total, // 必須等於下面品項的合計
      orderId: order.id,
      successUrl: `https://shop.example.com/payment/success?order=${order.id}`,
      failureUrl: `https://shop.example.com/payment/failure/${order.id}`,
      productDetails: order.items.map((item) => ({
        productionCode: item.sku,
        description: item.name,
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: item.price,
      })),
    }),
  });

  const result = await res.json().catch(() => null);
  if (res.status !== 200 || result?.code !== "S0000") {
    throw new Error(`HTTP ${res.status} ${result?.code ?? ""}`);
  }

  const { id, transactionHid } = result.data ?? {};
  if (id && transactionHid) await saveOenTransaction(order.id, id, transactionHid);
  if (!id || !transactionHid || res.headers.get("Idempotency-Replayed") !== "false" ||
      performance.now() - started >= 300_000) {
    await reconcileCheckout(order.id);
    return null;
  }
  return `${CHECKOUT_HOST}/checkout/${result.data.id}`;
}
```

```php
<?php
function createCheckout(array $order): ?string
{
    if (empty($order['checkoutKey'])) throw new RuntimeException('請先保存本次結帳的 key');
    if (!claimCheckoutOnce($order['id'], $order['checkoutKey'])) {
        reconcileCheckout($order['id']);
        return null;
    }
    $started = hrtime(true);
    $replayed = [];
    $merchantId = getenv('OEN_MERCHANT_ID');
    $ch = curl_init('https://payment-api.testing.oen.tw/checkout');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADERFUNCTION => static function ($ch, $line) use (&$replayed) {
            if (stripos($line, 'Idempotency-Replayed:') === 0) {
                $replayed[] = trim(explode(':', $line, 2)[1]);
            }
            return strlen($line);
        },
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . getenv('OEN_API_TOKEN'),
            'Content-Type: application/json',
            'Idempotency-Key: ' . $order['checkoutKey'],
        ],
        CURLOPT_POSTFIELDS => json_encode([
            'merchantId' => $merchantId,
            'amount' => $order['total'], // 必須等於品項合計
            'orderId' => $order['id'],
            'successUrl' => 'https://shop.example.com/payment/success?order=' . $order['id'],
            'failureUrl' => 'https://shop.example.com/payment/failure/' . $order['id'],
            'productDetails' => array_map(fn ($item) => [
                'productionCode' => $item['sku'],
                'description' => $item['name'],
                'quantity' => $item['quantity'],
                'unit' => $item['unit'],
                'unitPrice' => $item['price'],
            ], $order['items']),
        ]),
    ]);

    $body = curl_exec($ch);
    if ($body === false) throw new RuntimeException('連線失敗，請補查原訂單');
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $result = json_decode($body, true);
    if ($status !== 200 || ($result['code'] ?? '') !== 'S0000') {
        throw new RuntimeException("HTTP $status " . ($result['code'] ?? ''));
    }

    $id = $result['data']['id'] ?? null;
    $hid = $result['data']['transactionHid'] ?? null;
    if ($id && $hid) saveOenTransaction($order['id'], $id, $hid);
    if (!$id || !$hid || $replayed !== ['false'] || hrtime(true) - $started >= 300_000_000_000) {
        reconcileCheckout($order['id']);
        return null;
    }
    return "https://{$merchantId}.testing.oen.tw/checkout/{$result['data']['id']}";
}

$url = createCheckout($order);
if ($url !== null) header('Location: ' . $url);
```

```python
import os
import time
from typing import Optional
import requests

API = "https://payment-api.testing.oen.tw"
MERCHANT_ID = os.environ["OEN_MERCHANT_ID"]

def create_checkout(order: dict) -> Optional[str]:
    if not order.get("checkoutKey"):
        raise ValueError("請先保存本次結帳的 key")
    if not claim_checkout_once(order["id"], order["checkoutKey"]):
        reconcile_checkout(order["id"])
        return None
    started = time.monotonic()
    res = requests.post(
        f"{API}/checkout",
        headers={
            "Authorization": f"Bearer {os.environ['OEN_API_TOKEN']}",
            "Idempotency-Key": order["checkoutKey"],
        },
        allow_redirects=False,
        json={
            "merchantId": MERCHANT_ID,
            "amount": order["total"],  # 必須等於品項合計
            "orderId": order["id"],
            "successUrl": f"https://shop.example.com/payment/success?order={order['id']}",
            "failureUrl": f"https://shop.example.com/payment/failure/{order['id']}",
            "productDetails": [
                {
                    "productionCode": item["sku"],
                    "description": item["name"],
                    "quantity": item["quantity"],
                    "unit": item["unit"],
                    "unitPrice": item["price"],
                }
                for item in order["items"]
            ],
        },
        timeout=30,
    )
    try:
        result = res.json()
    except ValueError:
        raise RuntimeError(f"HTTP {res.status_code}") from None
    if res.status_code != 200 or result.get("code") != "S0000":
        raise RuntimeError(f"HTTP {res.status_code} {result.get('code', '')}")

    data = result.get("data") or {}
    tid, hid = data.get("id"), data.get("transactionHid")
    if tid and hid:
        save_oen_transaction(order["id"], tid, hid)
    if (not tid or not hid or res.headers.get("Idempotency-Replayed") != "false"
            or time.monotonic() - started >= 300):
        reconcile_checkout(order["id"])
        return None
    return f"https://{MERCHANT_ID}.testing.oen.tw/checkout/{result['data']['id']}"
```

回應：

```json
{
  "code": "S0000",
  "data": { "id": "2HhndgEquCbDzC5OyVxWSGZmd2l", "transactionHid": "P20260928AB12CD34" },
  "message": ""
}
```

-   `id`：組結帳頁網址，也是之後付款通知與回查用的 id。
-   `transactionHid`：`P` 開頭的交易編號，退款與 CRM 搜尋用這個。

## 3. 把消費者導到結帳頁

確認是新建且仍有效的結帳頁後，才把消費者導到 `https://ming.testing.oen.tw/checkout/2HhndgEquCbDzC5OyVxWSGZmd2l`。消費者付款後：

-   成功時回到 `successUrl`，**應援不會附加參數**，所以範例把訂單編號放在自己的網址裡。
-   一般失敗時回到 `failureUrl`，可能加上 `payment_error`，例如 `?payment_error=T0004`。`T0001`、`V0002` 也可能表示交易已處理或處理中，先查原訂單，確認不會再收款且消費者確實要重付，才建立新交易。

> 不要只靠導回來判斷付款成功
>
> 消費者可能付完款就關掉視窗，永遠不會回到你的頁面；`successUrl` 也可以被任何人直接打開。**出貨一律以付款通知與回查結果為準。**

## 4. 接收付款通知並回查

1.  已產生密鑰就用原始 body 和時間戳驗證 `OenPay-Signature`。缺簽或不符請拒收。未啟用時不可信任通知，請優先啟用，並以回查結果為準。
2.  從驗證過的 body 重算事件 ID。把事件及待處理工作可靠保存，成功後才回 HTTP 2xx，寫入失敗回 503。每次限 10 秒，最多投遞 3 次。見[驗證簽章與防重複範例](webhooks.md#%E9%A9%97%E8%AD%89%E7%B0%BD%E7%AB%A0)。
3.  背景工作依 `purpose` 分別處理。單次付款的 `charge` 用 `id` [回查交易](../api/get-transaction.md)。其他通知請看[付款通知](webhooks.md)。
4.  同一筆訂單的履約與通知各有唯一紀錄。定期[補查漏掉的通知](querying.md)，也走相同流程。

只查詢測試交易時，可把下列 ID 換成建立結帳時保存的 `data.id`。

終端機視窗

```bash
curl --include "https://payment-api.testing.oen.tw/transactions/2HhndgEquCbDzC5OyVxWSGZmd2l" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試 token}"
```

以下示意單次付款的背景工作。請自行實作資料庫、查詢與重試排程。處理失敗時要保留工作，重啟後才能繼續。

```js
async function handleCharge(event) {
  if (event.purpose !== "charge") return;
  const order = await findOrderByOenId(event.id);
  if (!order || event.merchantId !== order.merchantId) throw new Error("待核對訂單");
  const txn = await getTransaction(event.id); // 只接受 HTTP 200 且 code 為 S0000 的 data
  if (txn.transactionId !== event.id || txn.id !== order.transactionHid ||
      txn.orderId !== order.id || txn.amount !== order.total) {
    throw new Error("交易與訂單不符，請人工核對");
  }
  if (txn.status === "charged" || txn.status === "claimed") {
    // 在同一個資料庫交易中更新訂單，並以訂單編號建立唯一的履約工作
    await markPaidAndEnqueueOnce(order.id, txn);
  } else if (txn.status === "charging" || txn.status === "initiated") {
    await scheduleRecheck(order.id); // 不把已付款狀態改回待付款
  } else {
    await reconcileAttempt(order.id, txn); // 記錄這次付款嘗試，不自動重扣
  }
}
```

## 5. 付款測試

打開結帳頁，用測試卡付款，確認：

-   你的伺服器收到並保存付款通知，回查的 `status` 是 `charged` 或 `claimed`。
-   測試訂單只更新一次，重播同一事件、晚到的 `charging` 與補查都不會重複履約。
-   在 CRM「金流管理」→「金流列表」看得到這筆交易（類型是「現金購買」）。

> 測試卡號
>
> 卡號填 `4242 4242 4242 4242`，到期日填未來的月份，安全碼任意 3 碼，持卡人姓名填英文的名與姓（例如 `Test User`）。要測 3D 驗證或付款失敗，見[測試卡號](test-cards.md)。

測試環境的其他注意事項見[環境與測試](environments.md)。

## 接下來

-   [單次付款](one-time.md)：付款方式、發票、結帳頁逾時與重新付款。
-   [付款通知](webhooks.md)：重送規則、同一筆的多則通知、沒收到通知時怎麼補。
-   [錯誤處理](errors.md)：哪些錯誤可以重試，付款結果不明時怎麼辦。
-   上線前走一遍[上線檢查清單](go-live.md)，並申請[固定 IP 白名單](ip-allowlist.md)。
