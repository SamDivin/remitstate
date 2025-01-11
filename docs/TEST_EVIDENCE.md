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

The lost acknowledgement is injected after the refund SQL commit. The test identifies that transfer, re-executes it and verifies its single ledger row. This proves the local credit boundary, not an external bank refund. The Dart actual-server test exposed an infinite-response cancellation hang; the adapter now aborts its dedicated SSE connection, with a regression test. Flutter layout testing exposed a dropdown overflow, fixed with expanded width. Earlier failures are engineering feedback, not fabricated first-run success.

Browser tests use independent authenticated sender/operator contexts. They interrupt networking while the operator progresses the transfer, reconnect to full canonical history, download actual settlement evidence, drive failure/manual refund/replay, reload and verify second-user isolation. Accessibility scans are automated/state-scoped, not full WCAG or physical-device certification.

Evidence: [browser report](evidence/browser-verification.json), [native real-HTTP report](evidence/native-http.json), [PostgreSQL/Redis log](evidence/postgres-redis.log), [portable log](evidence/portable-tests.log), [Flutter log](evidence/flutter-tests.log), [Node audit](DEPENDENCY_AUDIT.json). Docker/Compose, real phones, signed releases, production rails/identity/FX/compliance/recovery and independent load/security remain open. Remote CI and publication are recorded separately when actually executed.
