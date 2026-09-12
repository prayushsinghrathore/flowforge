# FlowForge Phase 4A Verification Record

## Migration baseline

Before the Phase 4A migration, the managed database contained one user, one workspace, one OWNER membership, and no workflows or executions. The reviewed additive migration expanded the membership enum, mapped any legacy `MEMBER` rows to `EDITOR` before the enum change, added workspace settings defaults, and created the invitation table and indexes. The first database apply exposed TiDB incompatibility with the generated text default expression; the remaining migration was corrected to a bounded `varchar(2048)` JSON string default and applied after verifying the partial state. The final schema exposes the intended role enum, settings columns, invitation table, unique token hash, unique active invitation key, and indexes.

## Authenticated collaboration surface

An authenticated owner session was inspected after the Phase 4A server and client changes. The FlowForge dashboard displayed a Collaboration navigation entry and a real Workspace administration panel. The panel showed the owner session’s single persisted member, role choices for future invitations, no pending invitations, refresh control, and owner-only settings control. The presentation uses the established workshop surfaces and does not populate synthetic members, invitations, dashboards, or activity records.

## Runtime authorization evidence

The development server was exercised with temporary accounts and then cleaned. A viewer invitation produced a 43-character opaque token; a second active invitation for the same workspace and normalized email returned `409`; acceptance returned `200`; a second use of that token returned `404`; and the accepted membership carried the assigned `viewer` role. A second runtime scenario verified workspace settings update (`200`), editor denial of member administration (`403`), owner role change (`200`), and owner-only ownership transfer (`200`). The atomic resend contract is covered by the service test: it invalidates the original token before the replacement token can be accepted.

All temporary test users, sessions, invitations, memberships, and workspaces were removed. The post-cleanup managed database baseline again contained one user, one workspace, one membership, and no temporary invitation records.

## Final automated gates

The final verification command passed strict TypeScript checking, **18 Vitest files / 49 tests**, and the production build. The Vite build emitted its existing advisory that the client JavaScript chunk remains above 500 kB after minification; this is a performance follow-up rather than a collaboration correctness failure.
