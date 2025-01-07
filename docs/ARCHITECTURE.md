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

