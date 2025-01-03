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
