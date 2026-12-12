import { z } from "zod";
import { check, hid, order, sid, tid, type Config } from "./store.ts";

export const charge = z.object({
  transactionId: tid, id: hid, action: z.enum(["onetime", "subscription"]), amount: z.int().positive(),
  orderId: order, customId: z.string().optional(), subscriptionId: sid.optional(), period: z.int().optional(),
  paymentMethod: z.string().optional(), status: z.string(), refundAmount: z.int().nonnegative().default(0),
  invoice: z.object({ invoiceStatus: z.string() }).nullish(),
});
export type Charge = z.infer<typeof charge>;
export type Payload = Record<string, unknown>;
export type Api = (path: string, method?: "POST" | "PUT", body?: Payload, key?: string) => Promise<unknown>;
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super("HTTP " + status + " " + code);
    this.status = status;
    this.code = code;
  }
}

export function testingApi(c: Config, send = fetch): Api {
  check(c.testing);
  return async (path, method, body, key) => {
    check(/^\/[a-zA-Z0-9_/-]+$/.test(path));
    const response = await send("https://payment-api.testing.oen.tw" + path, {
      method: method ?? "GET", redirect: "error", signal: AbortSignal.timeout(8_000),
      headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json",
        ...(key && { "Idempotency-Key": key }) },
      body: body && JSON.stringify(body),
    });
    const result = z.object({ code: z.string(), data: z.unknown().optional() }).safeParse(await response.json().catch(() => null));
    const code = result.success && /^[A-Z]\d{3,4}$/.test(result.data.code) ? result.data.code : "UNKNOWN";
    if (!result.success || response.status !== 200 || code !== "S0000")
      throw new ApiError(response.status, code);
    return result.data.data;
  };
}
