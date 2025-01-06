# ADR 001 — Database authority for milestones; outbox authority for recovery

**Status:** accepted.

## Context

An optimistic frontend can skip steps. Two workers can redeliver one refund. A service can commit FAILED and crash before enqueueing recovery. A sender can disconnect during multiple milestones.

