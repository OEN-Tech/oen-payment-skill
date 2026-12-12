import { closeSync, constants, fstatSync, mkdirSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

export const tid = z.string().regex(/^[a-zA-Z0-9]{27}$/);
export const hid = z.string().regex(/^P[a-zA-Z0-9]{16}$/);
export const sid = z.string().regex(/^S[a-zA-Z0-9]{16}$/);
export const order = z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/);
export function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("請檢查設定、訂單與交易狀態");
}

export function config(env: NodeJS.ProcessEnv = process.env) {
  const mode = env.OEN_MODE ?? "mock";
  check(mode === "testing" || mode === "mock");
  const testing = mode === "testing";
  const merchantId = testing ? env.OEN_MERCHANT_ID : "demo";
  const secret = testing ? env.OEN_PAYMENT_WEBHOOK_SECRET : "offline-only";
  const token = testing ? env.OEN_API_TOKEN : "";
  const origin = testing ? env.OEN_RETURN_ORIGIN : "https://shop.invalid";
  check(merchantId && /^[a-z0-9][a-z0-9-]{0,62}$/.test(merchantId));
  check(secret && token !== undefined && (!testing || (/^pay_whsec_[0-9a-f]{64}$/.test(secret) && /^\S+$/.test(token))));
  check(origin && origin.startsWith("https://") && new URL(origin).origin === origin);
  const scope = mode + "-" + merchantId;
  const path = env.OEN_DB ?? join(homedir(), ".oen-payment-starter", scope + ".sqlite");
  check(isAbsolute(path));
  const payer = testing && (env.OEN_TEST_NAME || env.OEN_TEST_EMAIL) ? {
    userName: z.string().trim().min(1).parse(env.OEN_TEST_NAME),
    userEmail: z.email().parse(env.OEN_TEST_EMAIL),
  } : {};
  return { testing, merchantId, secret, token, origin, scope, path, payer };
}
export type Config = ReturnType<typeof config>;

export function openStore(c: Config) {
  mkdirSync(dirname(c.path), { recursive: true, mode: 0o700 });
  const fd = openSync(c.path, constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
  try {
    const stat = fstatSync(fd);
    check(stat.isFile() && !(stat.mode & 0o077));
  } finally { closeSync(fd); }
  const db = new DatabaseSync(c.path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 2000;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS scope (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT);
    `);
    db.prepare("INSERT OR IGNORE INTO scope VALUES (1, ?)").run(c.scope);
    check(db.prepare("SELECT name FROM scope").get()?.name === c.scope);
    db.exec(`
      CREATE TABLE IF NOT EXISTS orders (orderId TEXT PRIMARY KEY, action TEXT, amount INTEGER,
        customId TEXT UNIQUE, firstId TEXT UNIQUE, firstHid TEXT UNIQUE, sub TEXT UNIQUE, subStatus TEXT);
      CREATE TABLE IF NOT EXISTS operations (op TEXT PRIMARY KEY, requestId TEXT UNIQUE,
        digest TEXT, created INTEGER, state TEXT DEFAULT 'pending', link TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS inbox (eventId TEXT PRIMARY KEY, purpose TEXT, ref TEXT, state TEXT);
      CREATE TABLE IF NOT EXISTS charges (tid TEXT PRIMARY KEY, hid TEXT UNIQUE, orderId TEXT, period INTEGER,
        status TEXT, refunded INTEGER, invoice TEXT);
      CREATE TABLE IF NOT EXISTS grants (orderId TEXT, period INTEGER, tid TEXT UNIQUE,
        active INTEGER, PRIMARY KEY(orderId, period));
    `);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// 僅包同步資料庫操作。網路請求在交易外執行。
export function atomic(db: DatabaseSync, write: () => void) {
  db.exec("BEGIN IMMEDIATE");
  try {
    write();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
