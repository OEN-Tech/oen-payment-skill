---
title: "退款"
url: "https://developer.oen.tw/developers/refunds/"
---

> 來源：https://developer.oen.tw/developers/refunds/（自動產生，請勿手動修改）

# 退款

用 [`POST /refunds/{transactionHid}`](../api/refund.md) 退款。路徑要用 `P` 開頭的交易編號，不是 27 字元的 `id`。

> 每筆交易只能退一次
>
> 不論用 API 或 CRM，每筆交易都只能成功退款一次。部分退款之後，剩下的金額不能再退。請一次決定好金額。

## 可以退的交易

已付款的交易狀態必須是 `charged` 或 `claimed`，而且還沒退過款。尚未繳費的超商代碼另可取消。

請先為這次退款產生並保存專屬的 [`Idempotency-Key`](../api/index.md#idempotency-key)、交易編號、金額與請求內容。不要拿退款請求測試通路。

| 原付款方式 | 怎麼退 | 要帶 `remitInfo` 嗎 | 退款後的狀態 |
| --- | --- | --- | --- |
| 信用卡、Apple Pay | 即時退回卡片 | 不用 | `refunded`；已撥款的是 `refundedPostPayout` |
| LINE Pay | 即時退回 LINE Pay | 不用 | `refunded` |
| 超商代碼、ATM（已繳費，適用應援匯款） | 由應援匯款到消費者的帳戶 | **要** | `refunding`，匯款完成後更新 |
| 超商代碼、ATM（已繳費，PAYUNi） | 商家至 PAYUNi 後台處理 | 不向應援提供 | API 回 400 `R0002`，未建立退款 |
| 超商代碼、ATM（已繳費，藍新） | 商家至藍新後台處理或自行退款 | 不向應援提供 | API 回 400 `R0003`，未建立退款 |
| 超商代碼（還沒繳費） | 取消繳費代碼 | 不用 | `cancelled` |

-   `amount` 不帶就是全額退款；有帶就是部分退款，不能大於原金額。
-   確認退款時請回查 `status` 和 `refundAmount`。適用應援匯款的交易要等匯款完成才更新，`refunding` 期間不要再送退款。

## 超商代碼與 ATM

**先核對商家設定與這筆交易實際的收款通路。** 交易明細的 `cvs`、`atm` 是通用名稱，不能用來判斷誰負責退款。通路不明請先聯絡應援，不要先收銀行資料或送退款試探。

只有已繳費、確定由應援匯款的交易才傳 `remitInfo`。請用安全管道收取必要欄位，勿寫入日誌。以下是請求內容範例。

```json
{
  "merchantId": "ming",
  "reason": "商品缺貨",
  "remitInfo": {
    "bankCode": "004",
    "bankName": "臺灣銀行",
    "branchCode": "0037",
    "branchName": "營業部",
    "account": "12345678901234",
    "accountName": "王小明"
  }
}
```

-   6 個欄位都必填；`account` 是 8 到 14 字元。
-   退款會停在 `refunding`，由應援處理匯款。

## 有開電子發票的交易

透過 Payment API 退款時，請查原交易的開票紀錄。[`invoice` 為 `null`](invoices.md) 可能是讀取異常，不能推定沒開票。原交易有開電子發票時應遵守下列規則。

-   **`productDetails` 必填**，品項合計必須等於這次的退款金額，用來開立折讓。
-   一般發票在退款完成後會自動開立折讓：信用卡、Apple Pay、LINE Pay 在退款成功時開立；超商代碼與 ATM 在應援完成匯款、狀態變成 `refunded` 時開立。混合稅別的發票由應援人工處理。退款成功不代表折讓已開立，請以折讓紀錄為準。
-   發票還沒開出就全額退款時，系統直接取消待開的發票。

```json
{
  "merchantId": "ming",
  "amount": 600,
  "reason": "消費者取消一包",
  "productDetails": [
    { "productionCode": "SKU-001", "description": "手沖咖啡豆 200g", "quantity": 1, "unit": "包", "unitPrice": 600 }
  ]
}
```

## 退款失敗

連線中斷、逾時或結果不明時，保留原 key，先查原交易的 `status` 與 `refundAmount`，並核對通路紀錄。暫時查不到變動也不能推定退款未送出。未確認前不要重送、換 key 或改從後台另退一筆。

| 你收到 | 意思 | 怎麼做 |
| --- | --- | --- |
| 400 `V0002` | 交易狀態不能退款：還沒付款、已經退過，或正在處理另一筆退款 | 用[查詢交易明細](../api/get-transaction.md)確認狀態 |
| 400 `R0001` | 退款失敗或結果未明 | 先查詢交易狀態與金額，未確定時聯絡應援 |
| 400 `R0002` | 款項在商家的 PAYUNi 帳戶 | 由商家到 PAYUNi 後台辦理，不要重送 API |
| 400 `R0003` | 款項在商家的藍新帳戶 | 由商家到藍新後台處理或自行退款，不要重送 API |
| 409 `I0003` | 退款已開始，沒有確定結果 | 用 `detail.resourceId` 回查，請勿重送 |
| 400 `V0001` `REMITTANCE_INFO_REQUIRED` | 適用應援匯款但沒帶 `remitInfo` | 確認通路後補上退款帳戶 |
| 400 `V0001` `PRODUCT_DETAILS_REQUIRED` | 有開發票的交易沒帶 `productDetails` | 補上折讓品項 |
| 500 `F0001` `Current charged amount too low` | 你的網域尚未撥款的已收款金額低於 200 元，暫時無法退款 | 請聯絡應援 |
| 500 `F0001`，`message` 以 `Charge is reserved` 開頭 | 交易被撥款指示預留時不能退款（只有指示制撥款的網域） | 先取消 `pending` 的[撥款指示](https://developer.oen.tw/products/partner-payout-api/#%E5%8F%96%E6%B6%88%E6%8C%87%E7%A4%BA)，或等指示有結果再退款 |
| 逾時、500 其他訊息 | 結果不明 | **不要直接重送**。先查詢交易的 `status` 與 `refundAmount` |

## 已撥款的交易

款項已經撥給商家後才退款，交易會變成 `refundedPostPayout`，退款金額與退款手續費會從下一次撥款扣除。

## 退款通知

退款不會送 `charge` 通知。收到退款通知要用 `chargeId` 回查原交易，核對退款金額與狀態。要收到退款通知（`purpose: refund`），請應援為你的網域開啟「Webhook 新版事件」，欄位見[付款通知內容](../api/objects/webhook.md#refund%E9%9C%80%E9%96%8B%E5%95%9F)。

## 在 CRM 退款

商家也可以在 CRM 的金流明細退款，規則相同，見[商家指南的退款說明](https://developer.oen.tw/merchant/refunds/)。
