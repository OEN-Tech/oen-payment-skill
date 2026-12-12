import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { once } from "node:events";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkout, manage, refund } from "../src/actions.ts";
import { testingApi, type Api, type Payload } from "../src/api.ts";
import { app } from "../src/express.ts";
import { receive } from "../src/http.ts";
import { lookup, reconcile, report, worker } from "../src/ledger.ts";
import { mock, signed } from "../src/mock.ts";
import { config, openStore } from "../src/store.ts";

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 2) });
  const dir = mkdtempSync(join(tmpdir(), "oen-test-"));
  const c = config({ OEN_DB: join(dir, "local.sqlite") });
  const db = openStore(c);
  const fake = mock(db, c);
  const s = { db, c, api: fake.api };
  function post(body: Payload) {
    return receive(new Request("http://localhost/webhook", signed({ merchantId: "demo", ...body })), c, db);
  }
  t.after(() => {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { c, db, fake, s, post };
}

test("Express 收原始位元組、拒絕過期或偽造通知、重送和亂序不重複交付", async t => {
  const { c, db, fake, s } = setup(t);
  Object.assign(process.env, { OEN_DB: c.path, OEN_MODE: "mock" });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const url = "http://127.0.0.1:" + addr.port;
  await checkout(s, "A");
  const id = lookup(db, "A").firstId!;
  const base = { id, merchantId: "demo", purpose: "charge", orderId: "A", amount: 300 };
  const ok = { ...base, status: "claimed", success: true };
  const valid = signed(ok);
  const send = (body: RequestInit) => fetch(url + "/webhook", body).then(res => res.status);
  assert.equal((await fetch(url + "/refund", valid)).status, 404);
  assert.equal(await (await fetch(url + "/return?status=claimed")).text(), "付款結果以商家回查為準。");
  assert.equal(await send({ ...valid, headers: { "content-type": "application/json" } }), 400);
  assert.equal(await send({ ...valid, body: JSON.stringify(ok) }), 400);
  assert.equal(await send({ ...valid, headers: { ...valid.headers, "oenpay-event-id": "evt_fake" } }), 400);
  for (const diff of [-301, 301]) assert.equal(await send(signed(ok, Date.now() / 1000 + diff)), 400);
  assert.equal(await send(signed({ ...ok, merchantId: "other" })), 400);
  assert.equal(report(db).inbox.length, 0);
  const earlier = signed({ ...base, status: "charging" });
  assert.equal(await send(earlier), 204);
  assert.equal((await worker(s)).pending, 1);
  assert.equal(await send(valid), 204);
  assert.equal((await worker(s)).pending, 2);
  assert.equal(report(db).grants.length, 0);
  fake.save(id, { ...fake.read(id), status: "claimed" });
  await Promise.all([worker(s), worker(s)]);
  assert.equal(await send(valid), 204);
  assert.equal(await send(earlier), 204);
  assert.equal((await worker(s)).checked, 0);
  assert.equal(report(db).inbox[0]?.total, 2);
  assert.equal(report(db).grants.length, 1);
  assert.equal(report(db).charges[0]?.status, "claimed");
});

test("寫入失敗回 503。重啟後讀取待處理事件，資料不一致或查詢中斷時保留", async t => {
  const { c, db, fake, s, post } = setup(t);
  await checkout(s, "B");
  const id = lookup(db, "B").firstId!;
  const data = { id, purpose: "charge", status: "charged" };
  db.exec("PRAGMA query_only = ON");
  assert.equal((await post(data)).status, 503);
  db.exec("PRAGMA query_only = OFF");
  assert.equal(report(db).inbox.length, 0);
  assert.equal((await post(data)).status, 204);
  const correct = { ...fake.read(id), status: "charged" };
  db.close();
  const restarted = openStore(c);
  t.after(() => restarted.close());
  const provider = mock(restarted, c);
  const back = { db: restarted, c, api: provider.api };
  await worker({ ...back, api: async () => { throw new Error(); } });
  for (const mismatch of [{ amount: 299 }, { orderId: "X" }, { transactionId: "0".repeat(27) }, { action: "subscription" }]) {
    provider.save(id, { ...correct, ...mismatch });
    assert.equal((await worker(back)).pending, 1);
    assert.equal(report(restarted).grants.length, 0);
  }
  provider.save(id, correct);
  assert.equal((await worker(back)).pending, 0);
  assert.equal(report(restarted).grants.length, 1);
});

test("建單回應遺失後不換 key，過 24 小時仍先對帳，重複成功轉人工", async t => {
  const { s, db, fake } = setup(t);
  let calls = 0;
  const lost: Api = async (...args) => {
    calls++;
    await fake.api(...args);
    throw new Error("timeout");
  };
  await assert.rejects(checkout({ ...s, api: lost }, "C"));
  t.mock.timers.tick(25 * 3600_000);
  await assert.rejects(checkout({ ...s, api: lost }, "C"));
  assert.equal(calls, 1);
  assert.deepEqual((await reconcile(s)).review, []);
  const id = lookup(db, "C").firstId!;
  const t1 = { ...fake.read(id), status: "claimed" };
  fake.save(id, t1);
  const other = "z".repeat(27);
  fake.save(other, { ...t1, id: "P" + "z".repeat(16), transactionId: other });
  assert.deepEqual((await reconcile(s)).review, ["C"]);
  assert.equal(report(db).grants.length, 1);
});

test("月費各期只交付一次，換卡與發票本身不交付，取消與重試要回查", async t => {
  const { s, db, fake, post } = setup(t);
  const writes: Parameters<Api>[] = [];
  s.api = async (...args) => {
    if (args[1]) writes.push(args);
    return fake.api(...args);
  };
  const created = await checkout(s, "D", true);
  assert.deepEqual(await checkout(s, "D", true), created);
  await assert.rejects(checkout(s, "D"));
  assert.match(created.checkoutUrl, /\/checkout\/subscription\//);
  const id = lookup(db, "D").firstId!;
  const initial = { ...fake.read(id), status: "charged", invoice: { invoiceStatus: "issued" } };
  fake.save(id, initial);
  await post({ purpose: "invoice_issued", id: "invoice#1", chargeId: id });
  await worker(s);
  assert.equal(report(db).charges[0]?.invoice, "issued");
  assert.equal(report(db).grants.length, 0);
  const subscriptionId = lookup(db, "D").sub;
  await manage(s, "D", true);
  await manage(s, "D", true);
  await post({ purpose: "subscription_card_changed", id: "card1", subscriptionId });
  await post({ purpose: "future", id: "other" });
  await worker(s);
  assert.equal(report(db).grants.length, 0);
  const second = "g".repeat(27);
  fake.save(second, { ...initial, transactionId: second, id: "P" + "x".repeat(16), period: 2 });
  await reconcile(s);
  await reconcile(s);
  assert.equal(report(db).grants.length, 2);
  const third = "h".repeat(27);
  fake.save(third, { ...initial, transactionId: third, id: "P" + "y".repeat(16), period: 2 });
  assert.deepEqual((await reconcile(s)).review, ["D"]);
  assert.equal(report(db).grants.length, 2);
  await manage(s, "D");
  assert.equal(lookup(db, "D").subStatus, "cancelled");
  await assert.rejects(manage(s, "D"));
  assert.equal(writes.length, 3);
  assert(writes[0]?.[3] && writes[1]?.[2]?.requestId && !writes[1]?.[3] && writes[2]?.[3]);
  assert.deepEqual(writes[2]?.[2], { merchantId: "demo" });
  assert.doesNotMatch(JSON.stringify(report(db)), /secret|checkoutUrl/);
});

test("退款限已核對的原信用卡交易，回應遺失不重退，舊通知不恢復權益", async t => {
  const { s, db, fake, post } = setup(t);
  const { transactionHid } = await checkout(s, "E");
  const id = lookup(db, "E").firstId!;
  const paid = { ...fake.read(id), status: "charged", invoice: null };
  fake.save(id, paid);
  await reconcile(s);
  fake.save(id, { ...paid, paymentMethod: "atm" });
  await assert.rejects(refund(s, "E", transactionHid!));
  fake.save(id, paid);
  let writes = 0;
  s.api = async (...args) => {
    const result = await fake.api(...args);
    if (args[1]) {
      writes++;
      assert(args[3] && args[2]?.productDetails);
      throw new Error("timeout");
    }
    return result;
  };
  await assert.rejects(refund(s, "E", transactionHid!));
  await assert.rejects(refund(s, "E", transactionHid!));
  assert.equal(writes, 1);
  await post({ purpose: "refund", id: "refund#1", chargeId: id });
  await worker(s);
  fake.save(id, paid);
  await post({ purpose: "charge", status: "charged", id });
  await worker(s);
  assert.equal(report(db).grants[0]?.active, 0);
  assert.equal(report(db).charges[0]?.refunded, 300);
});

test("拒絕正式環境與共用資料庫，測試站只用指定主機，錯誤內容不外洩", async t => {
  const { c } = setup(t);
  assert.equal(statSync(c.path).mode & 0o077, 0);
  assert.throws(() => config({ OEN_MODE: "production" }));
  assert.throws(() => config({ OEN_MODE: "testing" }));
  assert.throws(() => testingApi(c));
  const testing = config({ OEN_MODE: "testing", OEN_DB: c.path, OEN_MERCHANT_ID: "demo",
    OEN_PAYMENT_WEBHOOK_SECRET: "pay_whsec_" + "a".repeat(64), OEN_API_TOKEN: "fake",
    OEN_RETURN_ORIGIN: "https://shop.invalid", OEN_TEST_NAME: "測試", OEN_TEST_EMAIL: "test@example.com" });
  assert.equal(testing.payer.userName, "測試");
  assert.equal(testing.payer.userEmail, "test@example.com");
  assert.throws(() => openStore(testing));
  const api = testingApi(testing, async (input, init) => {
    assert.equal(input, "https://payment-api.testing.oen.tw/checkout");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fake");
    return Response.json({ code: "I0003", message: "fake" }, { status: 409 });
  });
  await assert.rejects(api("/checkout", "POST", {}), { message: "HTTP 409 I0003" });
});

test("退款或取消通知先於查詢結果時保留，部分退款轉人工", async t => {
  const { s, db, fake, post } = setup(t);
  await checkout(s, "F", true);
  const id = lookup(db, "F").firstId!;
  const original = { ...fake.read(id), status: "charged" };
  fake.save(id, original);
  await reconcile(s);
  const sub = lookup(db, "F").sub!;
  await post({ purpose: "refund", id: "refund#2", chargeId: id });
  await post({ purpose: "subscription_cancelled", id: "cancel#2", subscriptionId: sub });
  assert.equal((await worker(s)).pending, 2);
  fake.save(sub, { ...fake.read(sub), status: "cancelled" });
  fake.save(id, { ...original, status: "refunded", refundAmount: 1 });
  assert.equal((await worker(s)).pending, 1);
  assert.deepEqual((await reconcile(s)).review, ["F"]);
  assert.equal(report(db).grants[0]?.active, 1);
  fake.save(id, { ...original, status: "refunded", refundAmount: 300 });
  assert.equal((await worker(s)).pending, 0);
  assert.equal(report(db).grants[0]?.active, 0);
});

test("換卡回應無法確認時沿用原操作，絕不替換 requestId 重建", async t => {
  const { s, db, fake } = setup(t);
  await checkout(s, "G", true);
  const id = lookup(db, "G").firstId!;
  fake.save(id, { ...fake.read(id), status: "claimed" });
  await reconcile(s);
  let posts = 0;
  s.api = async (...args) => {
    if (!args[1]) return fake.api(...args);
    assert(args[2]?.requestId && !args[3]);
    posts++;
    throw new Error("C0010");
  };
  await assert.rejects(manage(s, "G", true));
  await assert.rejects(manage(s, "G", true));
  assert.equal(posts, 1);
  assert.equal((await reconcile(s)).pending.length, 1);
});

for (const path of ["worker", "reconcile"]) {
  test(path + " 僅已核對信用卡全額退款可停權，其他通路保留權益待查", async t => {
    const { db, fake, s, post } = setup(t);
    const cases = [
      ["Apple", "applePay", "refunded"], ["Missing", undefined, "refundedPostPayout"],
      ["Card", "card", "refundedPostPayout"],
    ] as const;
    for (const [orderId, paymentMethod] of cases) {
      await checkout(s, orderId);
      const id = lookup(db, orderId).firstId!;
      fake.save(id, { ...fake.read(id), status: "charged", paymentMethod });
    }
    await reconcile(s);
    assert.equal(report(db).grants.filter(row => row.active).length, 3);
    for (const [id, , status] of cases) {
      const ref = lookup(db, id).firstId!;
      fake.save(ref, { ...fake.read(ref), status, refundAmount: 300 });
      if (path === "worker") {
        assert.equal((await post({ purpose: "refund", id: "refund#" + ref, chargeId: ref, status })).status, 204);
      }
    }
    if (path === "worker") assert.deepEqual(await worker(s), { checked: 3, pending: 2 });
    else assert.deepEqual((await reconcile(s)).review.sort(), ["Apple", "Missing"]);
    assert.deepEqual(report(db).grants.filter(row => row.active).map(row => row.orderId).sort(), ["Apple", "Missing"]);
    assert.deepEqual(report(db).charges.filter(row => row.refunded).map(row => row.orderId), ["Card"]);
  });
}

for (const source of ["notification", "cancel"]) {
  test(source + " 取消已抵達而查詢落後時，通知與補查都不得新增權益", async t => {
    const { db, fake, s, post } = setup(t);
    await checkout(s, "Monthly", true);
    const ref = lookup(db, "Monthly").firstId!;
    const first = { ...fake.read(ref), status: "claimed" };
    fake.save(ref, first);
    assert.deepEqual((await reconcile(s)).review, []);
    const subscriptionId = lookup(db, "Monthly").sub!;
    const latest = fake.read(subscriptionId);
    assert.equal(latest.status, "ongoing");
    if (source === "notification") {
      assert.equal((await post({ purpose: "subscription_cancelled", id: "cancelled", subscriptionId })).status, 204);
    } else {
      // 取消已成功，GET 暫時仍回傳先前狀態。
      s.api = async (...args) => {
        const data = await fake.api(...args);
        if (args[1] === "PUT") fake.save(subscriptionId, latest);
        return data;
      };
      await assert.rejects(manage(s, "Monthly"));
    }
    const second = "q".repeat(27);
    fake.save(second, { ...first, transactionId: second, id: "P" + "r".repeat(16), period: 2 });
    await post({ purpose: "charge", id: second, status: "claimed", success: true });
    for (const status of ["ongoing", "cancelled"]) {
      fake.save(subscriptionId, { ...latest, status });
      assert((await worker(s)).pending >= 1);
      assert.deepEqual((await reconcile(s)).review, ["Monthly"]);
      assert.deepEqual(report(db).grants.map(g => [g.period, g.active]), [[1, 1]]);
    }
  });
}

test("取消後才查到或同一期重複成功，仍保存可人工核對的交易編號", async t => {
  const { s, db, fake } = setup(t);
  await checkout(s, "Repeated", true);
  const ref = lookup(db, "Repeated").firstId!;
  const first = { ...fake.read(ref), status: "claimed" };
  fake.save(ref, first);
  await reconcile(s);
  const duplicate = "P" + "b".repeat(16);
  fake.save("b".repeat(27), { ...first, transactionId: "b".repeat(27), id: duplicate });
  assert.deepEqual((await reconcile(s)).review, ["Repeated"]);
  assert(report(db).charges.some(row => row.hid === duplicate));
  await manage(s, "Repeated");
  const late = "P" + "l".repeat(16);
  fake.save("l".repeat(27), { ...first, transactionId: "l".repeat(27), id: late, period: 2 });
  assert.deepEqual((await reconcile(s)).review, ["Repeated"]);
  assert(report(db).charges.some(row => row.hid === late));
  assert.deepEqual(report(db).grants.map(g => [g.period, g.active]), [[1, 1]]);
  assert.deepEqual(await refund(s, "Repeated", late), { refunded: true });
  assert.deepEqual(report(db).grants.map(g => [g.period, g.active]), [[1, 1]]);
});

test("補回建單識別碼與操作結果須同時寫入，寫入失敗後重啟仍能找回", async t => {
  const { s, db, fake, c } = setup(t);
  const lost: Api = async (...args) => {
    await fake.api(...args);
    throw new Error("timeout");
  };
  await assert.rejects(checkout({ ...s, api: lost }, "Recovery"));
  db.exec(`CREATE TEMP TRIGGER fail_recover BEFORE UPDATE ON operations
    WHEN NEW.state='recovered' BEGIN SELECT RAISE(ABORT, 'write failed'); END`);
  assert.deepEqual((await reconcile(s)).review, ["Recovery"]);
  assert.equal(lookup(db, "Recovery").firstId, null);
  db.close();
  const restarted = openStore(c);
  t.after(() => restarted.close());
  const recovered = { db: restarted, api: mock(restarted, c).api, c };
  assert.deepEqual(await reconcile(recovered), { checked: 1, pending: [], review: [] });
  assert(lookup(restarted, "Recovery").firstId);
  assert.equal(report(restarted).operations[0]?.state, "recovered");
  await assert.rejects(checkout(recovered, "Recovery"));
});

for (const outcome of ["rejected", "unknown"]) {
  test("取消遇到 " + outcome + " 時不自動重送，僅明確拒絕後可手動另開操作", async t => {
    const { db, fake, s, c } = setup(t);
    await checkout(s, "Cancel", true);
    const ref = lookup(db, "Cancel").firstId!;
    const first = { ...fake.read(ref), status: "charged" };
    fake.save(ref, first);
    await reconcile(s);
    const keys: string[] = [];
    const error = testingApi({ ...c, testing: true, token: "mock" }, async () =>
      Response.json({ code: "V0002", message: "INVALID_STATUS", data: {} }, { status: outcome === "rejected" ? 400 : 500 }));
    s.api = async (...args) => {
      if (args[1] === "PUT") {
        keys.push(args[3]!);
        if (keys.length === 1) return error(...args);
      }
      return fake.api(...args);
    };
    await assert.rejects(manage(s, "Cancel"));
    fake.save("m".repeat(27), { ...first, transactionId: "m".repeat(27), id: "P" + "m".repeat(16), period: 2 });
    const result = await reconcile(s);
    assert.equal(keys.length, 1);
    if (outcome === "rejected") {
      assert.deepEqual(result.pending, []);
      assert.deepEqual(result.review, []);
      assert.equal(report(db).grants.length, 2);
      assert(report(db).operations.some(row => row.state === "rejected"));
      assert.deepEqual(await manage(s, "Cancel"), { cancelled: true });
      assert.equal(keys.length, 2);
      assert.notEqual(keys[0], keys[1]);
    } else {
      assert.equal(result.pending.length, 1);
      assert.deepEqual(result.review, ["Cancel"]);
      assert.equal(report(db).grants.length, 1);
      await assert.rejects(manage(s, "Cancel"));
      assert.equal(keys.length, 1);
    }
  });
}

test("舊查詢晚到不覆蓋較新的發票作廢結果，允許後續重新開立", async t => {
  const { db, s, fake, post } = setup(t);
  await checkout(s, "Invoice");
  const ref = lookup(db, "Invoice").firstId!;
  const issued = { ...fake.read(ref), status: "claimed", invoice: { invoiceStatus: "issued" } };
  fake.save(ref, issued);
  await reconcile(s);
  const stale: Api = async (...args) => {
    const response = await fake.api(...args);
    if (args[0] === "/transactions/" + ref) {
      fake.save(ref, { ...issued, invoice: { invoiceStatus: "voided" } });
      await post({ purpose: "invoice_voided", id: "invoice#voided", chargeId: ref });
      assert.equal((await worker(s)).pending, 0);
    }
    return response;
  };
  await reconcile({ ...s, api: stale });
  assert.equal(report(db).charges[0]?.invoice, "voided");
  fake.save(ref, issued);
  await reconcile(s);
  assert.equal(report(db).charges[0]?.invoice, "issued");
});
