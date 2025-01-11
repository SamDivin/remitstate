# Operations

## Modes

- No DATABASE_URL: PGlite, in-memory unless DATABASE_PATH names durable local storage.
- DATABASE_URL: actual PostgreSQL pool, SERIALIZABLE transactions, bounded retry of 40001/40P01.
- No REDIS_URL: explicitly manual SQL runner. OPS can dispatch pending refunds; there is no automatic BullMQ claim.
- REDIS_URL: actual Queue/Worker with stable transfer job IDs, five attempts and exponential backoff. Automatic SQL-outbox scan runs once per second, up to 100 intents per scan. Use a stable REFUND_QUEUE_NAMESPACE when recreating a service.

The first schema bootstrap uses a migration/owner role. A reviewed migration process and a restricted runtime role are production gates. SQL invariants protect ordinary DML, not a hostile schema owner. The implementation supports one logical demo service; multi-dispatcher/retention/throughput hardening is not claimed as benchmarked.

## Start

Node 22 recommended. `npm ci && npm run typecheck && npm test && npm run build && npm start`. Port 4037; `/apps/remitstate/`. The production environment requires DEMO_AUTH_ENABLED=true to explicitly acknowledge the synthetic identities. Set DEMO_PASSWORD before first bootstrap; changing it does not rotate already seeded password hashes. Use separate database and namespace per environment.

Compose and Dockerfile are supplied but not container-executed. Copy .env.example to .env; credentials are development-only. Never expose PostgreSQL/Redis to an untrusted network. The Compose stack persists Postgres and Redis volumes and starts the API after health checks. This is not an operations SLA, TLS gateway, restricted-role migration deployment or backup policy.

## Recovery

The SQL outbox remains pending until the atomic credit transaction completes. A transient enqueue failure leaves the durable intent for the next scan. If a BullMQ job exhausts retries, inspect infrastructure and use OPS “Dispatch pending refunds”: this explicitly removes that failed job then recreates its stable transfer-bound execution. A manual replay is another bounded five-attempt execution, not an unbounded hidden refund loop. A completed SQL credit is never duplicated by replay or Redis loss.

A lost worker acknowledgement after commit is safe: terminal transfer/credit/history already exist. No provider HTTP request is made, so this result must not be generalized to bank refunds without a separately reviewed provider idempotency/reconciliation contract. Monitor pending intent age, failed jobs, worker errors, serialization retries, stream counts and infrastructure health before adapting this to a real service.

## Live clients and disposal
