# FlowForge Phase 5B: Workflow Intelligence Nodes

**Status:** Complete and verified for the deterministic, provider-neutral workflow-intelligence boundary.  
**Scope:** Decision, Switch, Transform, HTTP mock, Delay, Retry, Loop, and Merge nodes across validation, planning, safe dry-run execution, debugging, audit-compatible execution events, and Living Digital Workshop authoring.

## Delivered Capability

Phase 5B adds executable workflow intelligence without adding a networked integration, credential value, external service call, background worker, scheduler, or external AI provider. Every new node is registered in the canonical execution contract, validated before planning, represented in the existing canvas, included in deterministic execution history, and subject to the existing server-side workspace and role boundary.

| Node | Deterministic behavior | Safety boundary |
| --- | --- | --- |
| Decision | Evaluates named branch rules or a fallback comparison, then selects exactly one branch. | Branch edges opt into routing through their metadata; an unselected branch is persisted as skipped. |
| Switch | Evaluates multiple named cases with no fall-through, then resolves a default case. | Case JSON is validated and branch selection is deterministic. |
| Transform | Applies JSON rename, remove, set/nest, merge, split, conversion, flatten, coalesce, and append operations to a runtime value. | Operations use immutable runtime values; invalid JSON, paths, and operations fail safely. |
| HTTP Request | Constructs a credential-free request shape and returns a deterministic mock REST response, including configurable templated response headers and body. | No outbound request is made; embedded credentials in URLs are rejected; optional workspace approval references expose only an `approved` state to the mock result. |
| Delay | Calculates numeric or ISO-8601 duration and records a simulated pause. | Dry runs never sleep or schedule work. |
| Retry | Produces deterministic linear or exponential retry schedules with optional node-seeded jitter. | It plans timing rather than repeating external work; jitter is reproducible rather than random. |
| Loop | Iterates an array with a hard maximum of 100 items and exposes bounded loop context. | The graph remains acyclic; oversized arrays are safely truncated. |
| Merge | Waits for graph dependencies and produces first-complete, object, array, or wait-for-all style results from all available paths or an explicit selected-input list. | Merge nodes require at least two incoming paths; selected inputs must be existing, directly connected node IDs. |

## Runtime and Planner Semantics

The Phase 5B runtime is reusable and provider-neutral. Each intelligence runtime exposes `validate`, `execute`, `dryRun`, `debug`, `serialize`, `deserialize`, and `estimateExecution` behavior. This keeps node semantics separate from the execution service and does not change the existing AI Provider abstraction.

The existing deterministic DAG planner still rejects cycles. Execution then applies branch-edge filtering after an upstream Decision or Switch result is known. A skipped branch does not fail a downstream Merge, while a failed dependency still prevents normal downstream execution. Retry is intentionally permitted to produce its safe deterministic schedule after a failed dependency because it never replays external work.

> HTTP nodes are mock-only in this milestone. They return a reproducible response object with mock headers and echoed safe body data, but do not create a socket, issue a fetch request, use a credential, or contact a third party.

## Reference-Only HTTP Approvals and Authoring Clarity

The enhancement adds a tenant-scoped `workspace_credential_references` table. Each record contains only an opaque UUID, label, authorization category, approval/revocation state, creator, and timestamps. **No token, API key, password, header, secret value, or remote endpoint credential can be submitted to or stored by this boundary.** The creation service rejects every field beyond `label` and `authorizationScheme`; only owners may create or revoke references, while authorized workspace members may list safe metadata for HTTP-node selection.

Execution planning resolves every configured `credentialReferenceId` inside the active workspace. Unknown and revoked references block validation and dry runs. An approved reference changes only the deterministic mock diagnostics to `credentialReference: "approved"` and an `x-flowforge-credential-reference: approved` mock marker; it never makes a request or persists the reference identifier in a step result. Creation and revocation emit safe audit events containing only the authorization category or approval state.

Decision and Switch connections now receive the next available declared branch key when created. The key appears as a readable canvas-edge label, can be replaced by a human-friendly visible label, and round-trips through edge metadata without changing planning semantics. Selecting an edge opens an accessible edge inspector for the visible label and branch key. Transform nodes provide **Normalize contact**, **Build outbound payload**, and **Contact fallbacks** templates; Retry nodes provide **Fast recovery** and **Resilient delivery** templates, including optional deterministic jitter. Applying a template replaces only that node’s deterministic configuration and records its template identifier in node metadata.

## Canvas and Debugging

The Living Digital Workshop now offers searchable palette entries and typed inspector configuration for all eight intelligence nodes. The existing canvas card system displays compact behavior badges such as **Branch**, **Cases**, **JSON map**, **Mock REST**, **Simulated**, **Schedule**, **Bounded**, and **Sync paths**. It also marks configured mock-response scenarios, deterministic jitter, and explicit merge-source selection. The inspector renders safe previews for branch rules, JSON transforms, mock requests, duration settings, retry schedules, loops, and merge strategies.

The execution workbench retains the existing persisted node-step model. Intelligence output therefore appears in the same protected history and debug surface as earlier workflow and AI nodes, including branch choice, skipped-path reason, simulated duration, mock HTTP response, retry schedule, loop iteration summary, merge result, and transform output. A compact summary strip now surfaces operation count/result shape, mock status and scenario marker, retry jitter and planned schedule, and Merge input/source counts before the existing full JSON payload. It derives only from persisted final output and does not render request headers, credential references, or secrets.

## Deterministic Enhancement Details

Transform configuration now supports **coalesce** for the first available source value and **append** for immutable array extension. HTTP mock configuration accepts a response status, JSON response body, and JSON response headers; normal interpolation is applied to mock values, while request construction remains a no-network diagnostic only. Retry configuration accepts `jitterPercent` from 0 through 50. The schedule derives its bounded jitter from the node ID, so identical workflow definitions produce identical planned schedules.

Merge configuration accepts `inputNodeIds` as an optional JSON array of upstream node IDs. The validator reports a typed error for malformed lists, unknown nodes, and known nodes without a direct incoming edge. Execution reports only the selected sources that actually completed; branch-skipped inputs remain skipped rather than becoming merged data. These outputs are visible in the existing final debug payload and in compact canvas indicators, without revealing credential values, changing persistence structure, or adding a new execution transport.

## Validation and Authorization

The execution validator recognizes each new node type and checks configuration before a dry run. It rejects malformed runtime settings, invalid HTTP URL/method/timeout/status or mock JSON combinations, invalid duration values, retry counts/backoff/jitter policies, loop bounds, unsupported merge strategies, invalid case/branch JSON, missing or disconnected selected merge inputs, graph cycles, and other pre-existing structural errors. It also rejects a Decision or Switch edge whose metadata names an undeclared branch, and warns when a declared branch/default has no matching outgoing edge, an edge has no branch metadata, or a node is unreachable.

No client-held workspace value is trusted for execution. The current protected execution routes retain same-origin protection, active-workspace resolution, membership enforcement, editor/admin/owner run permissions, viewer denial, foreign-workspace concealment, final-only execution persistence, and existing post-success execution audit activity. The execution audit event now carries only safe primitive intelligence summaries—an intelligence-node count and a sorted node-type list. A failed intelligence run also supplies those same safe summaries to the existing in-product failure-notification boundary. The reference-only credential-approval table is an additive schema change; workflow definitions and execution step outputs remain canonical JSON persistence.

## Verification Evidence

| Gate | Result |
| --- | --- |
| Intelligence runtime suite | Verified Decision named/default branches, Switch cases, Transform coalesce/append, configured mock HTTP responses, deterministic retry jitter, explicit Merge sources, and invalid configuration behavior. |
| Planner and dry-run suite | Verified a protected orchestration graph with selected/unselected branches, explicit Merge synchronization, Transform, mock HTTP, bounded Loop, simulated Delay, deterministic Retry schedule, and selected-source validation. |
| Canvas and workbench suite | Verified all intelligence node definitions, default contracts, premium capability badges, compact safe summaries, and final protected debug payload rendering for branch, Transform, mock HTTP, loop, delay, retry, and merge outputs. |
| Declared branch validation | Verified undeclared branch-edge metadata is rejected and unmapped declared branch/default outputs are surfaced as explicit planning warnings. |
| Operations and RBAC coverage | Verified safe intelligence-node count/type audit metadata, failure-notification metadata, editor execution, and viewer denial for a protected intelligence workflow. |
| Credential-reference coverage | Verified reference-only input rejection, owner-only approval/revocation, member-safe listing, foreign-workspace denial, safe lifecycle audit metadata, unknown/revoked execution validation, and no reference identifier in mock-step output. |
| Canvas authoring coverage | Verified transform/retry template contracts and application, typed mock-response, jitter, and merge-source inspector controls, compact configured-node indicators, Decision branch auto-labeling, visible edge-label edits, and metadata round-tripping. |
| Full regression suite | `pnpm test` passed: **32 files / 111 tests**. |
| TypeScript and production build | `pnpm typecheck` and `pnpm build` passed. The existing non-blocking client bundle-size advisory remains. |
| Migration alignment and health | The reviewed additive `workspace_credential_references` migration was applied, a subsequent `pnpm drizzle-kit generate` reported **No schema changes**, and `GET /api/v1/health` returned HTTP `200`. |
| Authenticated credential exercise and cleanup | Two temporary password-authenticated workspaces verified owner approval, safe reference response shape, foreign-workspace denial, and owner revocation through protected REST routes. All temporary users, workspaces, references, audits, memberships, notifications, preferences, onboarding records, invitations, and sessions were removed; zero-count cleanup verification passed. |
| Authenticated runtime exercise | A temporary workspace created and ran a Decision → HTTP mock / skipped Delay → Merge → Retry workflow through the protected streaming endpoint. The result contained the selected branch, skipped-branch reason, mock-response marker, and retry schedule. All temporary user, workspace, workflow, execution, audit, preference, onboarding, notification, and session records were removed; a post-cleanup query returned zero records. |

## Explicitly Deferred

This milestone does not add actual HTTP delivery, credential-secret storage, OAuth/API-key connections, webhooks, background processing, real waiting, retry replay, distributed execution, worker queues, cancellation, dynamic fan-out persistence, workflow schedulers, or an external AI provider. These controlled deterministic seams are intended to support separately approved future integrations without weakening the current workspace, audit, or dry-run guarantees.
