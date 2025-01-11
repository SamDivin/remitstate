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
