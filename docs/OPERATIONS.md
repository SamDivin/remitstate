# Operations

## Modes

- No DATABASE_URL: PGlite, in-memory unless DATABASE_PATH names durable local storage.
- DATABASE_URL: actual PostgreSQL pool, SERIALIZABLE transactions, bounded retry of 40001/40P01.
- No REDIS_URL: explicitly manual SQL runner. OPS can dispatch pending refunds; there is no automatic BullMQ claim.
- REDIS_URL: actual Queue/Worker with stable transfer job IDs, five attempts and exponential backoff. Automatic SQL-outbox scan runs once per second, up to 100 intents per scan. Use a stable REFUND_QUEUE_NAMESPACE when recreating a service.
