import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { atomic, check, order, sid, tid, hid, type Config } from "./store.ts";
import { charge, type Api, type Charge } from "./api.ts";

const local = z.object({
  orderId: order, action: z.enum(["onetime", "subscription"]), amount: z.int(), customId: z.string(),
  firstId: tid.nullable(), firstHid: hid.nullable(), sub: sid.nullable(), subStatus: z.string().nullable(),
});
export type Store = { db: DatabaseSync; api: Api; c: Config };
export function lookup(db: DatabaseSync, id: string) {
  return local.parse(db.prepare("SELECT * FROM orders WHERE orderId=?").get(id));
}
export function paid(t: Charge) {
  return ["charged", "claimed"].includes(t.status) && t.refundAmount === 0;
}
export function refunded(t: Charge) {
  return ["refunded", "refundedPostPayout"].includes(t.status);
}

export async function subscription(s: Store, id: string) {
  const data = await s.api("/subscriptions/" + sid.parse(id));
  const sub = z.object({ id: sid, orderId: order, amount: z.int(), status: z.string() }).parse(data);
  const o = lookup(s.db, sub.orderId);
  check(sub.id === id && o.sub === id && sub.amount === o.amount);
  check(o.subStatus !== "cancelled" || sub.status === "cancelled");
  s.db.prepare("UPDATE orders SET subStatus=? WHERE sub=? AND subStatus IS NOT 'cancelled'").run(sub.status, id);
  if (sub.status === "cancelled")
    s.db.prepare("UPDATE operations SET state='confirmed' WHERE op=?").run("cancel:" + id);
  return sub;
}

export async function query(s: Store, id: string) {
  const invoiceBefore = s.db.prepare("SELECT invoice FROM charges WHERE tid=?").get(id)?.invoice ?? null;
  const t = charge.parse(await s.api("/transactions/" + tid.parse(id)));
  check(t.transactionId === id);
  return { ...t, invoiceBefore };
}

// 交付為 SQLite 中的一筆數位權益。重複投遞、背景工作重啟與對帳共用這個交易。
type ObservedCharge = Awaited<ReturnType<typeof query>>;
function record(db: DatabaseSync, t: ObservedCharge, deliver: boolean) {
  atomic(db, () => {
    const o = lookup(db, t.orderId);
    check(o.amount === t.amount && o.action === t.action && o.firstId);
    const primary = t.transactionId === o.firstId && t.id === o.firstHid;
    check(primary || (t.transactionId !== o.firstId && t.id !== o.firstHid));
    // 通知、補查和主動退款都只能依已核對的信用卡全額退款自動停權。
    check(refunded(t) ? t.paymentMethod === "card" && t.refundAmount === t.amount : t.refundAmount === 0);
    const monthly = o.action === "subscription";
    if (primary && monthly && t.subscriptionId && !o.sub) {
      check(t.period === 1);
      db.prepare("UPDATE orders SET sub=? WHERE orderId=?").run(t.subscriptionId, o.orderId);
      o.sub = t.subscriptionId;
    }
    if (!primary) check(monthly && o.sub && t.subscriptionId === o.sub);
    if (monthly && (paid(t) || t.subscriptionId)) {
      check(o.sub && t.subscriptionId === o.sub && t.period && t.period >= 1 && t.period <= 12);
      if (primary) check(t.period === 1);
    }
    if (!monthly) check(!t.subscriptionId);
    const period = monthly ? t.period ?? 1 : 1;
    const old = db.prepare("SELECT * FROM charges WHERE tid=?").get(t.transactionId);
    if (old) {
      check(old.orderId === o.orderId && old.hid === t.id && old.period === period);
      // 查詢在途時若另一工作已更新發票，舊回應不能覆蓋。重查仍可反映重新開立。
      if (t.invoice) check(old.invoice === t.invoiceBefore || old.invoice === t.invoice.invoiceStatus);
      const rank = (status: string) => ["initiated", "charging", "failed", "charged", "claimed",
        "refunding", "refunded", "refundedPostPayout"].indexOf(status);
      if (rank(String(old.status)) > rank(t.status) || Number(old.refunded) > t.refundAmount) return;
    }
    db.prepare(`INSERT INTO charges VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tid) DO UPDATE SET
      status=excluded.status, refunded=excluded.refunded, invoice=COALESCE(excluded.invoice, charges.invoice)`)
      .run(t.transactionId, t.id, o.orderId, period, t.status, t.refundAmount, t.invoice?.invoiceStatus ?? null);
    if (refunded(t)) {
      db.prepare("UPDATE grants SET active=0 WHERE tid=?").run(t.transactionId);
      if (t.refundAmount === o.amount)
        db.prepare("UPDATE operations SET state='confirmed' WHERE op=?").run("refund:" + t.id);
    }
    if (!deliver || !paid(t)) return;
    const grant = db.prepare("SELECT tid FROM grants WHERE orderId=? AND period=?").get(o.orderId, period);
    if (grant) check(grant.tid === t.transactionId);
    else {
      check(o.subStatus !== "cancelled");
      // GET 可能晚於取消通知或 PUT。與新增權益同一交易內核對兩個入口。
      if (monthly) {
        check(o.sub);
        check(!db.prepare("SELECT 1 FROM operations WHERE op=? AND state='pending'").get("cancel:" + o.sub));
        check(!db.prepare("SELECT 1 FROM inbox WHERE purpose='subscription_cancelled' AND ref=? AND state='pending'").get(o.sub));
      }
      db.prepare("INSERT INTO grants VALUES (?, ?, ?, 1)").run(o.orderId, period, t.transactionId);
    }
  });
}

async function apply(s: Store, t: ObservedCharge, deliver: boolean, checkedSub?: string | null) {
  if (deliver && paid(t) && t.subscriptionId) {
    // 已核對的扣款先留在帳上，取消或重複期數擋下交付時仍能依編號處理。
    record(s.db, t, false);
    if (checkedSub !== t.subscriptionId) await subscription(s, t.subscriptionId);
  }
  record(s.db, t, deliver);
}

export async function confirmRefund(s: Store, id: string) {
  const t = await query(s, id);
  check(refunded(t));
  record(s.db, t, false);
}

export async function worker(s: Store) {
  const jobs = s.db.prepare("SELECT * FROM inbox WHERE state='pending'").all();
  let pending = 0;
  for (const job of jobs) {
    try {
      const ref = String(job.ref);
      if (String(job.purpose).startsWith("subscription_")) {
        const sub = await subscription(s, ref);
        if (job.purpose === "subscription_cancelled") check(sub.status === "cancelled");
      } else {
        const t = await query(s, ref);
        await apply(s, t, job.purpose === "charge");
        // 終態通知可能比查詢結果先到。若還沒對上，留待下一輪補查。
        if (job.purpose === "refund") check(refunded(t));
        if (job.purpose === "invoice_issued") check(["issued", "voided"].includes(t.invoice?.invoiceStatus ?? ""));
        if (job.purpose === "invoice_voided") check(t.invoice?.invoiceStatus === "voided");
        if (["initiated", "charging", "refunding"].includes(t.status)) { pending++; continue; }
      }
      s.db.prepare("UPDATE inbox SET state='done' WHERE eventId=?").run(String(job.eventId));
    } catch { pending++; }
  }
  return { checked: jobs.length, pending };
}

export async function reconcile(s: Store) {
  const { db } = s;
  const orders = db.prepare("SELECT * FROM orders").all().map(row => local.parse(row));
  const review: string[] = [];
  for (const o of orders) {
    try {
      const result = await s.api("/order/" + o.orderId + "/transactions");
      const list = z.object({ transactions: z.array(charge) }).parse(result).transactions;
      check(list.length && list.every(t => t.orderId === o.orderId));
      // 建單回應遺失時，只能以送出前保存的業務識別碼找回唯一的原交易。
      if (!o.firstId) {
        const matches = list.filter(t => t.customId === o.customId && (!t.period || t.period === 1));
        const t = matches[0];
        check(matches.length === 1 && t && t.amount === o.amount && t.action === o.action);
        atomic(db, () => {
          check(db.prepare("UPDATE orders SET firstId=?, firstHid=? WHERE orderId=? AND firstId IS NULL")
            .run(t.transactionId, t.id, o.orderId).changes === 1);
          check(db.prepare("UPDATE operations SET state='recovered' WHERE op=? AND state='pending'")
            .run("create:" + o.orderId).changes === 1);
        });
      }
      const first = lookup(db, o.orderId).firstId;
      check(list.some(t => t.transactionId === first));
      const sub = lookup(db, o.orderId).sub;
      if (sub) await subscription(s, sub);
      let mismatch = false;
      for (const item of list.sort((a, b) => Number(b.transactionId === first) - Number(a.transactionId === first))) {
        try {
          const t = await query(s, item.transactionId);
          check(t.orderId === o.orderId && item.id === t.id);
          await apply(s, t, true, sub);
        } catch { mismatch = true; }
      }
      check(!mismatch);
    } catch { review.push(o.orderId); }
  }
  const pending = db.prepare("SELECT op FROM operations WHERE state='pending'").all().map(row => row.op);
  return { checked: orders.length, review, pending };
}

export function report(db: DatabaseSync) {
  return {
    orders: db.prepare("SELECT orderId, action, amount, firstHid, sub, subStatus FROM orders").all(),
    charges: db.prepare("SELECT hid, orderId, period, status, refunded, invoice FROM charges").all(),
    grants: db.prepare("SELECT orderId, period, active FROM grants").all(),
    operations: db.prepare("SELECT op, state FROM operations").all(),
    inbox: db.prepare("SELECT state, count(*) AS total FROM inbox GROUP BY state").all(),
  };
}
