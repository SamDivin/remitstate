import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Response } from "express";
import { z } from "zod";
import { openDatabase, type Database, type Tx } from "./database.js";
import { runtime, fail, hash, type Route, type Principal } from "./runtime.js";
import { createRefunds, type RefundOptions } from "./refunds.js";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const createBody = z
  .object({
    amount: z.number().int().min(1).max(1_000_000_000),
    currency: z.literal("RWF"),
    destination: z.enum(["KE", "UG", "TZ"]),
    recipient: z.string().trim().min(2).max(80),
  })
  .strict();
const transitionBody = z
  .object({
    state: z.enum(["FUNDED", "DISPATCHED", "SETTLED", "FAILED", "REFUNDED"]),
    expectedRevision: z.number().int().positive(),
    proof: z.string().trim().min(4).max(120).optional(),
    reason: z.string().trim().min(4).max(200).optional(),
  })
  .strict();
const idSchema = z.string().uuid();
const keySchema = z.string().regex(/^[A-Za-z0-9_.-]{8,100}$/);
export async function createService(
  options: RefundOptions & { database?: Database } = {},
) {
  const db = options.database ?? (await openDatabase());
  await db.exec(fs.readFileSync(path.join(root, "db/schema.sql"), "utf8"));
  const refunds = await createRefunds(db, {
    ...options,
    namespace: options.namespace ?? process.env.REFUND_QUEUE_NAMESPACE,
    redisUrl: options.redisUrl ?? process.env.REDIS_URL,
  });
  const streams = new Map<Response, ReturnType<typeof setInterval>>();
  const canSee = (u: Principal, t: any) =>
    u.role === "OPS" || t.owner_id === u.id;
  async function detail(tx: Tx, id: string, user: Principal) {
    const t = (await tx.query<any>("SELECT * FROM transfers WHERE id=$1", [id]))
      .rows[0];
    if (!t || !canSee(user, t)) fail(404, "TRANSFER_NOT_FOUND");
    return {
      ...t,
      amount: Number(t.amount),
      milestones: (
        await tx.query(
          "SELECT revision,from_state,to_state,actor,at,proof,reason FROM milestones WHERE transfer_id=$1 ORDER BY revision",
          [id],
        )
      ).rows,
      refund:
        (
          await tx.query(
            "SELECT id,amount,currency,reference,created_at FROM refund_ledger WHERE transfer_id=$1",
            [id],
          )
        ).rows[0] ?? null,
      refundJob:
        (
          await tx.query(
            "SELECT status,attempts,last_error FROM refund_jobs WHERE transfer_id=$1",
            [id],
          )
        ).rows[0] ?? null,
    };
  }
  async function command(
    user: Principal,
    key: unknown,
    body: unknown,
    action: (tx: Tx) => Promise<unknown>,
  ) {
    const parsedKey = keySchema.parse(key),
      digest = hash(JSON.stringify(body));
    return db.transaction(async (tx) => {
      await tx.query("SELECT id FROM demo_users WHERE id=$1 FOR UPDATE", [
        user.id,
      ]);
      const old = (
        await tx.query<any>(
          "SELECT digest,response FROM command_receipts WHERE actor=$1 AND key=$2",
          [user.id, parsedKey],
        )
      ).rows[0];
      if (old) {
        if (old.digest !== digest) fail(422, "IDEMPOTENCY_KEY_REUSED");
        return old.response;
      }
      const value = await action(tx);
      await tx.query(
        "INSERT INTO command_receipts(actor,key,digest,response) VALUES($1,$2,$3,$4)",
        [user.id, parsedKey, digest, JSON.stringify(value)],
      );
      return value;
    });
  }
  let web: Awaited<ReturnType<typeof runtime>>;
  const routes: Route[] = [
    {
      method: "GET",
      path: "workspace",
      handle: async ({ user }) => ({
        transfers: (
          await db.query<any>(
            "SELECT id,owner_id,amount,currency,destination,recipient,state,revision,created_at,updated_at FROM transfers WHERE ($1='OPS' OR owner_id=$2) ORDER BY created_at DESC LIMIT 100",
            [user.role, user.id],
          )
        ).rows.map((t) => ({ ...t, amount: Number(t.amount) })),
        worker: await refunds.snapshot(),
        scope:
          "Synthetic custody and refund ledger; no real money or rail calls.",
      }),
    },
    {
      method: "POST",
      path: "transfers",
      roles: ["SENDER"],
      handle: async ({ user, req }) => {
        const body = createBody.parse(req.body);
        return command(
          user,
          req.get("Idempotency-Key"),
          { operation: "create", ...body },
          async (tx) => {
            const id = crypto.randomUUID();
            await tx.query(
              "INSERT INTO transfers(id,owner_id,amount,currency,destination,recipient,state,revision,last_actor) VALUES($1,$2,$3,$4,$5,$6,'INITIATED',1,$2)",
              [
                id,
                user.id,
                body.amount,
                body.currency,
                body.destination,
                body.recipient,
              ],
            );
            return detail(tx, id, user);
          },
        );
      },
    },
    {
      method: "GET",
      path: "transfers/:id",
      handle: async ({ req, user }) =>
        db.transaction((tx) => detail(tx, idSchema.parse(req.params.id), user)),
    },
    {
      method: "POST",
      path: "transfers/:id/transition",
      roles: ["OPS"],
      handle: async ({ user, req }) => {
        const id = idSchema.parse(req.params.id),
          body = transitionBody.parse(req.body);
        if (body.state === "REFUNDED") fail(403, "SYSTEM_REFUND_ONLY");
        if ((body.state === "SETTLED") !== Boolean(body.proof))
          fail(400, "SETTLEMENT_PROOF_CONTRACT");
        if ((body.state === "FAILED") !== Boolean(body.reason))
          fail(400, "FAILURE_REASON_CONTRACT");
        return command(
          user,
          req.get("Idempotency-Key"),
          { operation: "transition", id, ...body },
          async (tx) => {
            const t = (
              await tx.query<any>(
                "SELECT * FROM transfers WHERE id=$1 FOR UPDATE",
                [id],
              )
            ).rows[0];
            if (!t) fail(404, "TRANSFER_NOT_FOUND");
            if (t.revision !== body.expectedRevision)
              fail(409, "STALE_REVISION");
            await tx.query(
              "UPDATE transfers SET state=$2,revision=revision+1,proof=$3,reason=$4,last_actor=$5 WHERE id=$1",
              [
                id,
                body.state,
                body.proof ?? null,
                body.reason ?? null,
                user.id,
              ],
            );
            return detail(tx, id, user);
          },
        );
      },
    },
    {
      method: "POST",
      path: "refund-dispatch",
      roles: ["OPS"],
      handle: async ({ req }) => {
        z.object({}).strict().parse(req.body);
        await refunds.dispatch(true);
        return refunds.snapshot();
      },
    },
    {
      method: "GET",
      path: "transfers/:id/stream",
      handle: async ({ req, res, user }) => {
        const id = idSchema.parse(req.params.id);
        await detail(db, id, user);
        if (streams.size >= 32) fail(429, "STREAM_CAPACITY");
        res
          .status(200)
          .set({
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          });
        res.flushHeaders();
        let version = 0,
          busy = false,
          ticks = 0;
        const token = web.tokenFrom(req);
        async function emit() {
          if (busy || res.destroyed || res.writableEnded) return;
          busy = true;
          try {
            if (!(await web.authenticate(token))) {
              res.write("event: session-expired\ndata: {}\n\n");
              res.end();
              return;
            }
            const current = await db.transaction((tx) => detail(tx, id, user));
            if (current.revision !== version) {
              version = current.revision;
              res.write(
                `id: ${version}\nevent: milestone\ndata: ${JSON.stringify(current)}\n\n`,
              );
            } else if (++ticks % 15 === 0) res.write(": heartbeat\n\n");
          } catch {
            res.end();
          } finally {
            busy = false;
          }
        }
        const interval = setInterval(() => void emit(), 1000);
        interval.unref();
        streams.set(res, interval);
        res.once("close", () => {
          clearInterval(interval);
          streams.delete(res);
        });
        await emit();
      },
    },
  ];
  web = await runtime({
    db,
    root,
    slug: "remitstate",
    users: [
      { id: "sam", name: "Sam Divin", role: "SENDER" },
      { id: "ines", name: "Inès Keza", role: "SENDER" },
      { id: "ops", name: "Operations desk", role: "OPS" },
    ],
    routes,
  });
  return {
    ...web,
    db,
    refunds,
    dispose: async () => {
      for (const [res, interval] of streams) {
        clearInterval(interval);
        res.end();
      }
      streams.clear();
      await refunds.dispose();
      await web.dispose();
    },
  };
}
