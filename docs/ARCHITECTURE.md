# Architecture — committed state before notification

```mermaid
flowchart LR
  S[Sender web / Flutter] --> A[Nest authentication and strict contracts]
  O[Operations simulator] --> A
  A --> T[Serializable transaction + revision check]
  T --> DB[(PostgreSQL transfers + milestones)]
  T --> R[Actor-scoped command receipt]
  DB --> Q[SQL refund outbox]
  Q --> D[Periodic dispatcher]
  D --> B[BullMQ / Redis]
  B --> W[Idempotent refund worker]
  W --> L[(Unique transfer credit + REFUNDED)]
  DB --> SSE[Authenticated canonical SSE snapshots]
  L --> SSE
  SSE --> S
```

The same SQL contract runs on actual PostgreSQL and portable PGlite. PostgreSQL uses SERIALIZABLE transactions with bounded serialization/deadlock retry. Command handlers lock the authenticated actor before checking command receipts, then lock the transfer. The refund worker locks only its transfer. No financial side effect is executed outside the SQL transaction.

The transfer trigger enforces the graph, immutable principal/currency/owner/destination/recipient, sequential revision, required payout proof/failure reason and a refund ledger precondition. It assigns server timestamps and inserts the immutable milestone. FAILED automatically inserts the refund-outbox row in that same transaction. REFUNDED requires a matching deterministic principal credit; ledger writes verify the locked transfer’s original amount/currency/reference.

The SQL outbox is authoritative; Redis is transport, not the sole record of refund intent. Dispatch can safely run again after an enqueue acknowledgement is lost or the pipeline is recreated. Queue job IDs bind the transfer. A worker’s credit, terminal state, milestone and completed intent commit atomically. A deliberately lost post-commit worker acknowledgement is tested. Completed credit uniqueness protects redelivery; it is not a claim about real provider idempotency or an external bank credit.

The browser and Dart client consume revision-labelled full snapshots. Reconnect rebuilds from canonical SQL; this is not an event-bus replay guarantee and does not promise the UI displayed every transient intermediate state live. The full immutable history remains in each snapshot. A one-second polling stream revalidates sessions, limits the instance to 32 concurrent streams and closes on logout/expiry. An open stream holds a workbench response active; heavy-app eviction waits until that response closes.

Dart SSE cancellation uses a dedicated HTTP transport per stream. Closing a perpetual response by awaiting a complete body caused a real host-test hang; the adapter now aborts the stream transport and suppresses expected cancellation errors. Unit and actual-server tests cover prompt cancellation. Tokens are process-memory only, never URL query parameters or disk preferences.
