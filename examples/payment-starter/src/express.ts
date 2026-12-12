import express from "express";
import { pathToFileURL } from "node:url";
import { handle, limit } from "./http.ts";

export const app = express();
app.disable("x-powered-by");
app.use(express.raw({ type: "*/*", inflate: false, limit }));
app.use(async (req, res) => {
  const headers = new Headers();
  for (const name of ["content-type", "oenpay-signature", "oenpay-event-id"]) {
    const value = req.get(name);
    if (value) headers.set(name, value);
  }
  const result = await handle(new Request("http://localhost" + req.path, {
    method: req.method, headers, body: req.method === "POST" ? req.body : undefined,
  }));
  res.status(result.status).type("text").send(await result.text());
});
const badRequest: express.ErrorRequestHandler = (_error, _req, res, _next) => { res.sendStatus(400); };
app.use(badRequest);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  app.listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000"));
