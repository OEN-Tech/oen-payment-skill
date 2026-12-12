# 應援金流 Skill 2.0

讓 Claude Code、Codex 或 Cursor 在你的專案串接 [OEN Payment API](https://developer.oen.tw/api/)。可以先請 AI 檢查現有訂單流程，用模擬交易驗證「消費者付一次，訂單只出貨一次」，再接測試站。閱讀文件和執行離線檢查都不需要商家帳號或金鑰。

## 安裝到本機

選一個工具，把整個專案放到下表的 `oen-payment` 目錄。個人安裝可跨專案使用，專案安裝則從該專案根目錄操作。保留 `SKILL.md`、`references/` 和 `scripts/` 的相對位置，避免同時安裝多份同名技能。

| 工具與官方說明 | 個人目錄 | 專案目錄 | 在新對話中指定 |
| --- | --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/skills/oen-payment` | `.claude/skills/oen-payment` | `/oen-payment` |
| [Codex](https://developers.openai.com/codex/skills/) | `~/.agents/skills/oen-payment` | `.agents/skills/oen-payment` | `$oen-payment` |
| [Cursor](https://cursor.com/docs/context/skills) | `~/.cursor/skills/oen-payment` | `.cursor/skills/oen-payment` | 在 Agent 中輸入 `/` 選擇 `oen-payment` |

例如在 macOS 或 Linux 安裝給 Codex。其他工具替換第一行的安裝目錄。離線腳本使用 Node.js 22.18.0 以上版本，建議 Node.js 24。

```bash
skill_dir="$HOME/.agents/skills/oen-payment"
git clone https://github.com/OEN-Tech/oen-payment-skill.git "$skill_dir"
cd "$skill_dir"
cat VERSION
node scripts/verify.mjs
```

回到商店專案開新對話，請 AI 讀取 `oen-payment` 的 `SKILL.md` 與 `references/docs/manifest.json`，回報安裝位置與文件來源版本。未自動載入時，可指定上表的技能或直接提供本機檔案路徑。

## 第一次串接

先用下列提示檢視專案。若只是要解釋錯誤碼或評估架構，說明不需要改檔即可。

> 請用應援金流 Skill 讀這個專案的訂單、路由與測試，找出適合接付款的位置。先不要改檔，不要讀 .env 或呼叫外部 API。說明缺少的後端、狀態保存、通知與對帳機制。

在商店專案根目錄也能直接執行下面的檢查。`skill_dir` 使用前一步的實際安裝位置。

```bash
node "$skill_dir/scripts/doctor.mjs" .
```

這個指令會讀取 `package.json` 判斷框架，檢查當前程序中是否有疑似把敏感資料公開到前端的變數名稱，不讀取 `.env` 或輸出金鑰值。它不會連線或修改專案，也無法證明後端、金鑰與收款功能已啟用。

接著可以請 AI 實作，以下任選一個情境。

> 用現有後端串接應援單次付款，只收超商。依訂單計算金額，簽章驗證並保存通知後才回覆。用合成交易測試取號、已付、重複通知、漏通知與重啟，檢查重新整理後的狀態和出貨次數。先不要連測試站。

> 用應援定期定額做每月 300 元、共 12 期的會員方案。測試扣款失敗、換卡和補扣。只有查到該期收款成功才能延長權益。

> 檢查應援扣款收到 C026 和退款中斷時的重試邏輯。找出可能重扣或重退的位置，先寫離線回歸測試。

### 執行 TypeScript 範例

若安裝包內有 `examples/payment-starter/`，先看該目錄的 `README.md`。範例使用 Express 或 Next.js，預設 `OEN_MODE=mock`，可觀察建單、通知、回查與補查。安裝依賴需要套件來源，後續模擬測試不需要金流憑證。

```bash
cd "$skill_dir/examples/payment-starter"
npm ci --ignore-scripts
npm run typecheck
npm test
npm run demo
```

需要檢查 Next.js 路由時再執行 `npm run test:next`。範例僅用於本機及測試站，正式系統仍需依自己的身分驗證、資料庫和履約方式整合。沒有範例目錄時，可直接依[快速開始](references/docs/developers/quickstart.md)和[付款通知](references/docs/developers/webhooks.md)在原專案建立測試。

## 從離線測試到正式收款

1. **先確認產品。** [選擇收款方式](references/docs/start/choose.md)說明結帳頁、定期定額及綁卡。Embed、Subscription API、WooCommerce 外掛需另行開通。請勿在自己的程式收集完整卡號或安全碼。[Payment MCP](https://developer.oen.tw/ai/mcp/) 僅供內部測試。
2. **連接測試站。** 取得商家測試環境，分別設定伺服器 API token、通知密鑰與 HTTPS 接收網址。使用 `payment-api.testing.oen.tw` 和[官方測試卡](https://developer.oen.tw/developers/test-cards/)，不可輸入真卡。測試 CRM 可依權限模擬待付款 ATM 和超商交易。測試通知會真的送達已設定的網址，請隔離出貨、寄信和正式資料。
3. **驗證結果。** 導回成功頁只顯示訂單查詢結果。核對通知驗簽、可靠保存、回查訂單與金額、重複或亂序投遞、付款結果未明及退款通路。每次獨立操作保存自己的 `Idempotency-Key`，不確定是否已扣退款時，先查原交易。
4. **檢查上線條件。** 按[清單](references/docs/developers/go-live.md)逐項驗證。正式 `payment-api.oen.tw` 需核准[固定出口 IP](references/docs/developers/ip-allowlist.md)與實質交易網址。從實際出口用獲准的查詢確認，再驗證正式通知、補查與每日對帳。
5. **記錄人工確認。** 依[維護說明](MAINTAINERS.md)核實商店專案的 `oen-launch.json`，只記錄檢查結果，不放憑證或交易明細。在商店根目錄跑 `node "$skill_dir/scripts/doctor.mjs" . --production --json` 可列出缺項。此選項只檢查本機紀錄，不會切換環境、發送交易或授權上線。

**金鑰只放後端。** 不要把 API token、綁卡 token 或簽章密鑰貼進對話、前端、App、日誌或版本控制。Payment API token 重新產生後，舊值最多仍可用 7 天。若外洩請[立即輪替](references/docs/developers/authentication.md)、更新並確認所有服務、移除外洩來源及查核異常交易。需要立即停用時同步聯絡應援。付款通知密鑰輪替後的下一次投遞只用新值。

## 更新與驗證

已用 Git 安裝的使用者可在原目錄更新，包含從舊版升級。先看遠端、分支與本機修改，確認為官方來源且沒有要保留的改動才繼續。若無法快轉，保留原目錄，另行比對差異。

```bash
cd "$skill_dir"
git remote get-url origin
git status --short --branch
git pull --ff-only
git rev-parse --short HEAD
cat VERSION
node scripts/verify.mjs
```

使用發行壓縮檔時，從[版本頁面](https://github.com/OEN-Tech/oen-payment-skill/releases)選擇已發布的相同版本檔案與 `.sha256`。先用 `shasum -a 256 -c 檔名.sha256` 核對，再解到空目錄執行驗證，保留原本的專案修改。更新後重開對話並確認載入新版本。技能更新不會改寫已產生的付款程式，舊專案請重新審查驗簽、重試與退款邏輯。

- [文件索引](references/docs/INDEX.md)與 [OpenAPI](references/payment-api.json)收錄 39 頁及 14 支公開操作。[來源版本](references/docs/manifest.json)與[快照](references/snapshot.json)供比對。
- `node scripts/verify.mjs` 離線檢查文件、契約與題庫。`--live` 只連線比對[公開文件站](https://developer.oen.tw)的 OpenAPI 與兩份 AI 文字檔，不會測試商家金流。
- [情境與評分條件](evals/evals.json)和[觸發題](evals/trigger_eval.json)供評審實際回答。格式檢查通過不代表模型評測通過。文件更新與發行流程見[維護說明](MAINTAINERS.md)。

[MIT 授權](LICENSE)
