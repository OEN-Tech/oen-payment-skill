import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { check, config, openStore, sid, tid, type Config } from "./store.ts";

export const limit = 64 * 1024;
async function verify(req: Request, c: Config) {
  check(req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === "application/json");
  const sig = /^t=(\d{1,12}),v1=([a-f0-9]{64})$/.exec(req.headers.get("oenpay-signature") ?? "");
  check(sig?.[1] && sig[2] && Math.abs(Math.floor(Date.now() / 1000) - Number(sig[1])) <= 300);
  const reader = req.body?.getReader();
  check(reader);
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      void reader.cancel().catch(() => {});
      throw new Error();
    }
    parts.push(value);
  }
  const raw = Buffer.concat(parts);
  const expected = createHmac("sha256", c.secret).update(sig[1] + ".").update(raw).digest();
  check(timingSafeEqual(expected, Buffer.from(sig[2], "hex")));
  const body = z.object({
    purpose: z.string().min(1).max(80), merchantId: z.literal(c.merchantId), id: z.string().min(1),
    status: z.string().nullish(), success: z.boolean().nullish(),
    chargeId: z.string().nullish(), subscriptionId: z.string().nullish(),
  }).parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)));
  const { purpose, merchantId, id, status, success } = body;
  const identity = JSON.stringify([purpose, merchantId, id, status, success]);
  const eventId = "evt_" + createHash("sha256").update(identity).digest("hex").slice(0, 32);
  check(req.headers.get("oenpay-event-id") === eventId);
  let ref = null;
  if (purpose === "charge") ref = tid.parse(id);
  if (["invoice_issued", "invoice_voided", "refund"].includes(purpose)) ref = tid.parse(body.chargeId);
  if (["subscription_retry", "subscription_cancelled", "subscription_card_changed"].includes(purpose))
    ref = sid.parse(body.subscriptionId);
  return { eventId, purpose, ref };
}

export async function receive(req: Request, c: Config, db: DatabaseSync) {
  const event = await verify(req, c).catch(() => null);
  if (!event) return new Response(null, { status: 400 });
  try {
    const { eventId, purpose, ref } = event;
    db.prepare("INSERT INTO inbox VALUES (?, ?, ?, ?) ON CONFLICT(eventId) DO NOTHING")
      .run(eventId, purpose, ref, ref ? "pending" : "ignored");
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function handle(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;
  if (req.method === "GET" && path === "/return") return new Response("付款結果以商家回查為準。");
  if (req.method === "GET" && path === "/health") return new Response("ok");
  if (req.method !== "POST" || path !== "/webhook") return new Response(null, { status: 404 });
  try {
    const c = config();
    const db = openStore(c);
    try { return await receive(req, c, db); } finally { db.close(); }
  } catch {
    return new Response(null, { status: 503 });
  }
}
