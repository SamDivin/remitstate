# ADR 001 — Database authority for milestones; outbox authority for recovery

**Status:** accepted.

## Context

An optimistic frontend can skip steps. Two workers can redeliver one refund. A service can commit FAILED and crash before enqueueing recovery. A sender can disconnect during multiple milestones.

## Decision

Enforce the state graph and append-only journal in SQL triggers; require revision-bound operator commands and actor-scoped idempotency receipts. Commit failed state and refund intent together. Execute a deterministic full-principal credit under a transfer lock, with a unique transfer ledger key. Use BullMQ as an at-least-once execution transport, not the financial source of truth. Publish canonical SQL snapshots to reconnecting clients.

## Consequences

The supported graph intentionally has no pre-dispatch cancellation/failure path. SETTLED and REFUNDED are terminal. Whole-RWF principal is fixed after creation; there is no FX engine or fee allocation. A repeated command may return its original historical response even after later transitions; callers refresh canonical state afterward.

Local replay/credit invariants are strong within one database. They do not create exactly-once external delivery, funding authenticity, rail-signature verification or a regulated remittance product. Privileged migration/owner access can remove triggers. Production runtime-role and provider boundaries must be reviewed separately.
