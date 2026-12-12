import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { checkout, manage, refund } from "./actions.ts";
import { ApiError, testingApi } from "./api.ts";
import { lookup, reconcile, report, worker, type Store } from "./ledger.ts";
import { mock } from "./mock.ts";
import { check, config, openStore, order } from "./store.ts";

async function run(s: Store, [command, id = "", hid = "", ...extra]: string[]) {
  const { db, c } = s;
  check(!extra.length && (command === "refund" || !hid));
  switch (command) {
    case "checkout": return checkout(s, id);
    case "monthly": return checkout(s, id, true);
    case "cancel": return manage(s, id);
    case "change-card": {
      const result = await manage(s, id, true);
      if (c.testing) {
        const op = "card:" + lookup(db, id).sub;
        const row = db.prepare("SELECT link, expires FROM operations WHERE op=? AND expires>?").get(op, Date.now());
        check(row?.link);
        const file = c.path + ".card-" + id + "-" + row.expires + ".url";
        if (existsSync(file)) {
          const st = lstatSync(file);
          check(st.isFile() && !(st.mode & 0o077) && readFileSync(file, "utf8") === row.link);
        } else writeFileSync(file, String(row.link), { flag: "wx", mode: 0o600 });
        return { file };
      }
      return result;
    }
    case "refund": return refund(s, id, hid);
    case "worker": return worker(s);
    case "reconcile": return reconcile(s);
    case "status": return report(db);
    case "mock-paid": {
      const fake = mock(db, c);
      const ref = lookup(db, order.parse(id)).firstId;
      check(ref && fake.read(ref).status === "initiated");
      fake.save(ref, { ...fake.read(ref), status: "claimed" });
      return { next: "reconcile" };
    }
    default: throw new Error();
  }
}

try {
  const c = config();
  const db = openStore(c);
  try {
    const api = c.testing ? testingApi(c) : mock(db, c).api;
    const result = await run({ db, c, api }, process.argv.slice(2));
    console.log(JSON.stringify({ mode: c.testing ? "testing" : "mock", result }, null, 2));
    if ("review" in result && (result.review.length || result.pending.length)) process.exitCode = 1;
  } finally { db.close(); }
} catch (error) {
  if (error instanceof ApiError) console.error(error.message);
  if (process.argv[2] === "cancel" && error instanceof ApiError && error.status === 400 && error.code === "V0002") {
    console.error("本次取消被拒絕。請先用測試 CRM 與 reconcile 核對，確認仍有效且可取消後，才手動再次取消。");
  } else console.error("操作未確認。請檢查指令與設定，用 status、reconcile 或測試 CRM 核對，勿換訂單重送。");
  process.exitCode = 1;
}
