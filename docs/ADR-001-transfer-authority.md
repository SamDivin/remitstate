# ADR 001 — Database authority for milestones; outbox authority for recovery

**Status:** accepted.

## Context

An optimistic frontend can skip steps. Two workers can redeliver one refund. A service can commit FAILED and crash before enqueueing recovery. A sender can disconnect during multiple milestones.

## Decision

Enforce the state graph and append-only journal in SQL triggers; require revision-bound operator commands and actor-scoped idempotency receipts. Commit failed state and refund intent together. Execute a deterministic full-principal credit under a transfer lock, with a unique transfer ledger key. Use BullMQ as an at-least-once execution transport, not the financial source of truth. Publish canonical SQL snapshots to reconnecting clients.

