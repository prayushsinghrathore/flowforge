# FlowForge phasewise production roadmap

Audit date: 2026-10-21

This roadmap is approval-gated. Complete one phase, report its expected outcomes and evidence, then wait for the owner to approve the next phase before starting it. A phase may identify external account or domain inputs, but must not claim those services are live until they have been provisioned and verified.

## Phase plan

| Phase                                     | Scope                                                                                                                                              | Completion evidence                                                                                                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Deployment baseline**                | Correct and validate Docker Compose, migrations-before-start, build-context hygiene, and deployment instructions.                                  | Valid Compose model, reproducible build, readiness/migration checks, clean tests, phase audit.                                                                       |
| **2. Cloud foundation**                   | Define and provision AWS network, managed MySQL, container registry/runtime, HTTPS/CDN, DNS, IAM roles, and secret references.                     | Infrastructure plan, deployed service, live database migration, HTTPS health/readiness, backup policy. Requires owner AWS account and domain.                        |
| **3. Identity and email**                 | Configure production OIDC tenant, MFA policy, verified email delivery, invitation delivery, and password recovery.                                 | Real login/MFA/SSO flow, verified email deliverability, recovery tests, tenant-isolation checks. Requires identity and email accounts/domains.                       |
| **4. AI providers and integrations**      | Connect approved provider credentials, validate provider quotas, implement and test prioritized customer connectors.                               | Credential rotation path, live smoke tests, timeouts/retries, usage limits, operational documentation. Requires provider accounts and explicit connector priorities. |
| **5. Billing and customer operations**    | Implement Stripe products, subscription lifecycle, signed webhooks, entitlement enforcement, and customer operations materials.                    | Test and live-mode billing lifecycle, idempotent webhooks, plan enforcement, approved legal/support content. Requires Stripe account and business decisions.         |
| **6. Monitoring and security validation** | Add production dashboards/alerts, dependency and image scans, backup restoration exercise, load and failure tests, authorized external assessment. | Alert tests, restore evidence, load/failure report, scoped security report and remediation retest. External testing requires written authorization and scope.        |
| **7. Launch acceptance**                  | Verify the production release against an end-to-end customer checklist and known-issue register.                                                   | Signed release checklist, rollback plan, operational owner, support and incident paths, final launch audit.                                                          |

## Approval boundary

Only Phase 1 is active. After its audit is delivered, pause for explicit owner approval before beginning Phase 2. Continue the same approval gate after every later phase.

## Phase 1 audit — deployment baseline

### Expected

- Runtime and provider environment variables belong under the application service environment.
- Database migrations complete successfully before the application becomes eligible to start.
- Local credentials and generated build artifacts are excluded from Docker build context.
- Deployment documentation describes the migration gate and configuration caveats.
- Typecheck, CI test suite, production build, and schema checks pass.

### Completed in this phase

- Moved worker, scheduler, and AI provider settings from the Compose healthcheck section into the application environment.
- Added a one-shot `migrate` service that waits for MySQL health and runs `pnpm db:migrate`; the app now waits for successful migration completion.
- Added support for an explicitly supplied `DATABASE_URL`, with the Compose-local MySQL URL as a default.
- Added `.dockerignore` entries for Git metadata, dependencies, build output, local environment files, logs, and local databases.
- Fixed the Docker build context so the pinned `wouter` package patch is available during the frozen dependency install.
- Corrected the collaboration migration to use the actual persisted column names, expand the role enum before converting legacy values, and split SQL into Drizzle statement breakpoints. Fresh MySQL execution exposed this defect before app startup; the migration gate correctly held the app until it passed.
- Added this approval-gated roadmap and phase audit record.

### Final Phase 1 audit

| Expected outcome                                      | Result and evidence                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Docker Compose configuration validates                | Passed: Compose accepted and started the production-style stack.                                              |
| App and migration images build                        | Passed: both images built from the repository Dockerfile.                                                     |
| App runs as an unprivileged account                   | Passed: Dockerfile sets the runtime user to `node`.                                                          |
| MySQL reaches healthy status                           | Passed: local Docker MySQL 8.4 reported healthy.                                                              |
| Migrations finish before app startup                   | Passed: migration service exited 0; all 4 migration records exist; app only started after success.            |
| App readiness checks the database                     | Passed: `/ready` returned `status: ready` and `databaseReachable: true`.                                     |
| Web entry point responds                               | Passed: `http://127.0.0.1:3000/` returned HTTP 200.                                                          |
| Container healthcheck                                  | Passed: app container reported healthy.                                                                       |
| TypeScript typecheck                                   | Passed: `pnpm typecheck`.                                                                                     |
| CI test suite                                          | Passed: 31 files / 105 tests.                                                                                |
| Drizzle schema consistency                             | Passed inside the running app container: `pnpm db:check`.                                                     |
| Production build                                       | Passed as part of the Docker image build (frontend and backend).                                              |
| Secret and generated-file build-context exclusions     | Implemented in `.dockerignore`; local credentials are supplied at runtime, not baked into the image.          |

### Phase 1 completion estimate

**Phase 1 scope: 100% complete; verification: 100%.** The Docker-backed deployment baseline has now been built and booted against a fresh local MySQL database, and its migration gate, readiness endpoint, HTTP response, container health, typecheck, full CI suite, schema check, and production build all pass.

**Not included in Phase 1:** this is a local Docker verification, not a cloud production deployment. AWS accounts/network/runtime, managed cloud MySQL, DNS/HTTPS/CDN, production secrets, backups, identity-provider setup, live AI/email/billing credentials, external security validation, and launch operations remain in their later approval-gated phases. No production credentials or external services were provisioned here.

Phase 1 is complete. Phase 2 remains paused until the owner explicitly approves it.
