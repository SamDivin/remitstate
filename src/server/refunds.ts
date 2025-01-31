import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import crypto from "node:crypto";
import type { Database } from "./database.js";
export type RefundOptions = {
  redisUrl?: string;
  namespace?: string;
  auto?: boolean;
  failAfterCommitOnce?: boolean;
  backoff?: number;
};
export async function createRefunds(db: Database, options: RefundOptions = {}) {
  let queue: Queue | undefined,
    worker: Worker | undefined,
    connection: IORedis | undefined,
    timer: ReturnType<typeof setInterval> | undefined;
  let closed = false,
    busy = false,
    ackLoss = options.failAfterCommitOnce ?? false;
  const faults: string[] = [];
  let injectedFor: string | null = null;
  const namespace =
    options.namespace ??
    "remit-" +
      crypto
        .createHash("sha256")
        .update(
          process.env.DATABASE_URL ?? process.env.DATABASE_PATH ?? "portable",
        )
        .digest("hex")
        .slice(0, 16);
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(namespace))
    throw Error("INVALID_QUEUE_NAMESPACE");
  async function apply(id: string) {
    await db.query(
      "UPDATE refund_jobs SET attempts=attempts+1 WHERE transfer_id=$1",
      [id],
    );
    await db.transaction(async (tx) => {
      const transfer = (
        await tx.query<any>("SELECT * FROM transfers WHERE id=$1 FOR UPDATE", [
          id,
        ])
      ).rows[0];
      if (!transfer) throw Error("TRANSFER_MISSING");
      if (transfer.state === "REFUNDED") return;
      if (transfer.state !== "FAILED") throw Error("REFUND_STATE_MISMATCH");
      await tx.query(
        "INSERT INTO refund_ledger(id,transfer_id,amount,currency,reference) VALUES($1,$2,$3,$4,$5) ON CONFLICT(transfer_id) DO NOTHING",
        ["refund-" + id, id, transfer.amount, transfer.currency, "RF-" + id],
      );
      await tx.query(
        "UPDATE transfers SET state='REFUNDED',revision=revision+1,last_actor='system:refund-worker' WHERE id=$1",
        [id],
      );
      await tx.query(
        "UPDATE refund_jobs SET status='COMPLETE',last_error=NULL WHERE transfer_id=$1",
        [id],
      );
    });
    // Test-only lost worker acknowledgement; never exposed by an HTTP control.
    if (ackLoss) {
      ackLoss = false;
      injectedFor = id;
      throw Error("ACK_LOST_AFTER_REFUND_COMMIT");
    }
  }
  async function attempt(id: string) {
    try {
      await apply(id);
    } catch (e) {
      await db.query(
        "UPDATE refund_jobs SET last_error=$2 WHERE transfer_id=$1 AND status='PENDING'",
        [id, (e as Error).message],
      );
      throw e;
    }
  }
  if (options.redisUrl) {
    connection = new IORedis(options.redisUrl, {
      maxRetriesPerRequest: null,
      connectTimeout: 3000,
      retryStrategy: (times) => Math.min(times * 100, 1000),
    });
    connection.on("error", () => {
      faults.push("REDIS_CONNECTION_ERROR");
      if (faults.length > 20) faults.shift();
    });
    queue = new Queue(namespace, { connection: connection as any });
    worker = new Worker(
      namespace,
      async (job: Job) => attempt(String(job.data.id)),
      { connection: connection as any, concurrency: 2, lockDuration: 30000 },
    );
    worker.on("error", () => {
      faults.push("WORKER_ERROR");
      if (faults.length > 20) faults.shift();
    });
    worker.on("failed", () => {});
    await Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]);
  }
  async function dispatch(replayFailed = false) {
    if (closed || busy) return;
    busy = true;
    try {
      const pending = (
        await db.query<any>(
          "SELECT transfer_id FROM refund_jobs WHERE status='PENDING' ORDER BY created_at LIMIT 100",
        )
      ).rows;
      for (const row of pending) {
        if (queue) {
          const jobId = "refund_" + row.transfer_id;
          const old = await queue.getJob(jobId);
          if (old && (await old.getState()) === "failed" && replayFailed)
            await old.remove();
          await queue.add(
            "refund",
            { id: row.transfer_id },
            {
              jobId,
              attempts: 5,
              backoff: { type: "exponential", delay: options.backoff ?? 500 },
              removeOnComplete: false,
              removeOnFail: false,
            },
          );
        } else {
          try {
            await attempt(row.transfer_id);
          } catch {
            faults.push("REFUND_RETRY_PENDING");
          }
        }
      }
    } finally {
      busy = false;
    }
  }
  if (options.auto !== false && queue) {
    timer = setInterval(
      () =>
        void dispatch().catch(() => {
          faults.push("DISPATCH_RETRY_PENDING");
          if (faults.length > 20) faults.shift();
        }),
      1000,
    );
    timer.unref();
    await dispatch();
  }
  return {
    mode: queue ? "BullMQ / Redis" : "Portable SQL runner (manual, not BullMQ)",
    namespace,
    dispatch,
    apply: attempt,
    queue,
    lastInjectedTransfer: () => injectedFor,
    snapshot: async () => ({
      mode: queue
        ? "BullMQ / Redis"
        : "Portable SQL runner (manual, not BullMQ)",
      counts: queue
        ? await queue.getJobCounts("waiting", "active", "completed", "failed")
        : null,
      faults: [...faults],
    }),
    dispose: async () => {
      closed = true;
      if (timer) clearInterval(timer);
      await worker?.close();
      await queue?.close();
      await connection?.quit();
    },
  };
}
