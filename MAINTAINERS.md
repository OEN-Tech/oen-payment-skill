# 本機檢查與版本維護

## 檢查要串接的專案

在 Skill 目錄執行 `node scripts/doctor.mjs /path/to/project`。需要結構化結果時加 `--json`。這支工具只讀專案的 package.json 和呼叫端的環境變數名稱，不掃描原始碼、不載入 .env、不執行專案腳本。請另外找出建立訂單、接收通知、可靠保存與履約的程式，核對它們是否使用同一組訂單識別碼。

加上 `--production` 會再讀商家專案根目錄的 `oen-launch.json`。這是上線前的人工核對清單，與金流端點或環境切換無關。不要填入憑證、交易明細或內部網址。只在確認下列證據後由負責人逐一把對應值改成 true，AI 不得代填。

```json
{
  "merchantApproved": false,
  "fixedEgress": false,
  "credentials": false,
  "verifiedDelivery": false,
  "durableInbox": false,
  "reconciledOrders": false,
  "safeRetries": false,
  "refundPlan": false
}
```

- `merchantApproved` 應援已核准交易網站、商家、API 與要使用的付款方式。
- `fixedEgress` 已從實際後端確認固定出口，CRM 顯示設定完成，唯讀查詢也成功。
- `credentials` 正式與測試分離，伺服器載入的設定正確，有輪替及緊急停用紀錄。
- `verifiedDelivery` HTTPS 可接收簽章通知，已驗證原始內容、時間戳和密鑰輪替。
- `durableInbox` 寫入失敗不回成功，重啟可接續，重送與亂序仍只履約一次。
- `reconciledOrders` 已核對訂單及金額，測過漏通知補查與對帳。
- `safeRetries` 同一次操作沿用原 key，扣退款結果不明時會停止重送並查證。
- `refundPlan` 已確認通路、退費、開票及退款異常的處置。

回傳碼 0 表示指定的本機檢查通過，1 表示偵測到可疑的公開變數名稱或正式清單未齊，2 表示參數或檔案不正確。即使 `ready=true` 也只代表人工確認欄位完整，上線、扣款與退款仍需另行授權。每次更換主機、憑證或修改收款流程後，重新核對受影響的項目。

## 更新離線文件

從同一個乾淨的文件站提交產生正式網址版本的網站和文件匯出目錄。維護者在文件站目錄執行以下指令，OUT 指向本次新建的空目錄。

```bash
OUT=$(mktemp -d)
npm ci
npm --prefix assistant ci
npm run test:contract
npm run build:prod
git diff --exit-code -- public/openapi src/content/docs/api
npm run assistant:export-docs -- --dist dist-prod --out "$OUT" --source-commit "$(git rev-parse HEAD)"
```

接著到 Skill 目錄執行以下指令，DIST 指向剛建好的 dist-prod 絕對路徑。

```bash
bash scripts/sync-docs.sh "$OUT" "$DIST"
node scripts/verify.mjs
node --test scripts/*.test.mjs
git diff --stat
```

同步工具在暫存目錄驗證文件及相對連結，收錄 api、developers、products 和 start，排除 ai 自介。版本資訊與公開檔案 SHA-256 放在 `references/snapshot.json`。同步不會改寫主指令、手寫說明或評測。若公開端點、事件或錯誤碼有異動，核對產品可用範圍，更新 `scripts/contract.mjs`、Skill 規則及評分條件。另在 MCP 專案使用同一個 OUT 執行 `npm run sync-docs -- "$OUT"`，重跑測試並重建安裝檔。

## 驗收與發布

1. 在乾淨專案載入這版 Skill，用 `evals/trigger_eval.json` 逐題檢查是否觸發。用 `evals/evals.json` 的 prompt 跑隔離對話，依 expectations 逐條核對並記錄模型版本、失敗題號和輸出。P0 錯答先修正再發布。CI 驗證題庫結構、關鍵規則及檔案一致性，無法代替模型實測。
2. 範例目錄跑 `npm ci`、`npm run typecheck`、`npm test`、`npm run demo`、`npm run test:next`。只用合成資料。驗收時包含簽章錯誤、儲存失敗、重複與亂序事件、漏通知以及結果不明的扣退款。
3. 在已提交的乾淨版本執行 `node scripts/package.mjs`，以 `(cd dist && shasum -a 256 -c ./*.sha256)` 驗證檔案後，在空目錄解壓縮、重跑 `node oen-payment/scripts/verify.mjs`。只封裝 Git 已提交的指定路徑。
4. `node scripts/verify.mjs --live` 僅對公開站讀取 llms.txt、llms-full.txt 和 OpenAPI。文件站尚未部署時會標示差異，先核對部署版本，不要藉由更新摘要跳過差異。每週一及手動觸發的工作流程也會檢查。
5. 完成範例整合、網站上線、模型驗收與發布核准後，由維護者在通過驗證的提交建立對應 VERSION 的 v 開頭版本標籤。標籤流程重新檢查網站及範例，通過後才建立 GitHub Release。一般 push、PR 及手動檢查不發布。
