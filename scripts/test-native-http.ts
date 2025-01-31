import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";
import express from "express";
import { spawn } from "node:child_process";
import { createService } from "../src/server/service.js";
const adminUrl = process.env.ADMIN_DATABASE_URL;
if (!adminUrl)
  throw Error(
    "ADMIN_DATABASE_URL must identify a disposable local test administrator.",
  );
const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
const name = "native_" + crypto.randomBytes(8).toString("hex");
const url = new URL(adminUrl);
url.pathname = "/" + name;
let service: Awaited<ReturnType<typeof createService>> | undefined,
  server: ReturnType<express.Express["listen"]> | undefined;
try {
  await admin.query("CREATE DATABASE " + name);
  process.env.DATABASE_URL = url.toString();
  service = await createService({
    namespace: "remit-native-" + crypto.randomUUID(),
    redisUrl: process.env.TEST_REDIS_URL,
    auto: false,
  });
  const app = express();
  app.use("/apps/remitstate", service.app);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server!.once("listening", r));
  const port = (server.address() as any).port;
  const child = spawn(
    process.env.DART_BIN ?? "dart",
    [
      "--packages=.dart_tool/package_config.json",
      "integration/remit_smoke.dart",
    ],
    {
      cwd: "mobile",
      env: { ...process.env, REMIT_TEST_ORIGIN: "http://127.0.0.1:" + port },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (x) => {
    output += x;
    process.stdout.write(x);
  });
  child.stderr.on("data", (x) => process.stderr.write(x));
  const timer = setTimeout(() => child.kill("SIGTERM"), 90000);
  const code = await new Promise<number>((r) =>
    child.once("exit", (x) => r(x ?? 1)),
  );
  clearTimeout(timer);
  if (code !== 0) throw Error("Native HTTP/SSE acceptance failed");
  const lines = output.trim().split("\n");
  const record = JSON.parse(
    lines.find((x) => x.startsWith('{"pass":')) ?? "{}",
  );
  if (!record.pass) throw Error("Native evidence report missing");
  fs.writeFileSync(
    "docs/evidence/native-http.json",
    JSON.stringify(
      { ...record, database: "PostgreSQL", queue: service.refunds.mode },
      null,
      2,
    ) + "\n",
  );
} finally {
  server?.closeAllConnections();
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
  await service?.refunds.queue?.obliterate({ force: true });
  await service?.dispose();
  await admin.query("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)");
  await admin.end();
}
