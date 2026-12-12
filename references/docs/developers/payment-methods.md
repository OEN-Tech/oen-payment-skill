---
title: "付款方式"
url: "https://developer.oen.tw/developers/payment-methods/"
---

> 來源：https://developer.oen.tw/developers/payment-methods/（自動產生，請勿手動修改）

# 付款方式

## 支援的付款方式

| 付款方式 | `allowedPaymentMethods` 的值 | 開通 | 金額範圍（新台幣） | 付款期限 |
| --- | --- | --- | --- | --- |
| 信用卡 | `card`（預設加入，仍須開通） | 隨金流開通 | 1 以上；200,000 以上要另外開通高額交易 | — |
| Apple Pay | 條件符合時自動出現 | 隨信用卡 | 同信用卡 | — |
| 超商代碼 | `cvs` | 請應援開通 | 80 到 20,000 | 取號後 48 小時 |
| ATM 虛擬帳號 | `atm` | 請應援開通（需要藍新金流） | 100 到 20,000 | 3 天 |
| LINE Pay | `linePay` | 自備 LINE Pay 商店帳號，請應援開通後在 CRM 設定 | 30 到 200,000 | 20 分鐘 |

-   不支援 Google Pay、信用卡分期。
-   幣別只支援新台幣。
-   金額不在範圍內的付款方式，結帳頁不會顯示。
-   超商代碼可以繳費的超商依網域設定而定：全家，或 7-ELEVEN、全家、OK、萊爾富。
-   只有[單次付款](../api/checkout.md)可以選擇付款方式。定期定額與存卡只支援信用卡。

## allowedPaymentMethods 的實際效果

預設是「加開」：系統會自動加入信用卡，`allowedPaymentMethods` 是另外再開哪些方式。要「只開」清單裡的方式，請同時帶 `strictPaymentMethods: true`。不論哪一種，結帳頁都只顯示網域已開通的方式，所以信用卡沒開通時也不會出現。

| 你傳入 | 結帳頁會出現 |
| --- | --- |
| 不傳，或 `[]` | 信用卡（＋ Apple Pay） |
| `["cvs"]` | 信用卡、超商代碼（＋ Apple Pay） |
| `["linePay"]` | 信用卡、LINE Pay（＋ Apple Pay） |
| `["atm"]` | 信用卡、ATM（＋ Apple Pay）。需支援藍新 ATM 且設定相容 |
| `["cvs", "linePay"]` | 信用卡、超商代碼、LINE Pay（＋ Apple Pay） |
| `["cvs"]` ＋ `strictPaymentMethods: true` | 只有超商代碼 |
| `["card", "cvs"]` ＋ `strictPaymentMethods: true` | 信用卡、超商代碼（＋ Apple Pay） |

-   Apple Pay 只在清單裡有信用卡、而且是支援的裝置與瀏覽器（例如 iPhone 的 Safari）時顯示。
-   沒帶 `strictPaymentMethods` 時，帶 `linePay` 但網域的 LINE Pay 還沒開通，建立結帳會直接回 400 `V0001`（`LINE_PAY_NOT_ACTIVE`）；帶 `strictPaymentMethods: true` 時回 `V0005`。
-   帶 `cvs` 但網域沒有開通超商代碼時，建立結帳會成功，但結帳頁不會顯示超商代碼。請先確認開通狀態，或帶 `strictPaymentMethods: true` 讓建立時就檢查。
-   從 v10.3.0 起，結帳頁會照你傳入的清單顯示並把關。

### strictPaymentMethods

帶 `strictPaymentMethods: true` 時，建立結帳會先檢查，不符合就回 400：

| code | `message` | 原因 |
| --- | --- | --- |
| `V0004` | `ALLOWED_PAYMENT_METHODS_REQUIRED` | 沒帶 `allowedPaymentMethods`，或是空陣列 |
| `V0005` | `CARD_NOT_ACTIVE`、`CVS_NOT_ACTIVE`、`ATM_NOT_ACTIVE`、`ATM_PROVIDER_NOT_SUPPORTED`、`ATM_SMART_ATM_NOT_SUPPORTED`、`LINE_PAY_NOT_ACTIVE` | 清單中有未開通或不適用的方式。ATM 須為支援的藍新設定 |
| `V0006` | `CVS_AMOUNT_OUT_OF_RANGE`、`ATM_AMOUNT_OUT_OF_RANGE` | 清單裡沒有任何一個方式接受這個金額 |
| `V0007` | `CURRENCY_NOT_SUPPORTED` | 幣別不是 `TWD` |

## 各付款方式的流程差異

### 信用卡、Apple Pay

消費者當場付款，成功後立刻導回 `successUrl`，付款通知的 `status` 是 `charged` 或 `claimed`。

### 超商代碼、ATM

> 警告
>
> 這兩種方式會收到**兩則**付款通知，而且 `id` 相同：
>
> 1.  取號時：`status: charging`，沒有 `success` 欄位，`paymentInfo` 裡有繳費代碼或虛擬帳號。
> 2.  繳費後：`status` 是 `charged` 或 `claimed`、`success: true`；逾期未繳則是 `status: failed`、`message: PAYMENT_EXPIRED`。
>
> 收到第一則時不要出貨。

-   取號後，消費者停在應援的繳費資訊頁，按「返回網站」才回到 `successUrl`。建議你也在訂單頁顯示繳費代碼與期限（取自付款通知的 `paymentInfo`）。
-   已付款先核對收款通路。PAYUNi、藍新由商家處理，只有應援匯款才傳 `remitInfo`，見[退款](refunds.md)。尚未繳費的超商代碼可以用退款 API 直接取消。

### LINE Pay

-   消費者被導到 LINE Pay 付款，確認前會先收到 `status: charging` 的通知，確認後再收到最終結果。
-   20 分鐘內沒有完成，交易會變成失敗（`PAYMENT_EXPIRED`）。
-   付款失敗或取消時導回 `failureUrl`，不帶 `payment_error`。
-   LINE Pay 的款項由 LINE Pay 直接撥給商家，付款成功的狀態是 `claimed`。

## 商家要先開通

各付款方式的開通方式，請把[開通金流與付款方式](https://developer.oen.tw/merchant/activate/)轉給商家。
