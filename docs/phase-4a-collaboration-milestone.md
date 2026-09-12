# FlowForge Phase 4A — Collaboration Core

## Outcome

Phase 4A delivers the collaboration and workspace-governance foundation on top of FlowForge’s existing password identity, opaque-session, workspace-tenancy, workflow CRUD, and dry-run execution boundaries. The milestone adds durable invitations, explicit workspace roles, centralized server authorization, member administration, ownership transfer, workspace settings, and a real authenticated management surface. Existing workflow definitions and execution behavior remain unchanged.

## Persisted model and migration

The applied `0005_dashing_wolf_cub.sql` migration adds the `workspace_invitations` table and additive workspace settings fields. It expands `workspace_members.role` from the legacy two-role model to `owner`, `admin`, `editor`, and `viewer`. The migration deliberately executes `UPDATE workspace_members SET role = 'editor' WHERE role = 'member'` before replacing the enum, preserving established member workflow access.

| Persisted concern | Phase 4A implementation |
|---|---|
| Workspace role | `owner`, `admin`, `editor`, or `viewer` is stored only in `workspace_members`. |
| Invitation token | A random 32-byte opaque token is returned only as a development-delivery preview; the database stores a SHA-256 hash. |
| Active invite uniqueness | A unique `activeKey` of `workspaceId:normalizedEmail` prevents multiple active invitations for the same recipient in a workspace. |
| Invitation state | `pending`, `accepted`, `revoked`, and `expired`, with timestamps and expiry. |
| Workspace settings | Name, optional description, IANA timezone, bounded JSON-encoded execution defaults, and theme preference. |

The initial multi-statement database apply exposed a TiDB incompatibility with the generated `text DEFAULT ('{}')` syntax. The migration was corrected to the TiDB-compatible `varchar(2048) DEFAULT '{}'` representation, the partially applied state was inspected, and only the remaining statements were applied. A generated follow-up metadata migration (`0006_steep_spiral.sql`) records the same safe final column definition.

## Authorization architecture

The permission model is centralized in `server/identity/permissions.ts` and is applied after the existing opaque-session identity and active-workspace membership checks. The browser’s selected workspace remains a request hint only; authorization always derives from the authenticated membership on the server.

| Permission | Owner | Admin | Editor | Viewer |
|---|:---:|:---:|:---:|:---:|
| Read workflows and executions | Yes | Yes | Yes | Yes |
| Create, update, and delete workflows | Yes | Yes | Yes | No |
| Validate, plan, and dry-run workflows | Yes | Yes | Yes | No |
| Manage members and invitations | Yes | Yes | No | No |
| Update workspace settings | Yes | No | No | No |
| Transfer ownership | Yes | No | No | No |

Workflow and execution routes now use explicit `requireWorkspacePermission` checks in addition to their prior identity, workspace, same-origin, and tenant-scoped repository protections. Viewer workflow mutation and execution initiation are denied by the server, not conditionally hidden by the client.

## Collaboration API

All mutation endpoints retain same-origin validation. All workspace administration endpoints authenticate the user and resolve authorization from their membership in the path workspace.

| Endpoint | Behavior |
|---|---|
| `PATCH /api/v1/workspaces/:id/settings` | Owner-only workspace settings update. |
| `GET /api/v1/workspaces/:id/members` | Owner/admin member list. |
| `PATCH /api/v1/workspaces/:id/members/:memberId` | Owner/admin role update for non-owner targets. |
| `DELETE /api/v1/workspaces/:id/members/:memberId` | Owner/admin removal with self-removal and owner-target protections. |
| `POST /api/v1/workspaces/:id/ownership-transfer` | Owner-only transfer; target becomes owner and former owner becomes admin transactionally. |
| `GET /api/v1/workspaces/:id/invitations` | Owner/admin invitation list. |
| `POST /api/v1/workspaces/:id/invitations` | Owner/admin creation of a seven-day invitation with role assignment and development-delivery token preview. |
| `POST /api/v1/workspaces/:id/invitations/:invitationId/revoke` | Owner/admin cancellation of a pending invitation. |
| `POST /api/v1/workspaces/:id/invitations/:invitationId/resend` | Owner/admin atomic revoke-and-replace operation. |
| `POST /api/v1/workspaces/invitations/accept` | Authenticated one-time acceptance after token hash, expiry, status, and normalized recipient-email verification. |

## Authenticated interface

The Living Digital Workshop dashboard now includes a **Collaboration** navigation entry and a real Workspace administration panel. Owners and administrators can load members and pending invitations, search and role-filter members, create or revoke invitations, expose a development delivery token, resend pending invitations, update roles, remove members, and—when owner—transfer ownership and open workspace settings. Editors and viewers receive an explicit denied state explaining that workflow and execution inspection remains available while workspace administration is restricted.

Every authenticated user also sees **Join room**, an invitation-token acceptance dialog that calls the real acceptance API and refreshes server-backed workspace membership. No mock members, invitations, activity, email delivery, or dashboards were added.

## Verification evidence

| Gate | Result |
|---|---|
| Schema baseline | Before migration: 1 user, 1 workspace, 1 owner membership, 0 workflows, 0 executions. |
| Managed database verification | Expanded enum, settings defaults, invitation table, token-hash unique constraint, active-invite key, and indexes confirmed. |
| Runtime invitation lifecycle | Temporary accounts: 43-character opaque token; duplicate active invite `409`; acceptance `200`; second token use `404`; assigned membership role verified. |
| Runtime administration | Owner settings update `200`; editor member-management denial `403`; owner role update `200`; ownership transfer `200`. |
| Runtime cleanup | Temporary Phase 4A users, workspaces, memberships, sessions, and invitations were removed; baseline returned to 1 user, 1 workspace, and 1 membership. |
| Automated tests | `pnpm test` passed: **19 files, 53 tests**. |
| Type safety | `pnpm typecheck` passed. |
| Production build | `pnpm build` passed. |
| Development health | `GET /api/v1/health` returned `200`. The pre-existing health lifecycle value remains `phase: 3`; this milestone is documented as Phase 4A without retroactively renumbering historical execution work. |

Automated coverage now includes migration ordering, token hashing and one-time acceptance, expiry, duplicate prevention, atomic resend replacement, ownership protections and safe transfer, workflow and execution RBAC, explicit viewer UI denial, workspace collaboration route isolation, and foreign-workspace denial across invitation listing, creation, revocation, resend, settings, members, and ownership transfer.

## Intentional limits and Phase 4B handoff

Phase 4A does not send real email. The API’s token preview is intentionally labeled `development-preview`; production delivery requires a separately approved email provider, secure send queue, and no-token logging policy. Phase 4A also excludes audit trails, activity timelines, notification delivery, global search, onboarding, and data-backed dashboard analytics. Those capabilities remain the documented **Phase 4B — Enterprise Operations** scope.

The Vite production build continues to warn that the main JavaScript bundle exceeds 500 kB after minification. This is a performance follow-up, not a correctness or authorization defect.

## Rollback considerations

The migration is additive except for the membership enum replacement, which safely maps legacy `member` values to `editor`. Restoring application code to a checkpoint before Phase 4A without restoring the database can leave newer `admin`, `editor`, or `viewer` values that older code does not understand. Use a managed project checkpoint for application rollback; do not manually drop the invitation table or settings columns in a live workspace. Any destructive database rollback should be planned separately after exporting affected invitations and membership data.
