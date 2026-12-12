import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkout, manage, refund } from "./actions.ts";
import { receive } from "./http.ts";
import { lookup, reconcile, report, worker } from "./ledger.ts";
import { mock, signed } from "./mock.ts";
import { config, openStore } from "./store.ts";

const dir = mkdtempSync(join(tmpdir(), "oen-demo-"));
const c = config({ OEN_MODE: "mock", OEN_DB: join(dir, "demo.sqlite") });
const db = openStore(c);
const fake = mock(db, c);
const s = { db, c, api: fake.api };
try {
  const first = await checkout(s, "BOOK");
  await checkout(s, "MONTH", true);
  for (const id of ["BOOK", "MONTH"]) {
    const ref = lookup(db, id).firstId!;
    fake.save(ref, { ...fake.read(ref), status: "claimed" });
    if (id === "MONTH") continue; // 故意漏一筆通知，稍後用 reconcile 找回。
    for (const status of ["claimed", "claimed", "charging"]) {
      const req = new Request("http://localhost/webhook", signed({
        purpose: "charge", merchantId: c.merchantId, id: ref, status, ...(status === "claimed" && { success: true }),
      }));
      assert.equal((await receive(req, c, db)).status, 204);
    }
  }
  assert.deepEqual(await worker(s), { checked: 2, pending: 0 });
  assert.equal(report(db).grants.length, 1);
  assert.deepEqual((await reconcile(s)).review, []);
  assert.equal(report(db).grants.length, 2);
  await manage(s, "MONTH", true);
  await manage(s, "MONTH");
  await refund(s, "BOOK", first.transactionHid!);
  assert.deepEqual((await reconcile(s)).review, []);
  const result = report(db);
  assert.equal(result.grants.filter(g => g.active).length, 1);
  console.log("離線驗證通過。單次訂單已退款，訂閱已取消，已付的第一期仍有效。");
  console.log(JSON.stringify(result, null, 2));
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
