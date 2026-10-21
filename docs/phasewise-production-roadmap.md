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
- Added this approval-gated roadmap and phase audit record.

### Evidence and remaining Phase 1 checks

| Check                                         | Result                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| TypeScript typecheck                          | Passed after Phase 1 edits.                                             |
| CI test suite                                 | Passed after Phase 1 edits: 31 files / 105 tests.                       |
| Production build                              | Passed after Phase 1 edits.                                             |
| Drizzle schema alignment                      | Passed after Phase 1 edits.                                             |
| Compose YAML syntax                           | Parsed successfully with the system YAML parser.                        |
| Docker Compose semantic validation            | Not verified: Docker/Compose is unavailable in the current environment. |
| Container image build and migration execution | Not verified: requires Docker and a reachable MySQL service.            |

### Phase 1 completion estimate

**Repository code/documentation scope: 100% complete. Phase verification: 85%.** The Compose structure, migration ordering, build-context exclusions, and instructions are updated. Typecheck, all 105 tests, production build, schema check, formatting, whitespace, and YAML syntax checks pass. Native Compose semantic validation and an actual container/database boot remain unverified because Docker is unavailable here. Cloud deployment and live MySQL verification are Phase 2 work.
