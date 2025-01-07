# Architecture — committed state before notification

```mermaid
flowchart LR
  S[Sender web / Flutter] --> A[Nest authentication and strict contracts]
  O[Operations simulator] --> A
  A --> T[Serializable transaction + revision check]
