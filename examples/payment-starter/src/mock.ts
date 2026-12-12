import { randomBytes, createHmac, createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { check, type Config } from "./store.ts";
import { charge, type Api, type Payload } from "./api.ts";

const random = (n: number) => randomBytes(n).toString("hex").slice(0, n);
export function mock(db: DatabaseSync, c: Config) {
  check(!c.testing);
  db.exec("CREATE TABLE IF NOT EXISTS mock (ref TEXT PRIMARY KEY, data TEXT)");
  const save = (ref: string, data: Payload) =>
    db.prepare("INSERT OR REPLACE INTO mock VALUES (?, ?)").run(ref, JSON.stringify(data));
  function read(ref: string): Payload {
    const row = db.prepare("SELECT data FROM mock WHERE ref=?").get(ref);
    check(row);
    return JSON.parse(String(row.data));
  }
  const api: Api = async (path, method, body, key) => {
    const [, route, id = "", suffix] = path.split("/");
    if (!method && route === "order") {
      const rows = db.prepare("SELECT data FROM mock WHERE json_extract(data,'$.orderId')=?").all(id);
      return { transactions: rows.map(row => JSON.parse(String(row.data))).filter(t => t.transactionId) };
    }
    if (!method) return read(id);
    check(body?.merchantId === c.merchantId);
    if (suffix === "change-card-checkout") {
      check(!key && body.requestId);
      return { expiresAt: new Date(Date.now() + 900_000).toISOString(),
        checkoutUrl: "https://demo.testing.oen.tw/checkout/subscription-card-change/mock?secret=offline" };
    }
    check(key);
    if (route === "checkout" || route === "checkout-subscription") {
      const transactionId = random(27), transactionHid = "P" + random(16);
      const monthly = route === "checkout-subscription";
      const subscriptionId = monthly ? "S" + random(16) : undefined;
      const base = { orderId: body.orderId, amount: body.amount };
      if (subscriptionId) save(subscriptionId, { ...base, id: subscriptionId, status: "ongoing" });
      save(transactionId, { ...base, transactionId, id: transactionHid, customId: body.customId,
        action: monthly ? "subscription" : "onetime", paymentMethod: "card", status: "initiated",
        ...(monthly && { subscriptionId, period: 1 }) });
      return { id: transactionId, transactionHid };
    }
    if (route === "refunds") {
      const row = db.prepare("SELECT ref FROM mock WHERE json_extract(data,'$.id')=?").get(id);
      const t = charge.parse(read(String(row?.ref)));
      const next = { ...t, status: "refunded", refundAmount: t.amount, success: true };
      save(t.transactionId, next);
      return next;
    }
    check(route === "subscriptions" && method === "PUT");
    save(id, { ...read(id), status: "cancelled" });
    return read(id);
  };
  return { api, save, read };
}

export function signed(body: Payload, timestamp = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(body, null, 2);
  const signature = createHmac("sha256", "offline-only").update(timestamp + "." + raw).digest("hex");
  const identity = JSON.stringify([body.purpose, body.merchantId, body.id, body.status, body.success]);
  return { method: "POST", body: raw, headers: {
    "content-type": "application/json", "oenpay-signature": "t=" + timestamp + ",v1=" + signature,
    "oenpay-event-id": "evt_" + createHash("sha256").update(identity).digest("hex").slice(0, 32),
  } };
}
