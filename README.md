# RemitState

**Money moves. Uncertainty shouldn’t.**

An inspectable transfer lifecycle: strict state transitions, live sender milestones and deterministic recovery when the simulated payout leg fails.

NestJS 11 · PostgreSQL · BullMQ / Redis · Flutter / Dart · Next.js  
Designed and engineered by **Kwitonda Sam Divin** · Kigali, Rwanda

[Architecture](docs/ARCHITECTURE.md) · [State-machine decision](docs/ADR-001-transfer-authority.md) · [Verification](docs/TEST_EVIDENCE.md) · [Operations](docs/OPERATIONS.md)

![RemitState: actual sender workspace, immutable milestones and refund evidence](docs/media/workspace.webp)

## Why I built it

A payment spinner says almost nothing about where a transfer stands. A vague retry policy says even less about what happens after a failed payout. I built RemitState to make both boundaries explicit: **which state changes are legal, what evidence each one creates, and why retrying a refund cannot create a second credit**.

This is a financial-systems demonstrator with **synthetic funding, payout references and internal refund credits**. It does not move real money, quote FX, connect to banks or certify a regulated remittance service.

## The state is the contract

```mermaid
stateDiagram-v2
  [*] --> INITIATED: Sender records intent
  INITIATED --> FUNDED: Operator confirms synthetic custody
  FUNDED --> DISPATCHED: Operator simulates rail dispatch
  DISPATCHED --> SETTLED: Payout reference required
  DISPATCHED --> FAILED: Reason and refund intent commit together
  FAILED --> REFUNDED: Worker commits one principal credit
  SETTLED --> [*]
  REFUNDED --> [*]
```

- **Not just UI rules.** PostgreSQL triggers reject skipped states, modified transfer terms, forged revisions and mutable milestone history.
- **Ambiguous HTTP responses are recoverable.** An actor-scoped idempotency key binds the normalized request to its stored response. Changed payloads under an old key are rejected.
- **Competing terminal decisions have one winner.** Revision checks, row locks and serializable transactions prevent both settlement and failure from committing at the same revision.
- **Failure includes recovery intent.** Its milestone and refund-outbox row share the same SQL transaction.
- **A retry is not another refund.** The worker derives the full principal from the locked transfer. A unique transfer-bound credit and the REFUNDED milestone commit together.
- **Live views come from committed truth.** Browser and Dart clients receive authenticated SSE snapshots; reconnect reconstructs the complete journal rather than trusting missed client events.

## Run the web/API workspace

Node 22 recommended. No external service is required for the explicitly labelled portable SQL demonstration.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

Open **http://localhost:4037/apps/remitstate/**. For a remote development sandbox, use its forwarded HTTPS URL. The server binds to `0.0.0.0`.

| Demo identity | Role | Can do |
|---|---|---|
| `sam` | Sender | Create and inspect only Sam’s transfers |
| `ines` | Separate sender | Create and inspect only Inès’s transfers |
| `ops` | Operations simulator | Inspect all synthetic transfers; advance legal funding/payout steps; dispatch pending refunds |

Local seeded password: `demo-progress2023`. These are fictitious demo identities, not production accounts. Open a second browser profile/context to observe sender and operator views simultaneously.

Without `REDIS_URL`, refund processing is an **explicit manual SQL runner**, not BullMQ. The operations desk’s **Dispatch pending refunds** action drains pending intent. Configure PostgreSQL and Redis for automatic workers; do not mistake the portable preview for an external payment rail.

```sh
# Against disposable local test infrastructure with CREATE/DROP DATABASE access:
ADMIN_DATABASE_URL=postgresql://admin:password@localhost:5432/postgres \
TEST_REDIS_URL=redis://localhost:6379 npm run test:postgres
```

Docker/Compose is supplied: copy `.env.example` to `.env`, choose local credentials, then `docker compose up --build`. **Container execution is not verified in this environment.** The separately executed PostgreSQL/Redis integration suite is not presented as a Docker result.

## Native sender client

The [`mobile/`](mobile/README.md) Flutter app is a real HTTP/SSE client, not a WebView. It displays committed state history, payout references and internal refund evidence. It reconnects streams and refreshes on resume. Session tokens stay in memory; restarting the app requires sign-in. HTTPS is required outside explicit debug development.
