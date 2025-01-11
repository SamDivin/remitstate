# Verification record — RemitState

| Scope | Executed result |
|---|---|
| Portable actual PGlite SQL / HTTP | **15 / 15 cases pass** |
| Actual PostgreSQL 17.12 + Redis 8.0.2 / BullMQ | **15 / 15 cases pass** |
| Backend-specific ordinary executions | **30**, same suite on two infrastructure modes; not 30 unique specifications |
| Flutter 3.50.1 / Dart 3.14.0 | **7 tests pass**: six client/stream cases + one 360px widget layout |
| Native static analysis | **No issues found** |
| Flutter build | **Debug bundle built**, including asset/kernel output; not APK/IPA |
| Dart client actual HTTP/SSE | **5 / 5 acceptance checks pass**, real Nest/PostgreSQL/BullMQ/Redis backend |
| Chromium workflows/layout/axe | **16 / 16 checks pass**, zero page/CSP exceptions |
| Automated axe A/AA | **Zero violations** in sign-in, sender/refund and operator states; one incomplete rule on sign-in needs human review |
| Browser layouts | Sign-in, sender and operator have no 360px page overflow or clipped headings |
| Web install/build | Independent npm ci, typecheck, Next production export pass |
| Node advisory snapshot | Zero known findings at verification time |

Backend cases cover create/idempotency payload binding, actual valid-other-sender scope, role/origin/intent, strict fields/bounded money, legal/illegal states, required payout proof, stale commands, terminal races, atomic failure/outbox, exactly-one internal credit after a lost worker acknowledgement, pre-enqueue pipeline recreation, direct SQL invariant attacks, immutable timestamps/terms/receipts, actual bound SSE/logout and actual Redis job metadata.
