# FlowForge Phase 4 Roadmap

## Purpose

Phase 4 extends the completed password identity, opaque-session, workspace-membership, workflow tenancy, and IDOR-protection foundations. It does not redesign the workflow editor, alter execution behavior, introduce AI nodes, or weaken any server-side authorization control.

## Phase split

| Sub-phase | Outcome | Included capabilities | Explicitly deferred |
|---|---|---|---|
| **4A — Collaboration Core** | A workspace can safely operate as a multi-user team. | Invitations, membership administration, OWNER/ADMIN/EDITOR/VIEWER RBAC, workspace settings, invitation/member/role/security migrations and tests. | Audit logs, activity timeline, notification center, global search, onboarding, dashboard widgets. |
| **4B — Enterprise Operations** | A governed workspace can observe, discover, and operate on real collaboration events. | Append-only audit logs, activity feed, notification infrastructure, authorization-scoped search, readiness-based onboarding, real-metric dashboard enhancements. | AI execution changes, external integrations, synthetic charts, fake activity, or background delivery workers unless separately approved. |

## 4A implementation order

| Order | Work package | Key server-side guarantees |
|---:|---|---|
| 1 | Role model and migration | Expand workspace membership from `OWNER`/`MEMBER` to `OWNER`/`ADMIN`/`EDITOR`/`VIEWER`. Existing `OWNER` records remain owners; existing `MEMBER` records migrate to `EDITOR` to preserve previously granted workflow access. |
| 2 | Central permission policy | Every protected workflow, execution, member, invitation, and workspace-settings route resolves permission from the authenticated membership, never from the browser. |
| 3 | Invitations | Persist normalized recipient email, assigned role, inviter, workspace, expiry, and a hash of a cryptographically random opaque token. Prevent duplicate invitations and existing-member invitations; accept once, transactionally. |
| 4 | Member management | Owner/admin member listing, filtering, role changes, and removal. Guard against self-removal, removal/demotion of the final owner, and administrator changes to owners. Ownership transfer remains owner-only. |
| 5 | Workspace settings | Owner-governed name, description, timezone, and validated future-facing presentation/default fields. Browser hints do not substitute for authorization. |
| 6 | Collaboration UI and tests | Workspace administration routes and Living Digital Workshop controls, with keyboard-accessible dialogs, clear denied states, tenant isolation tests, and no fabricated member or invitation records. |

## 4A permission matrix

| Operation | Owner | Admin | Editor | Viewer |
|---|:---:|:---:|:---:|:---:|
| Read workflows and executions | Yes | Yes | Yes | Yes |
| Create, edit, delete workflows | Yes | Yes | Yes | No |
| Validate, plan, and dry-run | Yes | Yes | Yes | No |
| Invite, remove, and change non-owner members | Yes | Yes | No | No |
| Transfer ownership or change owner role | Yes | No | No | No |
| Update workspace settings | Yes | No | No | No |

## 4B implementation order

| Order | Work package | Constraint |
|---:|---|---|
| 1 | Audit-log and activity-event foundation | Immutable, append-only records created only from real server-side actions; include actor, workspace, resource, action, timestamp, and safe metadata. |
| 2 | Activity timeline and audit search/export | Workspace-scoped pagination, filters, and JSON export; no invented historical activity. |
| 3 | Notification center | Stored notifications, read/dismiss state, and in-product event production. A mock email or external delivery system is not treated as a production sender. |
| 4 | Scoped global search | Debounced search over only the authorized workspace’s real workflows, members, activities, and audit records. |
| 5 | Onboarding and dashboard | Checklists and widgets derived from account, membership, workflow, and execution readiness; metrics only where source data exists. |

## Completion gates

Each sub-phase requires additive migrations, database verification, centralized authorization tests, explicit cross-workspace checks, accessibility review, strict type checking, full Vitest success, production build, authenticated runtime verification, and a checkpoint. Phase 4B does not begin until 4A’s role migration and permission enforcement are stable.
