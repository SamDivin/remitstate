import { createService } from "./service.js";
import express from "express";
const s = await createService();
const host = express();
host.get("/", (_q, r) => r.redirect("/apps/remitstate/"));
host.use("/apps/remitstate", s.app);
const server = host.listen(Number(process.env.PORT ?? 4037), "0.0.0.0", () =>
  console.log("RemitState ready"),
);
async function close() {
  server.close();
  await s.dispose();
}
process.once("SIGTERM", () => void close());
process.once("SIGINT", () => void close());
