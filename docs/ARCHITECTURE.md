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
