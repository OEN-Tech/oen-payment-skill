import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { atomic, check, hid, order, sid, tid } from "./store.ts";
import { confirmRefund, lookup, paid, query, refunded, subscription, type Store } from "./ledger.ts";
import { ApiError, charge, type Payload } from "./api.ts";

const amount = 300;
function items(action: string) {
  return [{ productionCode: action, description: action === "onetime" ? "電子書" : "月費",
    unit: "份", quantity: 1, unitPrice: amount }];
}

// 先登記操作再送出。無回應時保留原 key，交由 reconcile 回查，禁止自動重送。
function reserve(db: DatabaseSync, op: string, path: string, body: Payload) {
  const digest = createHash("sha256").update(JSON.stringify([path, body])).digest("hex");
  const key = randomUUID();
  const inserted = db.prepare("INSERT INTO operations(op,requestId,digest,created) VALUES (?,?,?,?) ON CONFLICT(op) DO NOTHING")
    .run(op, key, digest, Date.now());
  const row = db.prepare("SELECT * FROM operations WHERE op=?").get(op);
  check(row && digest === row.digest);
  if (!inserted.changes) check(row.state === "confirmed");
  return { fresh: !!inserted.changes, key: String(row.requestId), created: Number(row.created) };
}

export async function checkout({ db, api, c }: Store, id: string, monthly = false) {
  const action = monthly ? "subscription" : "onetime";
  db.prepare("INSERT INTO orders(orderId,action,amount,customId) VALUES (?,?,?,?) ON CONFLICT(orderId) DO NOTHING")
    .run(order.parse(id), action, amount, randomUUID());
  const original = lookup(db, id);
  check(original.action === action && original.amount === amount);
  const path = monthly ? "/checkout-subscription" : "/checkout";
  const body = {
    merchantId: c.merchantId, orderId: id, customId: original.customId, currency: "TWD", amount,
    ...c.payer, productDetails: items(action), successUrl: c.origin + "/return", failureUrl: c.origin + "/return",
    ...(monthly ? { numberOfPeriods: 12 } : { strictPaymentMethods: true, allowedPaymentMethods: ["card"] }),
  };
  const op = "create:" + id;
  const saved = reserve(db, op, path, body);
  if (saved.fresh) {
    const t = z.object({ id: tid, transactionHid: hid }).parse(await api(path, "POST", body, saved.key));
    atomic(db, () => {
      db.prepare("UPDATE orders SET firstId=?, firstHid=? WHERE orderId=? AND firstId IS NULL")
        .run(t.id, t.transactionHid, id);
      const o = lookup(db, id);
      check(o.firstId === t.id && o.firstHid === t.transactionHid);
      db.prepare("UPDATE operations SET state='confirmed' WHERE op=?").run(op);
    });
  }
  const o = lookup(db, id);
  check(o.firstId && Date.now() < saved.created + 300_000);
  const url = c.testing ? "https://" + c.merchantId + ".testing.oen.tw" : "https://checkout.invalid";
  return { transactionHid: o.firstHid, checkoutUrl: url + "/checkout/" + (monthly ? "subscription/" : "") + o.firstId };
}

export async function refund(s: Store, id: string, humanId: string) {
  const { db, api, c } = s;
  const o = lookup(db, order.parse(id));
  const row = db.prepare("SELECT * FROM charges WHERE orderId=? AND hid=?").get(id, hid.parse(humanId));
  check(row && o.amount === amount && ["claimed", "charged"].includes(String(row.status)));
  const t = await query(s, String(row.tid));
  check(t.id === humanId && t.action === o.action && t.orderId === id && t.amount === amount);
  check(paid(t) && t.paymentMethod === "card");
  const op = "refund:" + t.id;
  const path = "/refunds/" + t.id;
  const body = { merchantId: c.merchantId, amount, productDetails: items(o.action), reason: "測試全額退款" };
  const r = reserve(db, op, path, body);
  check(r.fresh);
  const result = charge.extend({ success: z.literal(true) }).parse(await api(path, "POST", body, r.key));
  check(result.transactionId === t.transactionId && result.id === t.id && result.orderId === id &&
    refunded(result) && result.refundAmount === amount);
  await confirmRefund(s, t.transactionId);
  return { refunded: true };
}

export async function manage(s: Store, id: string, changeCard = false) {
  const { db, api, c } = s;
  const sub = await subscription(s, sid.parse(lookup(db, order.parse(id)).sub));
  check(sub.orderId === id && ["scheduled", "ongoing", "retryScheduled", ...(changeCard ? ["error"] : [])].includes(sub.status));
  const path = "/subscriptions/" + sub.id;
  const merchantId = c.merchantId;
  if (!changeCard) {
    const op = "cancel:" + sub.id;
    const r = reserve(db, op, path, { merchantId });
    check(r.fresh);
    let result: unknown;
    try {
      result = await api(path, "PUT", { merchantId }, r.key);
    } catch (error) {
      // V0002 明確拒絕這次取消。留下原操作供查核，後續手動指令仍須重新查詢訂閱。
      if (error instanceof ApiError && error.status === 400 && error.code === "V0002") {
        db.prepare("UPDATE operations SET op=?, state='rejected' WHERE op=? AND requestId=? AND state='pending'")
          .run(op + ":" + r.key, op, r.key);
      }
      throw error;
    }
    z.object({ id: z.literal(sub.id), status: z.literal("cancelled") }).parse(result);
    check((await subscription(s, sub.id)).status === "cancelled");
    return { cancelled: true };
  }
  const cardPath = path + "/change-card-checkout";
  const op = "card:" + sub.id;
  const body = { merchantId, successUrl: c.origin + "/return", failureUrl: c.origin + "/return" };
  db.prepare("DELETE FROM operations WHERE op=? AND state='confirmed' AND expires<=?").run(op, Date.now());
  const r = reserve(db, op, cardPath, body);
  if (r.fresh) {
    const result = await api(cardPath, "POST", { ...body, requestId: r.key });
    const card = z.object({ checkoutUrl: z.string(), expiresAt: z.string() }).parse(result);
    const url = new URL(card.checkoutUrl);
    const expires = Date.parse(card.expiresAt);
    check(url.origin === "https://" + merchantId + ".testing.oen.tw" && !url.username && !url.password);
    check(/^\/checkout\/subscription-card-change\/[a-zA-Z0-9_-]+$/.test(url.pathname) && url.searchParams.get("secret"));
    check(expires > Date.now());
    db.prepare("UPDATE operations SET state='confirmed', link=?, expires=? WHERE op=?").run(url.href, expires, op);
  }
  // 網址含一次性密鑰，不寫入標準輸出。僅允許本機操作者從受限檔案讀取。
  return { saved: true };
}
