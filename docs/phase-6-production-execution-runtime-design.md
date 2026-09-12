# Phase 6: Production Execution Runtime Design

## Decision

Phase 6 will use a **database-backed queue adapter** with an always-on, single-process worker in the managed FlowForge service. The queue interface remains provider-agnostic so a later Redis, cloud queue, or multi-worker adapter can replace it without changing execution-control APIs. This choice fits the existing Express, Drizzle, MySQL/TiDB-compatible, workspace-scoped architecture and avoids an external queue dependency.

> The worker is an execution control plane, not a new scheduler. It processes immediately eligible jobs, delayed retry jobs, and stale-lease recovery. It does not add workflow cron scheduling or long-lived wait nodes in Phase 6.

## Lifecycle and state transitions

| Entity | States | Centralized rule |
| --- | --- | --- |
| Execution | `pending`, `queued`, `running`, `retrying`, `cancelling`, `cancelled`, `succeeded`, `failed`, `stalled` | Only the lifecycle service may transition an execution; terminal states are immutable. |
| Node step | `pending`, `ready`, `running`, `waiting`, `retrying`, `skipped`, `succeeded`, `failed`, `cancelled` | A worker owns a running step; each attempt is persisted before its runtime begins. |
| Queue job | `queued`, `claimed`, `completed`, `failed`, `dead` | A job is atomically claimed through a lease owner and expiry; duplicate delivery is rejected by current execution state. |

An API start request validates the active workspace, workflow, permission, input and idempotency key. It persists an immutable workflow-definition snapshot and an execution record before queueing the initial job. The HTTP response returns immediately with the execution identifier and current state; it never runs a workflow inline.

## Persistence extension

The Phase 6 migration will extend existing execution records with workspace, actor, trigger, idempotency, input fingerprint, workflow snapshot, attempt, retry policy, cancellation, heartbeat, and update metadata. It will extend step records with attempt, worker identity, heartbeat, and expanded state support. Two new tables will provide durable queue jobs and append-only execution events.

| Table | Purpose | High-value query patterns |
| --- | --- | --- |
| `executions` | Stable run identity, execution snapshot, lifecycle state, idempotency, cancellation and final result. | Workspace/workflow history, state, idempotency lookup, stale heartbeat. |
| `execution_steps` | Per-node state, attempt, worker, timing, safe input/output/error data. | Node progress by execution and sequence. |
| `execution_jobs` | Queue job, retry run-after value, claim owner, lease expiry, attempts and terminal queue result. | Eligible queue claim and stale-lease scan. |
| `execution_events` | Ordered, safe runtime lifecycle/event stream for replay and debugging. | Execution event cursor and latest state recovery. |

No secret, raw credential, credential-reference ID, or unredacted provider payload may be persisted in a job or event. Existing safe execution output and error contracts remain the source of node-level diagnostics.

## Queue and worker contract

The narrow queue contract supports enqueue, claim, heartbeat, acknowledge, release for retry, dead-letter, and stale-job recovery. The initial database adapter claims a job with a conditional update: only a `queued` job whose `runAfter` is due, or an expired `claimed` job, may become `claimed` for the current worker ID. The worker re-checks execution state after claim, ensuring duplicate jobs cannot run an already active or terminal execution.

The worker receives a stable startup worker ID. It starts only under the always-on runtime profile, scans once for stale work at startup, and uses a bounded loop to claim due jobs. A running execution refreshes both execution heartbeat and job lease at safe node boundaries. Recovery is idempotent: expired claims are either released to `queued` or marked terminal with safe recovery metadata according to the persisted attempt limit.

## Retry and cancellation semantics

Phase 6 introduces execution-level retries only. This avoids silently re-running a completed side-effecting node until individual nodes expose a safe idempotency strategy. Validation, permission, workflow-not-found, cancellation, and configuration failures are non-retryable. Normalized transient provider/network-like errors and unexpected internal errors may be retried up to the persisted maximum with bounded exponential delay and a durable `runAfter` value.

Cancellation is a persisted request. The cancellation API can transition `pending`, `queued`, `running`, or `retrying` work to `cancelling` idempotently; a worker observes it before each node and finishes the run as `cancelled`. Completed side effects are not rolled back.

## Event delivery and UI model

Every transition and safe runtime event is appended with a per-execution sequence. `GET /executions/:id/events` streams all persisted events after an optional cursor and then follows the in-process fan-out for low-latency updates. The client may re-fetch execution details and event history if the stream disconnects. This preserves usefulness after a refresh and prevents a lost SSE connection from becoming a lost execution.

The existing editor workbench will retain deterministic dry-run behavior. Its real-run controls will start an execution, display queued/running/retrying/cancelling/stalled states, show node progress from persisted step records, and present cancel/retry actions only when the active workspace role has `execution:run` permission and the state permits the action.

## Security and audit boundaries

All execution-control operations use the current identity, active workspace and `execution:read`/`execution:run` permissions. The execution repository always resolves a workflow through the active workspace before returning it. Start, cancel, retry and recovery actions produce safe audit metadata: execution ID, workflow ID, trigger type, state, attempt and result code only. Event and UI serialization remove raw credentials and never include secret-resolver output.

## Explicit limitations retained in Phase 6

Phase 6 does not introduce an external queue provider, cron workflow scheduling, long-lived delay nodes, multi-region coordination, node-level retry replay, an external observability vendor, provider activation, or real HTTP delivery. Those can build on the durable execution foundation without changing the control-plane contract.
