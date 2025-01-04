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
