---
name: oen-payment
description: 協助串接、測試與排查應援金流（OEN Payment API）、選擇應援收款產品或確認 Payment MCP 開放範圍。適用於應援結帳頁、超商或 ATM、定期定額、換卡、綁卡扣款、退款、付款通知、發票、對帳與正式環境 403。Use for OEN checkout, subscriptions, saved cards, refunds, signed webhooks and reconciliation. Recognize payment-api.oen.tw, payment-api.testing.oen.tw, developer.oen.tw, OenPay-Signature, or OEN errors like C026 and I0003. 不套用於一般金流概念、其他支付商的直接串接或無關收款的 CRM 設定。
---

# 應援金流串接與驗收

先辨識商家要解決的問題、使用的產品、執行環境與授權範圍。解說或審查就回答問題並附相關文件。要改程式才檢查專案與實作。預設離線驗證，需連線時優先使用測試站。產生程式或執行檢查不代表獲准發送交易、退款、改 CRM、開啟對外連線或部署。

## 找到對應規格

路徑相對於本檔。[文件索引](references/docs/INDEX.md)附原始網址，[API 共通規則](references/docs/api/index.md)列出 14 支公開端點。[OpenAPI](references/payment-api.json)供核對 method、路徑、參數與回應。下表的檔案都在 `references/docs/`。依任務讀指南與相應的端點欄位表，勿把範例當成所有回應的完整欄位。規格相互矛盾時指出差異，涉及金流的操作先向應援確認。

| 任務 | 先看 |
| --- | --- |
| 選產品、是否需開通 | `start/choose.md`、`products/embed.md`、`products/subscription-api.md` |
| 環境、金鑰、上線 | `developers/environments.md`、`developers/authentication.md`、`developers/ip-allowlist.md`、`developers/go-live.md` |
| 第一次結帳、測試、限定付款方式 | `developers/quickstart.md`、`developers/one-time.md`、`developers/test-cards.md`、`developers/payment-methods.md`、`api/checkout.md` |
| 付款通知與回查 | `developers/webhooks.md`、`api/objects/webhook.md`、`api/get-transaction.md`、`api/objects/transaction.md` |
| 定期扣款、取消、換卡 | `developers/subscriptions.md`、`api/checkout-subscription.md`、`api/checkout-schedule.md`、`api/get-subscription.md`、`api/cancel-subscription.md`、`api/change-card-checkout.md` |
| 綁卡與扣款 | `developers/saved-cards.md`、`api/checkout-token.md`、`api/token-transactions.md`、`api/token-subscriptions.md` |
| 退款、電子發票 | `developers/refunds.md`、`api/refund.md`、`developers/invoices.md` |
| 錯誤、重送、補查、對帳 | `developers/errors.md`、`api/error-codes.md`、`developers/querying.md`、`api/list-order-transactions.md`、`api/list-transactions.md` |

- 網站／App 轉到應援付款頁，選 Payment API。購物用單次結帳，固定月費用定期定額，按用量計費才考慮經同意綁卡後由商家扣款。不要自己收完整卡號或安全碼。處理完整卡號需符合 PCI DSS，公開端點不提供直接送卡號扣款。
- 嵌在站內用 Embed，試用期或變更方案看 Subscription API，WordPress 可選 [WooCommerce 外掛](https://developer.oen.tw/merchant/woocommerce/)，三者需另行開通。Embed 用 `pk_`／`sk_` 與 `whsec_`，Subscription API 用 `sub_sk_` 與 `sub_whsec_`。兩者 webhook 簽章密鑰輪替有 24 小時雙簽，事件與退款各依產品頁處理。兩者退款都要求 `Idempotency-Key`，Embed 可多次部分退款，Subscription API 的 `SA028` 要沿用原 key。
- [Payment MCP](https://developer.oen.tw/ai/mcp/) 僅供內部測試，不提供商家安裝或正式扣款步驟。未列出的端點、合作平台、撥款或費率請查商家合約、CRM 或洽應援，勿臆測。以下規則只適用 Payment API。

## 在 Claude Code、Codex 或 Cursor 實作

1. 先看專案說明、套件版本、路由、訂單與權限模型、背景工作、測試及範例設定的變數名稱。保留現有框架與未提交的修改。不要打開 `.env`、列印環境、貼出 token、銀行帳號或原始通知。沿用既有語言，空專案可用 TypeScript。
2. 在 Skill 根目錄用 `node scripts/doctor.mjs /path/to/project` 做離線檢查。確認有後端、持久化儲存、補查排程與可接收原始 body 的端點。純前端網站需補後端。無法安裝依賴時照文件逐項檢查。
3. 沿用商家的訂單與身分驗證。後端依登入者與購物車重算金額，保存訂單、付款嘗試、操作 key、交易編號及狀態，再開放查詢結果。建單、查款、退款與訂閱管理都檢查操作者對該資源的權限。不要讓前端決定商家、金額、API 主機或導回網址。
4. 若安裝包有 `examples/payment-starter/README.md`，可參考 TypeScript 範例的 Express／Next.js 接收端、背景處理及補查。範例預設 `OEN_MODE=mock`，僅供離線與測試站。依賴安裝後在 Skill 根目錄執行 `npm --prefix examples/payment-starter test`。另在目標專案以合成資料測試實際改動。
5. 驗收時比對訂單資料庫、重新整理後的畫面與履約次數。分別列出離線測試、測試站、正式環境的證據和缺口。測試未跑、服務未部署或未經實際收單驗證時如實註明。

## 設定與外洩處理

| 環境 | 後端 API | 結帳頁 |
| --- | --- | --- |
| 測試 | `https://payment-api.testing.oen.tw` | `https://{merchantId}.testing.oen.tw` |
| 正式 | `https://payment-api.oen.tw` | `https://{merchantId}.oen.tw` |

- 確認商家已開通線上金流、API 串接及所需付款方式。在各環境 CRM「總設定 → 開發者 → 應援金流設定」分別產生存取 token、設定通知網址與簽章密鑰。API token（如 `OEN_API_TOKEN`）和簽章密鑰分開存在伺服器環境變數或密鑰管理服務，不進前端、App、日誌或版本控制。
- 後端帶 `Authorization: Bearer <token>` 與 `Content-Type: application/json`。有 body 時帶 token 所屬網域的 `merchantId`，GET 不帶。先看 HTTP 狀態，再安全解析 `code`、`data`、`message`。HTTP 200 搭配 `S0000` 表示請求成功，仍須依交易狀態決定履約。404、405 可能是純文字。
- 2026-10-15 起新發 API token 預設有效一年，舊版未設期限者另計。重新產生後新 token 生效，舊 token 最多仍可用 7 天，原到期日或撤銷可能縮短期間。外洩時立即輪替、移除外洩來源、更新全部服務，需立即停用時同步聯絡應援。確認執行中的服務已載入新版本並查詢成功，移除舊值，核對外洩期間的異常扣退款。
- 401 `A0001` 查環境、Bearer 格式、商家權限與 token 是否有效。401 `A0002` 查到期日與輪替重疊期。正式站 403 `Forbidden` 無 `code` 時先查固定出口 IP，測試站不要求綁定。Payment API 的 webhook 密鑰輪替後下一次投遞只用新值，切換時補查漏接的交易。

## 結帳與導回

在消費者按下付款時才建立。下表前三種結帳與兩支 token 扣款／訂閱都必填 `productDetails`，每列有 `productionCode`、`description`、`quantity`、`unit`、`unitPrice`。台幣整數，`currency` 預設 `TWD`。數量為正整數，含折扣運費後的 `Σ(quantity × unitPrice)` 必須等於 `amount`，否則回 400 `V0001`（`PRODUCT_AMOUNT_NOT_MATCH`）。有代開發票時依規格帶姓名、電子郵件與發票欄位。

| POST 路徑 | 保存回應 `data` 欄位 | 相對於結帳頁主機的路徑 | 從呼叫起算 |
| --- | --- | --- | --- |
| `/checkout` | `id`、`transactionHid` | `/checkout/{id}` | 5 分鐘 |
| `/checkout-subscription` | `id`、首期 `transactionHid`、優惠時的 `firstPeriodAmount` | `/checkout/subscription/{id}` | 5 分鐘 |
| `/checkout-schedule` | `id`、`subscriptionHid` | `/checkout/schedule/{id}` | 5 分鐘 |
| `/checkout-token` | 綁卡請求 `id` | `/checkout/subscription/create/{id}` | 10 分鐘 |

- 只有 `/checkout` 可選付款方式。`allowedPaymentMethods` 預設為加開。只收超商用 `{"strictPaymentMethods":true,"allowedPaymentMethods":["cvs"]}`。核對非空清單（`V0004`）、開通及通路（`V0005`）、金額（`V0006`）與幣別（`V0007`）。Apple Pay 須有信用卡選項且裝置符合。
- `successUrl` 不附加結果參數，`failureUrl` 可能帶 `payment_error`，用於顯示提示。以路徑帶商家訂單識別碼，失敗網址避免自帶 `?`。導回只顯示後端查到的狀態，禁止據此出貨。`webhookUrl`、`cancelUrl` 等規格外欄位可能被忽略。

## 防止重複扣款或退款

以下 8 支支援選填 `Idempotency-Key`。上表四支 POST、`POST /token/transactions`、`POST /token/subscriptions`、`POST /refunds/{transactionHid}`、`PUT /subscriptions/{subscriptionHid}`。為每次獨立業務操作生成 1–255 個可見 ASCII 字元（不含空白），在送出前持久保存。相同商家、端點、method、路徑及 body 的同一次操作沿用原 key。不同操作不可共用固定值。`orderId` 本身不防重。沒帶 key 或超過 24 小時都不能依賴回放。

- 已保存的結果可回放（`Idempotency-Replayed: true`）。回放不延長原結帳頁效期，先核對原始時間與交易狀態，勿直接導轉。四支建頁 API 已建單但回應未保存時，5 分鐘後用同 key 重送可能再建一筆。先依訂單、交易或訂閱補查。綁卡無訂單查詢可用，聯絡應援確認。取消結果不明先查訂閱。
- 422 `I0001` 核對請求差異。409 `I0002` 處理中，稍後以原 key、相同請求有限次重試，已有結果不明的扣退款先查證。兩支 token 和退款開始處理且逾 5 分鐘結果未明時可能回 409 `I0003`，用 `detail.resourceId`（P 或 S）或訂單編號查詢。
- 409 `C026`（`PAYMENT_STATUS_UNKNOWN`、`retryable: false`）、連線中斷、逾時或 5xx 都可能已扣退款。停止自動重送，先查原交易、訂閱或訂單全部嘗試。查不到一筆不足以判定失敗。結果未明不可另換 key 或新建訂單重扣，持續不明時附交易編號與時間聯絡應援。只有確認未執行或明確失敗，才依錯誤類型及授權決定下一步。

## 付款通知與履約

1. CRM 的「交易資料回傳網址位置」要能由外部以 HTTPS 443 直達。測試站也會真的投遞。以伺服器端的商家設定決定驗簽模式。已啟用時在 JSON parser 之前取原始 body（Express 先用 `express.raw()`，Next.js App Router 先讀原始請求串流並限制大小），解析 `OenPay-Signature` 的 `t`（Unix 秒）與 `v1`，用完整 `pay_whsec_` 密鑰對 `{t}.{原始 body}` 計算 HMAC-SHA256，以固定時間比較十六進位簽章。缺簽、格式錯誤、時差超過 5 分鐘或驗簽不符回 4xx，不降級。伺服器應有密鑰卻未載入時停止處理、告警並回 5xx。商家明確未啟用時，優先開啟簽章，現有付款通知只觸發回查。
2. 驗簽後核對商家，依 `"evt_" + sha256(JSON.stringify([purpose, merchantId, id, status, success])).slice(0, 32)` 重算事件 ID（雜湊取十六進位，缺值為 `null`，保留 `false`）。`OenPay-Event-Id` 和 `OenPay-Delivery-Attempt` 都未簽，前者與重算值不一致就拒收。不要只用交易 id 或投遞次數去重。
3. 以商家、環境、重算的事件 ID 防重，先將待處理事件可靠寫入資料庫或持久佇列，再於 10 秒內回 2xx。確定已保存的重複事件可回 2xx，保存失敗回 5xx。最多投遞 3 次，3xx 也算失敗。未知 `purpose` 安全略過並回 2xx，不改訂單。
4. 背景工作依下表分流。原子更新業務狀態與待履約紀錄。單次按訂單，月費按訂閱與期數建立唯一約束，讓出貨、寄信、重啟與補查可重跑。若外部作業無法防重且結果未明，先核對再重試。亂序不能讓終態倒退，退款另記。

| `purpose`（9 種） | 處理 |
| --- | --- |
| `charge` | 以 body 的 27 字元 `id` 查 `GET /transactions/{id}`。比對本地交易、`orderId`、期數與該期應付金額，含首期優惠及補扣。只有回查 `charged` 或 `claimed` 且核對相符才履約。`initiated`、`charging` 留待補查，缺 `success` 不代表失敗。 |
| `token` | 無 token 回查 API。核對簽章、原綁卡請求 `id`、`customId`、會員與成功狀態後才在後端安全保存綁卡 token。漏接且無法復原時重新綁卡。 |
| `schedule_subscription`、`subscription_card_changed` | 分別核對排程與換卡，實際收款另看 `charge` 與查款結果。 |
| `refund`、`invoice_issued`、`invoice_voided`（需開啟） | 用 `chargeId` 回查原交易。body 的 `id` 是事件識別碼。分別同步退款與發票狀態。 |
| `subscription_cancelled`、`subscription_retry`（需開啟） | 依 `subscriptionId` 查訂閱，分清取消、已排重扣與重扣用盡。 |

## 定期定額、換卡與存卡

- 信用卡月費依原價 `amount` 收款。若已開通且有傳 `firstPeriodDiscount`，保存回應的 `firstPeriodAmount` 與原價，第一期按實扣額核對，後續按原價。月費 299 元折抵 10% 時，首期 269 元、第二期起 299 元。有優惠但缺實扣額先查證，無優惠時各期按原價。`numberOfPeriods` 省略時不限期，有填至少 2 期。改金額需取消後重建。指定 `paymentInterval` 或首期日選預約定期定額。預設一期失敗後狀態為 `error` 並停止後續扣款，可於 CRM 開啟符合條件者最多重扣 2 次。
- 以 S 開頭的編號呼叫 `GET /subscriptions/{subscriptionHid}` 查訂閱明細。`GET /subscriptions` 列出商店定期購。`PUT /subscriptions/{subscriptionHid}` 用 S 編號與含 `merchantId` 的 body 取消，限 `scheduled`、`ongoing`、`retryScheduled`，取消後不能恢復。
- `POST /subscriptions/{subscriptionHid}/change-card-checkout` 限 CyberSource 收單，除上述三種狀態外也支援 `error`。另用 `requestId` 防重，安全保存首次 `checkoutUrl`（15 分鐘）。409 `C0010` 只回原 `checkoutSessionId`、`expiresAt`，連結遺失需等到期後再用新 `requestId` 建立。換卡不改一般綁卡 token。補扣成功須另查該期 `charge`（`isRetry: true`）再延長權益。
- 綁卡 token 與 API token 分開。`/token/transactions` 及 `/token/subscriptions` 即時首扣看 API 回應，該次不另送付款通知。`T0011` 先核對商家續扣資格，可改單次結帳。`T0012` 是該 token 不適用此商家，請在該商家重綁或走付款頁，勿直接重扣。

## 退款與發票

- `POST /refunds/{transactionHid}` 用 P 開頭的交易編號。先查原交易、通路、`status` 與 `refundAmount`。已付款且未退過才能退款，每筆僅能成功退款一次，部分退款後餘額不能再退，省略 `amount` 是全額。`refunding` 或 409 `M0003`（請款處理中）先等待並回查。
- 信用卡、Apple Pay、LINE Pay 原路退，無需 `remitInfo`。未繳費超商代碼可取消。已付 ATM／超商不能只看 `atm`、`cvs` 就索取帳戶。先核對收款通路，未知請應援確認，勿送退款試探。
- `R0002` 由商家至 PAYUNi 後台辦理。`R0003` 由商家至藍新後台或自行處理。僅確認由應援匯款時，透過安全表單收取 `remitInfo` 的 `bankCode`、`bankName`、`branchCode`、`branchName`、`account`、`accountName`，狀態先為 `refunding`。
- 三支交易查詢的 `invoice` 為 `null` 可能是尚未開立或暫時讀取失敗。核對原單開票狀態，已開票時附合計等於退款金額的 `productDetails`。退款完成與折讓完成分別核對，依發票指南確認測試站能力。

## 測試、上線與對帳

- 離線至少測金額不符、未簽或竄改、保存失敗、重複與亂序事件、工作重啟、漏接補查與同一筆僅履約一次。測試站使用獨立憑證與[官方測試卡](https://developer.oen.tw/developers/test-cards/)，禁止真卡。金額沒有通用成敗門檻。導回 `T0004` 指額度不足，先回查確認。3D 要看 `use3d`、網域與卡別。具交易退款權限者可在測試 CRM 對已取號且待付款的 ATM、超商交易模擬成功或失敗。
- 上線前依[維護說明](MAINTAINERS.md)逐項核對證據，勿代填商家專案的 `oen-launch.json`。執行 `node scripts/doctor.mjs /path/to/project --production` 檢查缺項。這只驗證本機清單。正式 API 要固定出口，Serverless 可用自有 NAT。由商家在正式 CRM「應援金流設定 → 正式環境設定」提交實質交易 HTTPS 網址及最多 3 組單一公開 IP，更多或需網段洽業務。審核後從每個實際出口用獲准的查詢驗證，再切換。另確認通知網址、密鑰、付款方式、排程與告警。
- 定期用 `GET /order/{orderId}/transactions` 補查超過 15 分鐘仍未結案的訂單。結果不保證順序或完整性。按訂閱與期數逐期核對首期實扣與後續原價，每期只履約一次。首期已付仍要查漏接的續期，缺期時另查訂閱和交易明細。每日 `GET /transactions` 以台北建立日成對帶 `start`、`end`，原樣沿用 `page` 到 `null`。400 `V0001`（`INVALID_PAGE_TOKEN`）檢查游標，避免漏頁。列表含非 API 收款及負數調整，核對 P 編號與商家訂單。交易明細的 `transactionId` 是內部 id，`id` 為交易編號。漏單、金額不符或同一應付項目有多筆成功要告警與人工核對，勿自動重退。

## 回答前最後核對
只選本題相關的列，把條件、例外及下一步明寫在答案或程式旁。不要只指向連結。
- 建單與重送要交代送出前保存 key、相同操作重用、未帶無保護、24 小時上限，並列出 I0002 與 I0003 的差異。涉及建頁逾時，點名上表四支路徑與未保存回應的例外。導回不附成功參數，可自行帶訂單編號。V0002、T0001 導回均先回查，排除仍可能收款再取得重新付款意願。
- 通知接收端同時說明未啟用簽章只觸發回查、啟用後缺簽拒收。事件分流要列五種共用開關及未知事件。交付程式時附可重現的輸入與預期值，至少驗有效通知保存後 2xx、缺簽 4xx 不寫入、重送只有一筆工作、儲存失敗 5xx。
- 401 診斷並列 A0001、A0002 及無 code 的 403。測試成敗要核對收單、國外卡設定和測試憑證，官方測試卡僅限測試站。結帳品項說明須含必填、合計與 400 V0001 的訊息判讀。
- 月費說明預約起日與週期、預設失敗停止、CRM 重扣和換卡不改金額。退款即使逾時也須核對已開票品項合計等於退款金額。發票通知須開啟並核對測試站能力。選型先建議公開結帳頁。
