# FlowForge Phase 4B: Enterprise Operations Milestone

**Status:** Complete and verified for the current product boundary.  
**Scope:** Tenant-authorized audit history, workspace activity, in-product notifications, scoped search, readiness onboarding, and real-data dashboard enhancements.

## Delivered Capability

Phase 4B adds an operations layer without changing the canonical workflow model or the deterministic dry-run engine. The operations model is tenant-scoped by the active server-authorized workspace and uses only durable product facts. It does not create synthetic activity, placeholder analytics, cross-workspace search results, or external notification delivery.

| Capability | Delivered behavior | Access boundary |
| --- | --- | --- |
| Append-only audit history | Stores safe action, actor, resource, bounded metadata, and time after successful authorized mutations. No update or delete API exists. | **Owner** and **admin** can read the audit register. |
| Shared activity | Presents recent persisted audit records as workspace activity. | All current workspace members can read. |
| In-product notifications | Stores per-user, workspace-scoped notification records with read, read-all, and dismiss transitions. | Only the notification’s current user in the active workspace can read or mutate it. |
| Delivery preferences | Persists in-product, dry-run-failure, and collaboration-update delivery choices and enforces them before creating a notification. | Only the current user can read or update preferences for the active workspace. |
| Scoped search | Searches only authorized active-workspace workflows, members, and audit activity. | All current workspace members can read. |
| Readiness onboarding | Derives checklist state from workspace configuration, workflow presence, dry-run evidence, and member count. | Per-user dismissal and completion state within the active workspace. |
| Dashboard | Computes workflow, member, execution, outcome, success-rate, recency, and activity values from persisted data. | All current workspace members can read. |

## Persistence and Safety Boundary

The applied additive migration `0007_redundant_proudstar.sql` creates these indexed tables: `workspace_audit_events`, `user_notifications`, and `workspace_onboarding`. The applied additive migration `0008_freezing_taskmaster.sql` creates `user_notification_preferences` with a unique workspace/user boundary and a user lookup index. The Drizzle generator subsequently reported **no schema changes**, confirming the generated schema, migration journal, and current definitions are aligned.

Audit metadata is restricted to bounded primitive values. Keys suggesting password, token, secret, session, credential, authorization, or cookie material are filtered before persistence and before response mapping. Notification bodies and audit payloads never receive invitation acceptance tokens, password hashes, session tokens, or configuration secrets.

> Event records are written only after their underlying authorized mutation has succeeded. The route layer awaits the event write, so a later operations-storage failure is surfaced rather than silently represented as an invented or confirmed audit entry. Future transactional consolidation can make business mutation and audit persistence atomic if the product requires that stricter guarantee.

## Event Sources

The operations event writer is deliberately injected into routers to avoid changing the workflow-execution domain signatures or introducing a dependency cycle with identity services. It emits only post-success events from real server actions.

| Product action family | Recorded actions | Notification behavior |
| --- | --- | --- |
| Workflows | `workflow.created`, `workflow.updated`, `workflow.deleted` | Audit/activity only. |
| Dry-runs | `execution.completed`, `execution.failed` | A failed dry-run creates an in-product notification for the initiating user. |
| Workspace lifecycle | `workspace.created`, `workspace.renamed`, `workspace.settings_updated`, `workspace.ownership_transferred` | A new owner receives an ownership notification. |
| Membership | `member.role_updated`, `member.removed` | A member whose role changes receives an in-product notification while retaining access. |
| Invitations | `invitation.created`, `invitation.revoked`, `invitation.resent`, `invitation.accepted` | An accepting user receives a workspace-joined notification; opaque delivery tokens are excluded. |

## HTTP and Interface Surface

The protected REST surface is mounted at `/api/v1/operations`. Every request establishes identity and active workspace membership server-side before performing work. Workspace identifiers in the path must equal that active membership boundary.

| Endpoint group | Purpose |
| --- | --- |
| `GET /workspaces/:id/audit` | Owner/admin governance audit listing with bounded filters and offset pagination. |
| `GET /workspaces/:id/activity` | Member-visible real activity listing. |
| `GET /workspaces/:id/search` | Validated workspace-scoped search. |
| `GET /workspaces/:id/dashboard` | Real aggregate operational metrics and recent activity. |
| `GET /workspaces/:id/onboarding` and `POST /workspaces/:id/onboarding/dismiss` | Derived readiness and persisted per-user dismissal. |
| `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read`, `DELETE /notifications/:id` | Per-user in-product notification center state. |

The authenticated Living Digital Workshop now contains a live operational-pulse panel, bounded workspace search, a computed readiness checklist, member-visible activity, an owner/admin audit register, and a responsive in-product notification center. Its delivery controls persist the current user’s preference for all in-product alerts, dry-run failures, and collaboration updates. Loading, empty, error, restricted, and compact viewport states are explicit. No dashboard value is hardcoded as a business metric.

## Verification Evidence

| Gate | Result |
| --- | --- |
| TypeScript | `pnpm typecheck` passed. |
| Regression suite | `pnpm test` passed: **22 files / 63 tests**. |
| Production build | `pnpm build` passed for Vite frontend and bundled Express backend. The existing bundle-size advisory remains non-blocking. |
| Migration alignment | `pnpm drizzle-kit generate` reported **No schema changes, nothing to migrate** after `0008` was applied. |
| Development health | `GET /api/v1/health` returned HTTP `200`. |
| Built runtime | The temporary built production server returned the versioned health payload successfully and was stopped. |
| Authenticated operations runtime | A temporary account and workspace successfully registered, created a workflow, then returned real dashboard, activity, owner audit, search, and derived onboarding responses. The temporary user, workspace, workflow, audit, onboarding, and session records were removed; a post-cleanup database query returned zero records for all verification identifiers. |
| Notification-preference runtime | A separate temporary authenticated workspace returned enabled defaults and persisted `executionFailureEnabled: false` through the guarded preference endpoint; its preference, workspace, user, and session records were removed afterward. |

Focused automated coverage verifies audit ordering and metadata filtering, notification user isolation and state transitions, persisted preference enforcement by notification category, workspace-only search, readiness and dashboard derivation, viewer read versus governance-audit restrictions, foreign-workspace denial, workflow and execution post-success event emission, and collaboration invitation event safety.

## Explicitly Deferred

This milestone intentionally does **not** introduce email sending, push delivery, realtime streams, background workers, retries, schedulers, AI or LLM behavior, external integrations, distributed execution, or modification to the deterministic dry-run engine. Notifications and their current delivery preferences remain durable **in-product** state and provide a future-safe boundary for a separately approved delivery system.

## Follow-up Enhancement: Live Operations Delivery and Reporting

The follow-up enhancement adds connected-client delivery, navigable history, and richer execution reporting without altering workflow definitions or the dry-run engine.

| Enhancement | Delivered behavior | Authorization and safety boundary |
| --- | --- | --- |
| Live in-product delivery | The browser opens a credentialed Server-Sent Events connection that receives only preference-allowed notification records for its authenticated user and workspace. A thirty-second API refresh provides recovery if a connection is interrupted or served from a different autoscaled instance. | The stream resolves the workspace from a bounded query value solely for the stream transport and verifies membership server-side; standard REST routes still require the workspace header. Per-user stream routing prevents another member or workspace from receiving the event. |
| Cursor history | Activity and audit history use opaque base64url continuation tokens derived from created time and ID, with bounded page sizes and validated filters. | Activity remains member-readable; audit history remains owner/admin-only. Workspace paths must equal the active server-authorized workspace. |
| CSV export | Activity and audit history can be downloaded as bounded CSV exports. Formula-leading cells are prefixed, fields are quoted, and already-filtered metadata is used. | The same read permission model is enforced at export routes. No secret-bearing metadata is introduced into the export. |
| Execution trends | The operational dashboard derives fourteen UTC daily buckets for succeeded, failed, active, total, and average duration values from persisted workspace dry-runs, then renders a branded stacked bar chart. | The chart has an explicit no-data state and never inserts sample metrics. |

> The live transport is production-useful for connected clients and resilient through the REST refresh fallback. Strict sub-second fan-out across multiple autoscaled instances would require a shared realtime broker or a single reserved serving process; neither was introduced because this milestone intentionally retains the current no-external-integration boundary.

The enhancement was verified with a temporary authenticated workspace that completed a real safe dry-run. Its activity history returned an opaque next cursor, its CSV export contained the actual audit row, and the dashboard trend contained the corresponding succeeded daily bucket and duration. The stream route established an authenticated persistent connection after server-verified workspace resolution. All temporary user, workspace, execution, audit, preference, onboarding, and session records were removed afterward.

The complete regression suite passed with **23 files and 66 tests**. TypeScript, the production build, Drizzle alignment, and the development health endpoint also passed. Focused tests additionally prove stream workspace/user isolation, preference-aware live publication, stable cursor continuation, tenant-only CSV export, formula hardening, history role boundaries, and fourteen-day trend aggregation.
