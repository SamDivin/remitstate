import { beforeAll, afterAll, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import crypto from "node:crypto";
import { createService } from "../src/server/service.js";
let s: Awaited<ReturnType<typeof createService>>, host: express.Express;
const base = "/apps/remitstate/api",
  tokens: Record<string, string> = {},
  uuid = () => crypto.randomUUID();
const send = (
  method: "get" | "post",
  path: string,
  user = "sam",
  body?: any,
  key = uuid(),
) =>
  request(host)
    [method](base + path)
    .set("Authorization", "Bearer " + tokens[user])
    .set("Idempotency-Key", key)
    .send(body);
const create = (owner = "sam", key = uuid(), overrides = {}) =>
  send(
    "post",
    "/transfers",
    owner,
    {
      amount: 125000,
      currency: "RWF",
      destination: "KE",
      recipient: "Fictitious recipient",
      ...overrides,
    },
    key,
  );
const step = (t: any, state: string, extra = {}) =>
  send("post", "/transfers/" + t.id + "/transition", "ops", {
    expectedRevision: t.revision,
    state,
    ...extra,
  });
async function dispatched() {
  let t = (await create()).body;
  for (const state of ["FUNDED", "DISPATCHED"]) t = (await step(t, state)).body;
  return t;
}
async function settledRefund(id: string) {
  for (let n = 0; n < 100; n++) {
    const t = (await send("get", "/transfers/" + id)).body;
    if (t.state === "REFUNDED") return t;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw Error("REFUND_NOT_DRAINED");
}
beforeAll(async () => {
  s = await createService({
    auto: false,
    redisUrl: process.env.TEST_REDIS_URL,
    namespace: "remit-test-" + uuid(),
    failAfterCommitOnce: true,
    backoff: 20,
  });
  host = express();
  host.use("/apps/remitstate", s.app);
  for (const userId of ["sam", "ines", "ops"]) {
    const r = await request(host)
      .post(base + "/session")
      .set("X-Requested-With", "progression")
      .send({ userId, password: "demo-progress2023", channel: "mobile" });
    expect(r.status).toBe(201);
    tokens[userId] = r.body.token;
  }
}, 30000);
afterAll(async () => {
  await s.refunds.queue?.obliterate({ force: true });
  await s.dispose();
});
it("creates an immutable initial milestone and replays one sender request without a duplicate transfer", async () => {
  const key = uuid(),
    a = await create("sam", key),
    b = await create("sam", key);
  expect(a.status).toBe(201);
  expect(b.body).toEqual(a.body);
  expect(a.body.state).toBe("INITIATED");
  expect(a.body.revision).toBe(1);
  expect(a.body.milestones).toHaveLength(1);
  expect((await create("sam", key, { amount: 1 })).status).toBe(422);
});
it("valid second-sender credentials cannot read another sender transfer or SSE stream", async () => {
  const t = (await create()).body;
  expect((await send("get", "/transfers/" + t.id, "ines")).status).toBe(404);
  expect(
    (await send("get", "/transfers/" + t.id + "/stream", "ines")).status,
  ).toBe(404);
  const w = await send("get", "/workspace", "ines");
  expect(w.body.transfers.some((x: any) => x.id === t.id)).toBe(false);
  expect((await send("get", "/transfers/" + t.id, "ops")).status).toBe(200);
});
it("roles separate sender creation and operator rail simulation, and require auth/origin/intent", async () => {
  const t = (await create()).body;
  expect(
    (
      await send("post", "/transfers/" + t.id + "/transition", "sam", {
        state: "FUNDED",
        expectedRevision: 1,
      })
    ).status,
  ).toBe(403);
  expect((await create("ops")).status).toBe(403);
  expect((await request(host).get(base + "/workspace")).status).toBe(401);
  expect(
    (
      await request(host)
        .post(base + "/transfers")
        .send({})
    ).status,
  ).toBe(403);
  expect(
    (
      await send("post", "/transfers", "sam", {}).set(
        "Origin",
        "https://untrusted.example",
      )
    ).status,
  ).toBe(403);
});
it("rejects injected ownership, fractional/unsafe amounts, unknown currency and invalid destination", async () => {
  for (const fields of [
    { owner_id: "ines" },
    { amount: 1.5 },
    { amount: 1_000_000_001 },
    { currency: "USD" },
    { destination: "ZZ" },
    { amount: -1 },
  ])
    expect((await create("sam", uuid(), fields)).status).toBe(400);
  expect(
    (
      await request(host)
        .post(base + "/transfers")
        .set("Authorization", "Bearer " + tokens.sam)
        .send({
          amount: 3,
          currency: "RWF",
          destination: "KE",
          recipient: "demo",
        })
    ).status,
  ).toBe(400);
});
it("enforces each legal success milestone and requires a payout reference before settlement", async () => {
  let t = (await create()).body;
  expect((await step(t, "SETTLED", { proof: "SIM-REF-001" })).status).toBe(409);
  for (const state of ["FUNDED", "DISPATCHED"]) t = (await step(t, state)).body;
  expect((await step(t, "SETTLED")).status).toBe(400);
  t = (await step(t, "SETTLED", { proof: "SIM-PAYOUT-001" })).body;
  expect(t.state).toBe("SETTLED");
  expect(t.proof).toBe("SIM-PAYOUT-001");
  expect(t.milestones.map((x: any) => x.to_state)).toEqual([
    "INITIATED",
    "FUNDED",
    "DISPATCHED",
    "SETTLED",
  ]);
  expect((await step(t, "FAILED", { reason: "too late" })).status).toBe(409);
  expect(
    (await s.db.query("SELECT * FROM refund_jobs WHERE transfer_id=$1", [t.id]))
      .rows,
  ).toHaveLength(0);
});
it("optimistic revisions reject stale commands, while exact idempotent replay survives a later state", async () => {
  const t = (await create()).body,
    key = uuid(),
    body = { state: "FUNDED", expectedRevision: 1 };
  const a = await send(
    "post",
    "/transfers/" + t.id + "/transition",
    "ops",
    body,
    key,
  );
  const moved = await step(a.body, "DISPATCHED");
  expect(moved.status).toBe(201);
  expect(
    (await send("post", "/transfers/" + t.id + "/transition", "ops", body, key))
      .body,
  ).toEqual(a.body);
  expect((await step(a.body, "DISPATCHED")).status).toBe(409);
});
it("competing terminal commands produce one winner, one conflict and no double terminal milestone", async () => {
  const t = await dispatched(),
    r = await Promise.all([
      step(t, "SETTLED", { proof: "SIM-RACE-001" }),
      step(t, "FAILED", { reason: "Simulated provider decline" }),
    ]);
  expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
  const current = (await send("get", "/transfers/" + t.id)).body;
  expect(current.revision).toBe(4);
  expect(current.milestones).toHaveLength(4);
});
it("failure, its immutable milestone and refund intent commit atomically; operators cannot mark refunded", async () => {
  const t = await dispatched(),
    failed = await step(t, "FAILED", { reason: "Simulated rail outage" });
  expect(failed.status).toBe(201);
  expect(failed.body.refundJob.status).toBe("PENDING");
  expect(failed.body.refund).toBe(null);
  expect((await step(failed.body, "REFUNDED")).status).toBe(403);
  const count = (
    await s.db.query<any>(
      "SELECT count(*) n FROM refund_jobs WHERE transfer_id=$1",
      [t.id],
    )
  ).rows[0];
  expect(Number(count.n)).toBe(1);
});
it("lost worker acknowledgement and duplicate executions yield one full-principal refund and one terminal event", async () => {
  const t = await dispatched();
  await step(t, "FAILED", { reason: "Simulated payout rejected" });
  // Includes an injected post-commit lost acknowledgement on the first refund attempt.
  await s.refunds.dispatch();
  let refunded = await settledRefund(t.id);
  await Promise.all([s.refunds.apply(t.id), s.refunds.apply(t.id)]);
  const lostId = s.refunds.lastInjectedTransfer();
  expect(lostId).toBeTruthy();
  await s.refunds.apply(lostId!);
  expect(
    (
      await s.db.query("SELECT * FROM refund_ledger WHERE transfer_id=$1", [
        lostId,
      ])
    ).rows,
  ).toHaveLength(1);
  refunded = (await send("get", "/transfers/" + t.id)).body;
  expect(refunded.state).toBe("REFUNDED");
  expect(Number(refunded.refund.amount)).toBe(t.amount);
  expect(refunded.refund.currency).toBe("RWF");
  expect(refunded.refund.reference).toBe("RF-" + t.id);
  expect(
    refunded.milestones.filter((m: any) => m.to_state === "REFUNDED"),
  ).toHaveLength(1);
  expect(
    (
      await s.db.query("SELECT * FROM refund_ledger WHERE transfer_id=$1", [
        t.id,
      ])
    ).rows,
  ).toHaveLength(1);
});
it("refund intent survives pipeline recreation before enqueue and then drains", async () => {
  const t = await dispatched();
  await step(t, "FAILED", { reason: "Simulated connection failure" });
  const { createRefunds } = await import("../src/server/refunds.js");
  const pipeline = await createRefunds(s.db, {
    auto: false,
    namespace: "remit-recreated-" + uuid(),
    redisUrl: process.env.TEST_REDIS_URL,
    backoff: 20,
  });
  try {
    await pipeline.dispatch();
    const done = await settledRefund(t.id);
    expect(done.state).toBe("REFUNDED");
  } finally {
    await pipeline.queue?.obliterate({ force: true });
    await pipeline.dispose();
  }
});
it("database triggers reject illegal jumps, mutable terms, forged revisions and refund-without-ledger even outside HTTP", async () => {
  const t = (await create()).body;
  for (const sql of [
    "UPDATE transfers SET state='SETTLED',revision=2,proof='forged' WHERE id=$1",
    "UPDATE transfers SET amount=1,state='FUNDED',revision=2 WHERE id=$1",
    "UPDATE transfers SET state='FUNDED',revision=8 WHERE id=$1",
  ]) {
    await expect(s.db.query(sql, [t.id])).rejects.toThrow();
  }
  let x = (await step(t, "FUNDED")).body;
  x = (await step(x, "DISPATCHED")).body;
  x = (await step(x, "FAILED", { reason: "test decline" })).body;
  await expect(
    s.db.query("UPDATE transfers SET state='REFUNDED',revision=5 WHERE id=$1", [
      t.id,
    ]),
  ).rejects.toThrow();
  await expect(
    s.db.query("INSERT INTO refund_ledger VALUES($1,$2,1,'RWF',$3,now())", [
      "refund-" + t.id,
      t.id,
      "RF-" + t.id,
    ]),
  ).rejects.toThrow();
});
it("milestone timestamps, settled proof, transfer deletion and replay receipts cannot be rewritten by ordinary DML", async () => {
  let t = await dispatched();
  t = (await step(t, "SETTLED", { proof: "SIM-IMMUTABLE" })).body;
  for (const sql of [
    "UPDATE milestones SET at=now() WHERE transfer_id=$1",
    "DELETE FROM milestones WHERE transfer_id=$1",
    "DELETE FROM transfers WHERE id=$1",
    "UPDATE transfers SET proof='tampered',revision=5 WHERE id=$1",
  ]) {
    await expect(s.db.query(sql, [t.id])).rejects.toThrow();
  }
  await expect(
    s.db.exec("UPDATE command_receipts SET digest='tampered'"),
  ).rejects.toThrow();
  const times = t.milestones.map((m: any) => new Date(m.at).getTime());
  expect(
    times.every((x: number, i: number) => i === 0 || x >= times[i - 1]),
  ).toBe(true);
});
it("actual HTTP event stream shows the initial snapshot then a newly committed milestone, and logout revokes it", async () => {
  const server = host.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const port = (server.address() as any).port;
  const t = (await create()).body;
  const abort = new AbortController();
  try {
    const response = await fetch(
      `http://127.0.0.1:${port}${base}/transfers/${t.id}/stream`,
      {
        headers: { Authorization: "Bearer " + tokens.sam },
        signal: abort.signal,
      },
    );
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    let text = "";
    const decoder = new TextDecoder();
    async function until(part: string) {
      const deadline = Date.now() + 4000;
      while (!text.includes(part)) {
        if (Date.now() > deadline) throw Error("SSE_TIMEOUT");
        const chunk = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(Error("SSE_READ_TIMEOUT")), 4000),
          ),
        ]);
        if (chunk.done) throw Error("SSE_CLOSED");
        text += decoder.decode(chunk.value);
      }
      return text;
    }
    await until('"state":"INITIATED"');
    await step(t, "FUNDED");
    await until('"state":"FUNDED"');
    await send("post", "/session", "sam", {}); // Invalid re-login does not alter the existing session.
    await request(host)
      .delete(base + "/session")
      .set("Authorization", "Bearer " + tokens.sam);
    await until("event: session-expired");
  } finally {
    abort.abort();
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
}, 12000);
it("actual Redis jobs acknowledge after the SQL credit, with stable transfer-bound job IDs", async () => {
  if (!s.refunds.queue) {
    expect(s.refunds.mode).toContain("Portable SQL");
    return;
  }
  const jobs = await s.refunds.queue.getJobs([
    "completed",
    "waiting",
    "active",
    "delayed",
  ]);
  expect(jobs.length).toBeGreaterThan(0);
  for (const job of jobs) {
    expect(job.id).toBe("refund_" + job.data.id);
  }
  const complete = jobs.find((j) => j.finishedOn);
  expect(complete).toBeDefined();
  const t = (
    await s.db.query<any>("SELECT state FROM transfers WHERE id=$1", [
      complete!.data.id,
    ])
  ).rows[0];
  expect(t.state).toBe("REFUNDED");
});
it("health and worker metadata explicitly identify backend and the absence of live rails", async () => {
  const r = await send("get", "/health", "ops");
  expect(r.status).toBe(200);
  expect(r.body.framework).toBe("NestJS 11");
  const w = await send("get", "/workspace", "ops");
  expect(w.body.scope).toContain("no real money");
  expect(w.body.worker.mode).toBe(
    process.env.TEST_REDIS_URL
      ? "BullMQ / Redis"
      : "Portable SQL runner (manual, not BullMQ)",
  );
});
