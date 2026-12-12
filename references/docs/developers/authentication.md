---
title: "驗證與 token"
url: "https://developer.oen.tw/developers/authentication/"
---

> 來源：https://developer.oen.tw/developers/authentication/（自動產生，請勿手動修改）

# 驗證與 token

Payment API 用 CRM 產生的 token 驗證。重新產生後，舊 token 最多還能用 7 天，方便你不停機更換。

## 產生 token

1.  確認網域已開通線上金流，也已開啟 API 串接（開發者模式）。沒開時 CRM 不會出現「開發者」分頁，請商家聯絡應援。
2.  進入 CRM「總設定」→「開發者」分頁 →「應援金流設定」→「存取 Token」，按「產生 Token」。
3.  立刻複製保存。離開頁面後就看不到完整的 token。

需要後台管理員，或「金流串接管理員」角色。詳細步驟見[交給工程師串接前的準備](https://developer.oen.tw/merchant/api-access/)。

## 帶上 token

```http
Authorization: Bearer <token>
```

-   `Bearer` 要照這個大小寫，中間只有一個空白。
-   有 body 的請求要帶 `merchantId`，而且必須是 token 所屬的網域，否則回 400 `V0001`。查詢類的 GET 請求不需要帶，網域由 token 決定。

## token 的特性

| 特性 | 說明 |
| --- | --- |
| 有效期限 | 2026-10-15 起新發的 API token **預設有效一年**，到期回 401 `A0002`。舊版未設到期日的 token 仍受輪替與撤銷限制。請記下簽發日及到期時間，提早輪替 |
| 重新產生 | 新 token 立即生效；舊 token **最多再用 7 天**，提前撤銷或原本就快到期時會更早失效。之後回 401 `A0002` 或 `A0001` |
| 環境 | 測試與正式各自產生，不能互用 |
| 數量 | 每個網域、每個環境有一把目前的 token。連續重新產生時，可能同時有幾把還在保留期限內的舊 token |
| 放在哪裡 | 只放伺服器。API 不接受瀏覽器跨網域請求，也不要放進前端或 App |

> 更換 token 的緩衝期最多 7 天
>
> 按下「重新產生 Token」沒有確認視窗，新 token 立即生效，舊 token 最多還能用 7 天（舊 token 原本就快到期時會更短）。請**立即**更新，不要等到第 7 天：
>
> 1.  把新 token 部署到所有呼叫 API 的伺服器。
> 2.  確認所有服務與排程已載入新版本的設定，分別用新 token 呼叫查詢 API 驗證。緩衝期內只看 HTTP 200 無法分辨用的是哪一把。
> 3.  從設定中移除舊 token。

## token 外洩時

1.  立刻到 CRM 重新產生 token，更新並確認所有服務已載入。移除外洩來源，例如公開檔案、聊天紀錄和日誌。
2.  **重新產生後，外洩的舊 token 最多仍可使用 7 天。** 需要立刻停用時，請同時聯絡應援。
3.  用[查詢交易列表](../api/list-transactions.md)檢查外洩期間有沒有異常的扣款或退款，發現異常立刻聯絡應援。

請不要把 token 貼到 email、聊天工具、AI 助手或公開的程式碼庫。

**付款通知簽章密鑰另行輪替。** Payment API 下一則通知起只用新密鑰，請同步更新接收端並[補查遺漏通知](webhooks.md#%E6%B2%92%E6%94%B6%E5%88%B0%E9%80%9A%E7%9F%A5%E6%99%82)。[Embed](../products/embed.md) 與 [Subscription API](../products/subscription-api.md) 的 webhook 密鑰輪替才有 24 小時雙簽期。

## 收到 401 A0001 或 A0002

| 可能原因 | 怎麼確認 |
| --- | --- |
| `A0002`：token 已過期（超過到期日，或重新產生後已超過保留期限） | 核對環境、簽發日、到期日及輪替紀錄。已有新 token 時先更新服務，否則到 CRM 重新產生 |
| `A0001`：token 不是這個網域目前的 token（貼錯，或重新產生後舊的已不再保留） | 問商家最近有沒有按過「重新產生 Token」，或確認沒有貼錯 |
| 用錯環境 | 測試環境的 token 打到正式環境，或反過來 |
| header 格式錯誤 | 確認是 `Authorization: Bearer <token>`，沒有多餘空白或換行 |
| 網域的 API 串接被關閉 | 請商家聯絡應援 |

正式環境收到的是 **403**（沒有 `code` 欄位）時，請先確認實際出口 IP 是否已綁定，見[固定 IP 白名單](ip-allowlist.md)。
