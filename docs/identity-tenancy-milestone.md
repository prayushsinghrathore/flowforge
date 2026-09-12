# FlowForge Identity and Multi-Tenant Authorization Milestone

**Milestone name:** Identity and tenancy. This is intentionally labeled as a distinct milestone rather than “Phase 3”, because the application’s existing Phase 3 is the previously completed safe execution-planning and dry-run milestone.

## Outcome

FlowForge now has a real product-facing password identity boundary and persistent workspace tenancy. Users register with a normalized unique email, authenticate with bcrypt-verified passwords, and receive an opaque server-side session represented by an `HttpOnly`, `SameSite=Lax` cookie. A user’s active workspace is supplied by `x-flowforge-workspace`, but the server independently resolves that header against the session identity’s membership before any tenant-scoped operation runs.

Workflow and execution access remains scoped on the server. A browser’s stored active-workspace preference only assists interface continuity; it is never considered an authorization decision.

## Persistent model and migration

The schema in `drizzle/schema.ts` defines the following identity and tenancy records.

| Record | Responsibility | Key boundary |
|---|---|---|
| `users` | Normalized email, bcrypt password hash, status, and profile fields | Password hashes are repository-only and omitted from API responses. |
| `auth_sessions` | Opaque-session identifier, SHA-256 token hash, user, and expiry | The raw random token is only issued in the cookie and is not stored in the database. |
| `workspaces` | Durable tenant and owner identity | A workspace is the parent ownership boundary for workflows. |
| `workspace_members` | `owner` or `member` relationship | Membership is checked for every selected workspace. |
| `workflows.workspaceId` | Workflow tenant ownership | All workflow repository operations include the workspace predicate. |

Migration `drizzle/0003_dear_bastion.sql` added the identity, session, workspace, membership, and workflow-tenant model. Migration `drizzle/0004_huge_sprite.sql` added the unique normalized-email database boundary. The database was verified empty before the required `workflows.workspaceId` migration was applied, avoiding an orphan-backfill decision. A final `pnpm drizzle-kit generate` inspected seven tables and returned **“No schema changes, nothing to migrate.”**

## Authentication and authorization architecture

The identity service in `server/identity/service.ts` normalizes email on registration and login, validates input, hashes passwords with `bcryptjs` at cost 12, generates cryptographically random 32-byte opaque session tokens, and stores only each token’s SHA-256 hash. Sessions expire after seven days. Registration creates the user, a default owner workspace, an owner membership, and a session. Login rejects unknown, malformed, incorrect-password, and disabled-user attempts using the same generic invalid-credentials response.

`server/identity/middleware.ts` attaches only a trusted server-side identity derived from the session cookie. It requires authentication, checks a supplied workspace header against membership, and uses a same-origin mutation guard. Cookie settings are `HttpOnly` and `SameSite=Lax`; `Secure` is enabled for production or HTTPS. Authentication endpoints are also constrained by a 12-attempt, 15-minute rate limit in non-test environments.

| Layer | Implemented control |
|---|---|
| Credentials | Bcrypt hashing on the server; no plaintext persistence and no client-side/API password hashes. |
| Sessions | Opaque random token in cookie, hashed token in storage, expiry lookup, and logout invalidation. |
| Status | Disabled users cannot establish a new authenticated session. |
| Workspace selection | `x-flowforge-workspace` must resolve to a membership for the authenticated user. |
| Object access | Workflow reads, updates, deletes, dry-runs, execution history, execution reads, and steps are workspace-scoped. |
| IDOR concealment | Foreign workflow and execution references return `404` rather than revealing their existence. |
| Mutations | Same-origin guard runs on state-changing identity, workflow, and execution routes. |

## API surface

The product-facing routes are registered under `/api/v1`.

| Route | Behavior |
|---|---|
| `POST /auth/register` | Creates a password user, owner workspace/membership, and session; returns safe user and workspace data. |
| `POST /auth/login` | Validates a password user, establishes a session, and returns safe user/workspace data. |
| `POST /auth/logout` | Invalidates the current session and clears identity cookies. |
| `GET /auth/me` | Returns the server-authenticated safe user and all memberships. |
| `GET /workspaces` | Lists the authenticated user’s workspace summaries. |
| `POST /workspaces` | Creates an owner workspace for the authenticated user. |
| `GET /workspaces/:id` | Returns a membership-authorized workspace. |
| `PUT /workspaces/:id` | Allows workspace rename only to an owner. |
| `/workflows/*` and `/executions/*` | Require a valid session and validated active-workspace header. |

## Interface integration

`IdentityContext` obtains initial state from the real `/auth/me` endpoint and drives registration, login, logout, workspace creation, and workspace selection. `AuthWorkshop` is the unauthenticated Living Digital Workshop interface. Once authenticated, the actual workspace switcher, room-creation dialog, and logout control appear in the workshop shell; workflow list, editor, save/load, validation, planning, dry-run, execution history, execution detail, and steps pass the selected workspace ID to the server.

The active workspace ID is persisted locally only as a user interface preference. Server authorization never trusts that preference. The mobile authentication layout was corrected to stack the charcoal introduction above the off-white form panel below 720 pixels. The companion visual record is `docs/identity-tenancy-verification.md`.

## Verification evidence

| Gate | Result |
|---|---|
| `pnpm drizzle-kit generate` | Passed; seven tables inspected; no pending schema changes. |
| `pnpm typecheck` | Passed. |
| `pnpm test` | Passed: **14 files, 39 tests**. |
| `pnpm build` | Passed for Vite frontend and bundled backend. Vite emitted a non-blocking large-chunk advisory for the 840.69 kB minified JavaScript asset. |
| Live health check | `GET /api/v1/health` returned `200` and `{ "status": "ok", "apiVersion": "v1", "phase": 3 }`. The `phase: 3` field remains the prior execution-planning lifecycle identifier, not the identity milestone name. |
| Live registration/session check | Registration responses contained zero `passwordHash` occurrences; authenticated `/auth/me` returned `200`; logout returned `204`; `/auth/me` with the invalidated cookie returned `401`. |
| Live tenancy check | A forged workspace header returned `403`; unrelated-workspace GET, PUT, DELETE, and execution-start attempts against an existing workflow each returned `404`. |
| Live disabled-user check | A disabled temporary user’s password login returned `401` with generic `INVALID_CREDENTIALS`. |
| Built production runtime | The `dist/index.js` bundle ran with `NODE_ENV=production` on port 3100 and returned health `200`. Against that built server, registration response hash occurrences were `0`, workflow creation returned `201`, `/auth/me` returned `200`, a forged workspace header returned `403`, cross-tenant GET/PUT/DELETE each returned `404`, logout returned `204`, and `/auth/me` after logout returned `401`. |
| Cleanup | Verification data was deleted and queried afterward: temporary users, workspaces, workflows, and sessions each returned `0`. |
| Responsive inspection | The 1280 × 720 and 375 × 812 unauthenticated workshop previews were inspected; the corrected narrow layout has a separate intro section followed by the complete form panel, without overlap. The authenticated workshop is additionally rendered in the automated suite with a real context value, asserting workspace selection, room creation, logout, owner workspace, and the current identity milestone. Narrow CSS explicitly wraps those top-bar controls below 620 pixels. |

The server identity tests cover normalized registration, duplicate rejection, default owner membership, wrong-password rejection, opaque-session invalidation, foreign-workspace rejection, secure cookie behavior, safe response payloads, unauthenticated `/me`, and logout. Workflow route tests include direct cross-workspace GET, PUT, and DELETE denial. Existing execution API tests use the new workspace-scoped service contract. The frontend identity API tests cover same-origin credentialed requests, structured errors, workspace creation, and the active-workspace header helper.

## Deferred scope and limitations

This milestone deliberately does not add OAuth providers, SSO, MFA, password reset, email verification, invite delivery, audit trails, granular permission sets beyond `owner` and `member`, secrets vaults, external workflow integrations, agents, workers, retries, distributed execution, or scheduling. It remains a single same-origin product boundary. The workspace rename operation is owner-only, and membership management/invitation flows are intentionally not exposed yet.

The production JavaScript bundle is functional but remains above Vite’s advisory 500 kB chunk threshold; future performance work can introduce route-level loading or deliberate vendor chunking. Browser-session interaction through the connected browser extension was unavailable during this verification, so browser-cookie state was not relied upon. This gap was mitigated with live API verification against both development and built-production servers, managed desktop/narrow viewport captures, frontend identity-client tests, and an automated authenticated-workshop rendering test.

## Rollback considerations

The most recent pre-identity checkpoint is `f505fc56`. The identity migrations are additive except for the required `workflows.workspaceId` ownership column. Because the migration was applied to an empty workflow table, no production workflow data required a backfill. Do **not** roll back application code to a checkpoint before the tenancy contract while retaining a populated identity schema: older workflow services do not supply the required workspace scope. A rollback should use the managed checkpoint mechanism together with an explicit database migration assessment, not a destructive schema reset.

## Readiness decision

The identity and tenancy milestone is ready for the next bounded product increment. The current system has real password authentication, durable tenant boundaries, workspace-scoped workflow and execution access, regression coverage, successful build/test gates, and cleaned verification data. Future work should be scoped separately, beginning with explicitly chosen membership-management or account-recovery requirements rather than silently expanding authorization complexity.
