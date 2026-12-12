---
title: "付款通知（webhook）"
url: "https://developer.oen.tw/developers/webhooks/"
---

> 來源：https://developer.oen.tw/developers/webhooks/（自動產生，請勿手動修改）

# 付款通知（webhook）

交易進度、綁卡與發票等事件會以 `POST` 送到你的伺服器。先驗證並保存，再回 2xx。**付款與退款以回查的結果為準。**

## 設定網址

通知網址只能在 CRM 設定，API 請求沒有這個欄位：

-   位置：CRM「總設定」→「開發者」→「應援金流設定」→「交易資料回傳網址位置」。
-   必須是 `https://`、使用 443 port，而且可以從網際網路連到。內部網址、私有 IP 會被擋下。
-   測試環境與正式環境分別設定。
-   **沒有設定網址的期間，通知會直接略過**，之後補設也不會補送。

## 什麼時候會送

| 情境 | purpose | status |
| --- | --- | --- |
| 信用卡、Apple Pay 付款成功或失敗 | `charge` | `charged`、`claimed` 或 `failed` |
| 3D 驗證開始後 10 分鐘沒完成 | `charge` | `failed`（`message: 3DS_ABANDONED`） |
| 超商代碼、ATM 取號 | `charge` | `charging`（沒有 `success`） |
| 超商代碼、ATM 繳費完成 | `charge` | `charged` 或 `claimed` |
| 超商代碼、ATM 逾期未繳 | `charge` | `failed`（`message: PAYMENT_EXPIRED`） |
| LINE Pay 等待確認、確認結果 | `charge` | `charging`，之後是最終結果 |
| 定期定額每一期（含重扣） | `charge` | 同上，`action: subscription` |
| 綁卡頁完成或失敗 | `token` | — |
| 預約定期定額結帳完成或失敗 | `schedule_subscription` | — |
| 退款、定期定額取消、重扣排定或用完 | `refund`、`subscription_cancelled`、`subscription_retry` | 需請應援開啟 |
| API 交易的電子發票開立成功、作廢成功 | `invoice_issued`、`invoice_voided` | 需請應援開啟，見[電子發票號碼與狀態](invoices.md) |
| 消費者在換卡頁換卡成功 | `subscription_card_changed` | — |

**不會**送通知的情況：

-   消費者沒有付款就離開，交易停在 `initiated`。
-   [用 token 扣款](../api/token-transactions.md)、[用 token 建立定期定額](../api/token-subscriptions.md)當下扣的第一期。結果以 API 回應為準，若結果不明請查原訂單與訂閱，勿直接重建。
-   付款前的檢查就失敗（例如金額超出付款方式的範圍）。

每一種通知的欄位見[付款通知內容](../api/objects/webhook.md)。

## 送出規則

| 項目 | 規則 |
| --- | --- |
| 格式 | `POST`，`Content-Type: application/json` |
| 逾時 | 每次 10 秒 |
| 成功的條件 | 回應 HTTP 2xx。不看回應內容 |
| 轉址 | 不跟隨。回 3xx 會被當成失敗 |
| 次數 | **最多 3 次**，間隔約 2 秒、4 秒 |
| 3 次都失敗 | **不會再送**，也沒有後台重送功能 |
| 順序 | 不保證 |

> 3 次都失敗就不會再送
>
> 短暫的部署或當機，就可能漏掉通知。請一定要有下面的[補救機制](#%E6%B2%92%E6%94%B6%E5%88%B0%E9%80%9A%E7%9F%A5%E6%99%82)。

## 確認通知的真假

在 CRM 產生「付款通知簽章密鑰」後，每則付款通知都會帶 `OenPay-Signature` header，可以用它確認通知真的是應援送的、內容沒有被改過。還沒產生密鑰時，通知不帶簽章，任何人都可以偽造一則送到你的網址，**請一定要回查**。

### 產生簽章密鑰

1.  進入 CRM「總設定」→「開發者」→「應援金流設定」，找到「付款通知簽章密鑰」。
2.  按「產生簽章密鑰」。密鑰以 `pay_whsec_` 開頭，**只會顯示這一次**，請立刻存到伺服器的環境變數或密鑰管理服務。
3.  下一則通知起就會帶簽章。測試環境與正式環境的密鑰分開產生。

> 輪替後舊密鑰立即失效
>
> 按「輪替簽章密鑰」→「確認輪替」後，下一則通知起只用新密鑰簽章，舊密鑰馬上驗不過（和 Embed、Subscription API 的 24 小時新舊並存不同）。請在離峰時輪替並立刻更新伺服器；更新前送達的通知會驗證簽章失敗，3 次都失敗後不再補送，請用查詢 API 補對。

### 驗證簽章

`OenPay-Signature` 的格式是 `t=<unix 秒>,v1=<hex>`：

1.  取得還沒解析的原始 body。先 `JSON.parse` 再轉回字串可能改變內容，導致簽章不符。
2.  從 header 拆出 `t` 與 `v1`。
3.  用完整的 `pay_whsec_` 字串當 key，對 `{t}.{原始 body}` 計算 HMAC-SHA256，輸出十六進位，用固定時間比較函式和 `v1` 比對。
4.  建議拒收 `t` 和現在相差超過 5 分鐘的通知。
5.  驗證失敗回 4xx，不處理這則通知。

已啟用簽章時，缺少 `OenPay-Signature` 就直接拒收。接收端缺少密鑰時請停止處理並發出警示，勿自動降為未簽章模式。

以下是**驗證簽章的程式片段**，只適用已啟用簽章的接收端。`saveEventOnce` 或 `save_event_once` 要接上自己的資料庫或可靠佇列，未實作時會回 503。cURL 僅模擬通知，請用本機專用假密鑰。可執行的離線範例見[快速開始](quickstart.md#%E5%85%88%E5%9C%A8%E6%9C%AC%E6%A9%9F%E8%A9%A6%E8%B7%91)。

終端機視窗

```bash
# 在本機模擬一個帶簽章的通知，測試你的驗簽程式（測試資料，不是實際的通知）
BODY='{"purpose":"charge","action":"onetime","merchantId":"ming","orderId":"A20260928001","id":"2HhndgEquCbDzC5OyVxWSGZmd2l","transactionId":"2HhndgEquCbDzC5OyVxWSGZmd2l","transactionHid":"P20260928AB12CD34","status":"charged","success":true,"paymentMethod":"card","amount":1200,"currency":"twd","message":""}'
T=$(date +%s)
SIG=$(printf '%s.%s' "$T" "$BODY" | openssl dgst -sha256 -hmac "$OEN_PAYMENT_WEBHOOK_SECRET" | sed 's/^.* //')
EVENT_ID="evt_$(printf '%s' '["charge","ming","2HhndgEquCbDzC5OyVxWSGZmd2l","charged",true]' | openssl dgst -sha256 | sed 's/^.* //' | cut -c1-32)"

curl -X POST "http://localhost:3000/webhooks/oen" \
  -H "Content-Type: application/json" \
  -H "OenPay-Event-Id: $EVENT_ID" \
  -H "OenPay-Delivery-Attempt: 1" \
  -H "OenPay-Signature: t=$T,v1=$SIG" \
  -d "$BODY"
```

```js
import crypto from "node:crypto";
import express from "express";

const app = express();
const TOLERANCE_SECONDS = 300;
const SECRET = process.env.OEN_PAYMENT_WEBHOOK_SECRET;
// 沒有密鑰就不啟動：用空字串驗簽，任何人都能算出正確的簽章
if (!SECRET) throw new Error("OEN_PAYMENT_WEBHOOK_SECRET 未設定");

// OenPay-Signature: t=<unix 秒>,v1=<hex>，簽的是 `${t}.${原始 body}`
function verifySignature(rawBody, header, secret) {
  const parts = (header ?? "").split(",").map((p) => p.trim());
  const t = Number(parts.find((p) => p.startsWith("t="))?.slice(2));
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!Number.isFinite(t) || sigs.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - t) > TOLERANCE_SECONDS) return false;

  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  // 付款通知只會帶一個 v1=（輪替密鑰後舊密鑰立即失效）
  return sigs.some((sig) => {
    const received = Buffer.from(sig, "hex");
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
  });
}

// 事件 ID：evt_ ＋ sha256(JSON.stringify([purpose, merchantId, id, status, success])) 的前 32 個十六進位字元。
// 五個值依序取自已驗證 body 的 purpose、merchantId、id、status、success，缺少的欄位帶 null。
// OenPay-Event-Id header 不在簽章範圍內，一律用這裡重算的值防重複。
function eventIdFromBody(event) {
  const identity = JSON.stringify([
    event.purpose ?? null,
    event.merchantId ?? null,
    event.id ?? null,
    event.status ?? null,
    event.success ?? null,
  ]);
  return `evt_${crypto.createHash("sha256").update(identity, "utf8").digest("hex").slice(0, 32)}`;
}

// 請接上你的資料庫或可靠的工作佇列：以 eventId（由已驗證的 body 重算） 為唯一鍵保存事件，
// 已保存過也算成功；保存失敗要拋出錯誤。完成實作前請維持拋錯，不要回報成功。
async function saveEventOnce(eventId, event) {
  throw new Error("saveEventOnce 尚未實作");
}

// 驗簽要用原始 body，不要先 JSON.parse
app.post("/webhooks/oen", express.raw({ type: "application/json" }), async (req, res) => {
  const rawBody = req.body.toString("utf8");
  if (!verifySignature(rawBody, req.header("OenPay-Signature"), SECRET)) {
    return res.status(400).send("invalid signature");
  }
  const event = JSON.parse(rawBody);
  const eventId = eventIdFromBody(event);
  // header 的 OenPay-Event-Id 和重算的值不同，代表被竄改，拒收
  const headerEventId = req.header("OenPay-Event-Id");
  if (headerEventId && headerEventId !== eventId) {
    return res.status(400).send("event id mismatch");
  }
  try {
    await saveEventOnce(eventId, event); // 存好才回 200
  } catch {
    return res.sendStatus(503); // 存檔失敗，讓應援重試
  }
  res.sendStatus(200);
  // 回查交易、出貨、寄信等工作由背景程序處理已保存的事件
});
```

```php
<?php
$payload = file_get_contents('php://input');
$header = $_SERVER['HTTP_OENPAY_SIGNATURE'] ?? '';
$secret = getenv('OEN_PAYMENT_WEBHOOK_SECRET');
// 沒有密鑰就不處理：用空字串驗簽，任何人都能算出正確的簽章
if ($secret === false || $secret === '') {
    http_response_code(503);
    exit('webhook secret not configured');
}

// OenPay-Signature: t=<unix 秒>,v1=<hex>，簽的是 "{t}.{原始 body}"
$t = null;
$sigs = [];
foreach (explode(',', $header) as $part) {
    [$key, $value] = array_pad(explode('=', trim($part), 2), 2, '');
    if ($key === 't') $t = (int) $value;
    if ($key === 'v1') $sigs[] = $value;
}

$expected = hash_hmac('sha256', $t . '.' . $payload, $secret);
$matched = false;
foreach ($sigs as $sig) {
    if (hash_equals($expected, $sig)) $matched = true;
}

if ($t === null || abs(time() - $t) > 300 || !$matched) {
    http_response_code(400);
    exit('invalid signature');
}

// 事件 ID：evt_ ＋ sha256([purpose, merchantId, id, status, success] 的 JSON) 的前 32 個十六進位字元，缺少的欄位帶 null。
// JSON 要和 JavaScript 的 JSON.stringify 逐位元組相同：不跳脫 /、中文與 U+2028／U+2029。
function event_id_from_body(array $event): string {
    $identity = json_encode([
        $event['purpose'] ?? null,
        $event['merchantId'] ?? null,
        $event['id'] ?? null,
        $event['status'] ?? null,
        $event['success'] ?? null,
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS | JSON_THROW_ON_ERROR);
    return 'evt_' . substr(hash('sha256', $identity), 0, 32);
}

// 請接上你的資料庫或可靠的工作佇列：以 $eventId（由已驗證的 body 重算） 為唯一鍵保存事件，
// 已保存過也算成功；保存失敗要拋出例外。完成實作前請維持拋出例外，不要回報成功。
function save_event_once(string $eventId, array $event): void {
    throw new RuntimeException('save_event_once 尚未實作');
}

$event = json_decode($payload, true);
$eventId = event_id_from_body($event);
// header 的 OenPay-Event-Id 不在簽章範圍內：和重算的值不同就拒收
$headerEventId = $_SERVER['HTTP_OENPAY_EVENT_ID'] ?? '';
if ($headerEventId !== '' && !hash_equals($eventId, $headerEventId)) {
    http_response_code(400);
    exit('event id mismatch');
}
try {
    save_event_once($eventId, $event); // 存好才回 200
} catch (Throwable $error) {
    http_response_code(503); // 存檔失敗，讓應援重試
    exit;
}
http_response_code(200);
```

```python
import hashlib
import hmac
import json
import os
import re
import time

from flask import Flask, abort, request

app = Flask(__name__)
SECRET = os.environ.get("OEN_PAYMENT_WEBHOOK_SECRET", "")
# 沒有密鑰就不啟動：用空字串驗簽，任何人都能算出正確的簽章
if not SECRET:
    raise RuntimeError("OEN_PAYMENT_WEBHOOK_SECRET 未設定")

# OenPay-Signature: t=<unix 秒>,v1=<hex>，簽的是 f"{t}.{原始 body}"
def verify_signature(payload: bytes, header: str, secret: str) -> bool:
    parts = [p.strip() for p in header.split(",")]
    t = next((p[2:] for p in parts if p.startswith("t=")), "")
    sigs = [p[3:] for p in parts if p.startswith("v1=")]
    if not re.fullmatch(r"[0-9]{1,12}", t) or not sigs:
        return False
    if not all(re.fullmatch(r"[0-9a-fA-F]{64}", s) for s in sigs):
        return False
    if abs(time.time() - int(t)) > 300:
        return False
    expected = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, s) for s in sigs)

# 事件 ID：evt_ ＋ sha256([purpose, merchantId, id, status, success] 的 JSON) 的前 32 個十六進位字元，缺少的欄位帶 None（null）。
# JSON 要和 JavaScript 的 JSON.stringify 逐位元組相同：不加空白、不跳脫中文。
def event_id_from_body(event: dict) -> str:
    identity = json.dumps(
        [event.get("purpose"), event.get("merchantId"), event.get("id"), event.get("status"), event.get("success")],
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return "evt_" + hashlib.sha256(identity.encode("utf-8")).hexdigest()[:32]

# 請接上你的資料庫或可靠的工作佇列：以 event_id（由已驗證的 body 重算） 為唯一鍵保存事件，
# 已保存過也算成功；保存失敗要拋出例外。完成實作前請維持拋出例外，不要回報成功。
def save_event_once(event_id: str, event: dict) -> None:
    raise NotImplementedError("save_event_once 尚未實作")

@app.post("/webhooks/oen")
def oen_webhook():
    payload = request.get_data()
    if not verify_signature(payload, request.headers.get("OenPay-Signature", ""), SECRET):
        abort(400)
    event = json.loads(payload)
    event_id = event_id_from_body(event)
    # header 的 OenPay-Event-Id 不在簽章範圍內：和重算的值不同就拒收
    header_event_id = request.headers.get("OenPay-Event-Id", "")
    if header_event_id and (not header_event_id.isascii() or not hmac.compare_digest(event_id, header_event_id)):
        abort(400)
    try:
        save_event_once(event_id, event)  # 存好才回 200
    except Exception:
        return "", 503  # 存檔失敗，讓應援重試
    return "", 200
```

### 驗證簽章後仍須回查付款

簽章能確認來源與內容，交易可能已有新狀態。請依下列步驟處理。

1.  依接收端設定驗證簽章，確認 `merchantId` 與預期商家相符。按[下方算法](#%E5%90%8C%E4%B8%80%E7%AD%86%E4%BA%A4%E6%98%93%E7%9A%84%E5%A4%9A%E5%89%87%E9%80%9A%E7%9F%A5)重算事件 ID。若商家尚未啟用簽章，只把通知當成查詢提示，不能當成已驗證的事件。
2.  用資料庫唯一鍵避免重複，將事件與待處理工作一起保存。保存成功或已確認可靠保存過才回 2xx。寫入失敗回 503，讓應援重送。敏感欄位加密，勿記錄完整通知。
3.  背景工作按下表查證。查詢失敗或狀態仍是 `charging`、`initiated` 時，稍後補查。
4.  商家、訂單、交易編號與金額相符且狀態為 `charged` 或 `claimed` 才能履約。訂單狀態與待出貨、寄信工作一起寫入，按訂單（定期扣款另加期數）防止重複執行。重啟、重試及定期補查共用同一流程，避免重複出貨或寄信。

| `purpose` | 查證方式 |
| --- | --- |
| `charge` | 用 `id` 呼叫 [`GET /transactions/{id}`](../api/get-transaction.md)，核對本地訂單及金額。[範例](quickstart.md#4-%E6%8E%A5%E6%94%B6%E4%BB%98%E6%AC%BE%E9%80%9A%E7%9F%A5%E4%B8%A6%E5%9B%9E%E6%9F%A5) |
| `refund`、`invoice_issued`、`invoice_voided` | 用 `chargeId` 查原交易，核對退款金額與狀態，或發票號碼與狀態。這些事件的 `id` 不能用來查交易 |
| `token` | 沒有 token 查詢 API。先啟用簽章驗證，核對原[綁卡請求](../api/checkout-token.md)的 `id`、會員 `customId` 和 `success`，成功才加密保存 token。不要依未簽章通知綁卡或扣款 |
| `schedule_subscription`、`subscription_cancelled`、`subscription_retry` | 核對 `subscriptionId` 並[查詢定期定額](../api/get-subscription.md)。排程成立或排定重扣不代表收款 |
| `subscription_card_changed` | 以 `subscriptionId` 查定期定額，另依 `charge` 及交易回查確認補扣結果，見[換卡](subscriptions.md#%E6%B6%88%E8%B2%BB%E8%80%85%E8%A6%81%E6%8F%9B%E5%8D%A1) |

九種事件中，退款、取消、重扣、開票、作廢這五種需請應援開啟「Webhook 新版事件」。未使用或未知的 `purpose` 通過接收端檢查後安全略過，不執行付款、綁卡或履約。各欄位見[付款通知物件](../api/objects/webhook.md)。

## 同一筆交易的多則通知

-   超商代碼、ATM、LINE Pay 會先收到 `charging`，之後才收到結果，兩則的 `id` 相同。
-   通知可能重複送達，也可能順序顛倒。
-   每則通知都帶 `OenPay-Event-Id`（`evt_` 加 32 個十六進位字元）與 `OenPay-Delivery-Attempt`（第幾次投遞，1 到 3）。同一則通知重送時 `OenPay-Event-Id` 不變；同一筆交易先送 `charging`、再送 `charged` 是兩個不同的事件。
-   這兩個 header **不在簽章範圍內**，不能直接拿來防重複。請用已驗證的 body 依下式重算，和 header 不同就拒收：`evt_` ＋ `sha256(JSON.stringify([purpose, merchantId, id, status, success]))` 的前 32 個十六進位字元，缺少的欄位帶 `null`。上方的範例程式已經示範。
-   同一個 `id` 先送 `charging`、再送 `claimed`、又補送 `charging` 時，前兩個事件都要保留。不要只用交易 ID 判斷重複，不要把缺少 `success` 當成失敗，也不能把已付款訂單退回待付款。

## 回應要快

-   應援每次只等 10 秒。完成驗證與可靠保存後回 2xx，回查、出貨與寄信由可重試的背景工作處理。
-   不要回 3xx，也不要讓網址需要登入。
-   防火牆有擋外部連線時，請向應援索取付款通知的來源 IP。

## 沒收到通知時

請在你的系統排一個定期工作，處理「超過一段時間還沒有結果」的訂單：

1.  找出建立超過 15 分鐘、還沒有最終結果的訂單。
2.  用 [`GET /order/{orderId}/transactions`](../api/list-order-transactions.md) 查這個訂單的所有交易。
3.  有 `charged` 或 `claimed` 時，先核對訂單、交易與金額，再走相同的履約流程。多筆成功時先核對期數與各次付款，交由人員確認。
4.  有 `charging`：繼續等待（超商代碼最多 48 小時、ATM 3 天）。
5.  仍是 `initiated` 或一時查不到時，保留補查工作。`failed` 只代表該次付款嘗試失敗。

每天也可以用[查詢交易列表](../api/list-transactions.md)做一次完整對帳，見[查詢與對帳](querying.md)。

## 測試

-   測試環境**會實際送出**付款通知，送到測試環境 CRM 設定的網址。
-   沒有測試事件 API。要測試接收端，可以建立一筆測試交易並用[測試卡號](test-cards.md)付款（成功用 `4242 4242 4242 4242`、失敗用 `4012 8888 1888 8333`），或用 cURL 自己送一則模擬的通知到你的網址；有產生簽章密鑰時，請用同一把密鑰自己算出 `OenPay-Signature`，見上方[驗證簽章](#%E9%A9%97%E8%AD%89%E7%B0%BD%E7%AB%A0)的 cURL 範例。
-   超商代碼、ATM 的 `charged` 與逾期通知，可以在測試環境 CRM 的交易明細按「模擬付款成功」或「模擬付款失敗／過期」觸發，見[環境與測試](environments.md#%E6%B8%AC%E8%A9%A6%E4%BB%98%E6%AC%BE)。
