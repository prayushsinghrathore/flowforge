# Phase 6: Production Execution Runtime Evidence

## Implemented foundation

Phase 6 adds a durable, database-backed execution control plane to FlowForge. A normal execution start now validates the active workspace workflow, writes an execution record before work is dispatched, persists a queue job, appends an `ExecutionQueued` event, and returns HTTP `202 Accepted` with the stable execution ID. The request does not execute graph nodes inline.

| Area | Implementation |
| --- | --- |
| Lifecycle | Central transition guard supports `pending`, `queued`, `running`, `retrying`, `cancelling`, `cancelled`, `succeeded`, `failed`, and `stalled`. Terminal states cannot return to active states. |
| Persistence | `executions` now records workspace, actor, trigger, input fingerprint, idempotency key, workflow snapshot, attempt, cancellation and heartbeat fields. Steps record attempts, worker identity and heartbeat. |
| Queue | `execution_jobs` persists executable/retry jobs, run-after timestamps, lease ownership, expiry, attempts, and terminal job state. |
| Worker | The always-on service starts an in-process worker. It conditionally claims due work, transitions the execution to running, persists safe lifecycle/runtime events, runs the existing graph semantics, and acknowledges terminal work. |
| Recovery | Expired claimed jobs are released to the queue; a running execution is moved through `stalled` to `queued` and an `ExecutionRecovered` event is stored. The scan runs in the worker loop. |
| Cancellation | A workspace member with `execution:run` can persist a cancellation request. The worker checks before every planned node and completes the execution as cancelled. |
| Retry | A retryable execution-level failure can enqueue a bounded exponential retry job. Manual retry creates a new queued execution, leaving a terminal run immutable. |
| Idempotency | `Idempotency-Key` is scoped by workspace, workflow, actor and key. Matching input returns the existing run; conflicting input returns a conflict response. |
| Events | `execution_events` stores ordered safe events. The events endpoint replays by cursor and polls persisted state before emitting a terminal event. |
| UI | The workflow editor retains legacy dry-run diagnostics and adds **Queue run**, state-aware **Cancel**, and failed-run **Retry** actions. The workbench follows the persisted event stream and refreshes final steps. |

## API additions

| Endpoint | Behavior |
| --- | --- |
| `POST /api/v1/workflows/:workflowId/executions` | Creates and queues a durable execution; accepts `Idempotency-Key`; returns `202`. |
| `GET /api/v1/workflows/:workflowId/executions` | Lists workspace-scoped durable history. |
| `GET /api/v1/executions/:executionId` | Returns a workspace-scoped execution detail record. |
| `POST /api/v1/executions/:executionId/cancel` | Persists an idempotent cancellation request for active work. |
| `POST /api/v1/executions/:executionId/retry` | Creates a new queued execution from a failed run. |
| `GET /api/v1/executions/:executionId/events?after=n` | Replays safe persisted events after a cursor and follows the current execution until terminal. |

All execution routes retain the existing identity, active-workspace, same-origin mutation, and `execution:read`/`execution:run` checks. Queue records and events contain no raw credentials, secret-resolver output, or provider payloads.

## Migration

Migration `drizzle/0012_nostalgic_giant_girl.sql` adds `execution_events`, `execution_jobs`, lifecycle/status extensions, worker/cancellation/idempotency metadata, and relevant queue/history indices. The managed database migration was reviewed and applied as additive DDL. The TiDB/MySQL engine required the execution-table columns and the idempotency constraint to be applied in separate `ALTER TABLE` operations; no destructive operation was used.

## Verification performed

Focused lifecycle, worker, and execution route regressions pass. The full suite currently passes with **34 test files and 115 tests**. A fresh TypeScript typecheck, production build, Drizzle alignment check, and live `/api/v1/health` check pass after the Phase 6 runtime, route, client transport, and editor updates.

## Known limitations

The worker foundation is intentionally queue-provider agnostic but currently uses a single database-backed queue consumer in the always-on FlowForge process. It does not yet support multi-process lease contention testing, distributed event fan-out, external queue providers, cron triggers, node-level safe retry checkpoints, or external HTTP/provider side effects. Actual provider and HTTP transport remain separately gated by the existing credential/provider policy; Phase 6 does not enable a secret or external integration by itself.
