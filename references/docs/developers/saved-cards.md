---
title: "存卡與後續扣款"
url: "https://developer.oen.tw/developers/saved-cards/"
---

> 來源：https://developer.oen.tw/developers/saved-cards/（自動產生，請勿手動修改）

# 存卡與後續扣款

存卡適合「金額或時間由你決定」的情境，例如儲值、按用量計費、一鍵回購。請先確認商家支援續扣，取得持卡人對用途、金額與扣款時機的同意，再由後端用綁卡 token 扣款。這個 token 與 CRM 的 API token 用途不同。

## 流程

1.  你的伺服器呼叫 [`POST /checkout-token`](../api/checkout-token.md)，帶入會員的 `customId`，保存回應的 `id` 與會員關聯。
2.  把消費者導到 `https://{網域名稱}.oen.tw/checkout/subscription/create/{id}`。**10 分鐘內有效。**
3.  消費者輸入卡片並完成 3D 驗證。
4.  應援送出 `purpose` 為 `token` 的[付款通知](../api/objects/webhook.md#token)，成功時裡面才有 `token`。先[驗證簽章並可靠保存](webhooks.md)，核對商家、請求 `id`、`customId` 與 `success`，才將 token 加密存入該會員的資料。未簽章通知不可直接用來綁卡或扣款。
5.  消費者被導回 `successUrl`（**不帶 token**）。
6.  之後要扣款時，呼叫 [`POST /token/transactions`](../api/token-transactions.md) 或 [`POST /token/subscriptions`](../api/token-subscriptions.md)。

> token 只能從付款通知拿到
>
> -   導回網址不帶 token，也**沒有 API 可以查詢 token**。
> -   付款通知最多送 3 次（間隔約 2 秒、4 秒），都失敗就不會再送，這個 token 就拿不回來，只能請消費者重新綁卡。
> -   請確認接收端穩定，並用 `customId` 帶上會員編號，收到通知時才知道是誰的卡。

## 綁卡頁

-   消費者一定要填 Email。建立時帶 `payerEmail` 可以預先填好。
-   部分收單機構綁卡時會**先授權新台幣 1 元再立即退回**，頁面會事先告知消費者，也可能要求填寫英文持卡人姓名。
-   逾時（10 分鐘）後導回 `failureUrl?payment_error=Y003`。
-   3D 驗證開始後 10 分鐘沒完成，會送出 `success: false`、`message: 3DS_ABANDONED` 的通知。

> 在測試環境綁卡
>
> 綁卡頁一律走 3D 驗證。用 `4242 4242 4242 4242` 綁卡不會出現驗證頁，可以直接拿到 token；要看到驗證頁，改用 `4000 0000 0000 2503`（Visa）或 `5200 0000 0000 2151`（Mastercard）。到期日、安全碼與持卡人姓名的填法見[測試卡號](test-cards.md)。

## token 的特性

| 特性 | 說明 |
| --- | --- |
| 有效期限 | 沒有期限。卡片本身過期後，扣款會被發卡銀行拒絕 |
| 同一張卡再綁一次 | 請保存新回傳的 token，不要假設舊值已撤銷或一定可用 |
| 刪除 | 沒有刪除 API。會員要求移除卡片時，請在你的系統刪除 token |
| 換卡 | 一般存卡請重新綁卡。[定期定額換卡](subscriptions.md#%E6%B6%88%E8%B2%BB%E8%80%85%E8%A6%81%E6%8F%9B%E5%8D%A1)僅更新該筆訂閱的付款卡片 |
| 保存 | token 可以直接扣款，請當成密碼一樣保存，不要傳到前端 |

## 用 token 扣款

以下僅示意測試環境的請求格式。請替換測試商家、測試綁卡 token、訂單與品項。`OEN_IDEMPOTENCY_KEY` 只供這一次扣款使用。

終端機視窗

```bash
curl --include -X POST "https://payment-api.testing.oen.tw/token/transactions" \
  -H "Authorization: Bearer ${OEN_API_TOKEN:?缺少測試 token}" \
  -H "Idempotency-Key: ${OEN_IDEMPOTENCY_KEY:?缺少這次操作的 key}" \
  -H "Content-Type: application/json" \
  -d '{
    "merchantId": "ming",
    "amount": 1200,
    "token": "2HhnhWm8Qe0sPz4LbXv9KdYt1Ra",
    "orderId": "A20260928003",
    "productDetails": [
      { "productionCode": "SKU-001", "description": "手沖咖啡豆 200g", "quantity": 2, "unit": "包", "unitPrice": 600 }
    ]
  }'
```

-   不走 3D 驗證，**結果就是 API 回應**，不會送付款通知。
-   成功回傳 `id`（`P` 開頭的交易編號）與 `authCode`。
-   失敗回 400 與 `T0001`～`T0005`；`T0009` 是網域設定問題，請聯絡應援；`T0010` 是同一張卡短時間內被拒絕太多次，這次沒有送出。
-   400 `T0012` 表示此 token 不適用該商家，本次沒有建立交易。請持卡人在該商家重新綁卡或改用付款頁，勿用原 token 重扣。
-   只能是新台幣，`amount` 必須是整數。
-   單筆 200,000 元以上需要網域開通高額交易，否則回 `V0003`。

> 用 Idempotency-Key 避免重複扣款
>
> 每一次扣款或建立定期定額前，先保存這次操作專屬的 [`Idempotency-Key`](../api/index.md#idempotency-key)。相同請求沿用原 key，24 小時後視為新請求。沒帶 key 就沒有防重送保護。
>
> -   逾時、連線中斷或收到 5xx，先用[訂單編號查詢](../api/list-order-transactions.md)核對交易、金額與狀態。
> -   409 `C026` 表示付款結果不明。停止自動重扣，不要換 key 或另建訂單。原 key 在保留期內可能回 409 `I0002`（仍在處理）或 `I0003`（依 `detail.resourceId` 回查）。久未確定請聯絡應援。

## 用 token 建立定期定額

[`POST /token/subscriptions`](../api/token-subscriptions.md) 用 token 建立定期定額，之後由應援自動扣款：

-   400 `T0011` 表示商家不支援這類續扣，請核對商家資格或改用單次結帳。重送或請消費者換卡都無法解決。
-   不帶 `startDate` 時當下扣第一期，結果以回應為準，不另送該期的付款通知。扣款前已先建立排程，首扣失敗或結果不明時，請先[查訂單](../api/list-order-transactions.md)與[查訂閱](../api/get-subscription.md)，不要直接重建。
-   帶未來日期：只建立排程（狀態 `scheduled`），到期才扣款。排程成立不能證明首期會成功。

扣款時間與失敗處理見[定期定額](subscriptions.md)。
