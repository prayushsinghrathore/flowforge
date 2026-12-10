# FlowForge phasewise production roadmap

Audit date: 2026-12-07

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

Phase 2 is active following the owner's approval on 2026-10-21. Complete its cloud-foundation audit, then pause for explicit owner approval before beginning Phase 3. Continue the same approval gate after every later phase.

## Phase 2 status — cloud foundation

The approved target is the owner's preferred AWS account in `ap-south-1` (Mumbai), using ECS/Fargate, private Multi-AZ RDS MySQL, CloudFront's default `cloudfront.net` hostname, and Secrets Manager. The owner approved the resilient recurring-cost profile and authorized this account for deployment. On 2026-10-22, the existing AWS Support case for account verification was still `Work in progress`; CloudShell had previously reported verification pending. There is no AWS CLI, Terraform/OpenTofu executable, AWS config profile, or AWS environment credentials in the local environment, so there is no usable deployment identity. No cloud resource has been created. Do not bypass AWS account verification or accept a plan/support upgrade on the owner's behalf. Once AWS activates the account, verify the caller identity in the same account, establish an approved deployment shell/profile, then provision. CloudFront viewer HTTPS can use its default hostname; HTTPS from CloudFront to the ALB remains domain-dependent and is not represented as complete.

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

Phase 1 is complete. Phase 2 was approved by the owner, but cloud provisioning remains blocked until an authorized AWS deployment identity/account verification is available.

## Current implementation audit — 2026-10-22

The owner asked to finish the application work for editor/UI, persistence, runtime/retries, authentication and recovery, providers/triggers, monitoring/security, and cloud deployment. These percentages estimate code-path completion for those areas, not production uptime, security certification, or customer readiness.

| Area | Code-path completion | Code-path remaining | Evidence / remaining work |
| --- | ---: | ---: | --- |
| Workflow editor and UI | 94% | 6% | Visual workflow editor, validate/plan/dry-run/queue controls, and trigger panel are implemented. Remaining: browser/device accessibility acceptance and polish against customer usage. |
| Workflow persistence | 95% | 5% | Workflow and execution repositories support durable database storage; local no-DB mode uses a shared process runtime. Remaining: apply and verify migrations against the real managed database; local memory is intentionally ephemeral. |
| Durable execution and triggers | 96% | 4% | Worker, lease heartbeats/recovery, retry backoff/state transition, webhook and interval scheduler are implemented; due schedules use stable idempotency keys and restore their due time if enqueue fails. Remaining: production multiprocess/load verification. |
| Authentication, MFA, SSO, recovery | 82% | 18% | Password login, MFA, OIDC routes, hashed one-time 30-minute password reset tokens, session revocation, and SendGrid delivery adapter are implemented. Remaining: configure/verify the production identity tenant, MFA encryption secret and verified email sender; test real delivery and recovery. |
| AI providers and workflow triggers | 95% | 5% | OpenAI, Anthropic, Gemini, Azure OpenAI, and Bedrock adapters, server-side credential resolution, usage/quota controls, configurable failover, and webhook/schedule triggers are implemented. Model defaults and pricing estimates were refreshed; Azure and Bedrock prices remain deployment-configured. Remaining: credential-backed live smoke tests and customer-specific connectors beyond generic HTTP. Ollama remains disabled. |
| Monitoring and security | 85% | 15% | Readiness, authenticated JSON/Prometheus metrics, bounded route cardinality/provider labels, provider success/failure/duration metrics, CodeQL, Dependabot, production dependency audit, ECR scan-on-push, CloudWatch alarms, origin protection, restrictive egress ACL, HTTP allow-listing, credential references, redirect blocking, and query-secret redaction are implemented. Remaining: deployed alert delivery/dashboard, image-scan review, restore/load evidence, and authorized external assessment. |
| Cloud deployment | 70% | 30% | Resilient Mumbai CloudFormation stacks now pass `cfn-lint` in GitHub Actions and define RDS TLS, ECS secrets injection, least-privilege roles, CloudFront origin protection, private egress controls, alarms, and scaling; the rollout runbook is committed. No AWS resources were provisioned. Remaining: account verification/deployment identity, stack deployment, app DB user and secrets, migrations, DNS/custom-domain HTTPS, backup/restore exercise, and live readiness verification. |
| Billing and broader permissions | Deferred | Deferred | Explicitly outside this request; revisit after the current work, as requested. |

### Implemented in this pass

- Unified the local execution routes, trigger service, worker and scheduler on a process-wide runtime; local queued runs now have a worker and scheduled triggers can dispatch locally.
- Made in-memory queue claims respect `runAfter`, added lease-expiry recovery, and fixed retry executions returning to a queued state after backoff.
- Added a database-backed, hashed password-reset token table and migration; reset tokens expire after 30 minutes, are one-use, and all existing sessions are revoked on a successful password change.
- Added a SendGrid email adapter, explicit production configuration requirements, and a reset-password page. Local development receives a preview link; production UI does not advertise recovery until email delivery is configured.
- Added workflow-editor controls to create, list, enable/disable, and delete schedule/webhook triggers. Webhook secrets are displayed only at creation and only their hashes are persisted.
- Protected production metrics with a constant-time bearer-token check and bounded route cardinality; wired production Compose environment inputs for metrics, email and AI provider configuration.
- Verification: TypeScript check, frontend and backend production builds, Drizzle migration consistency check, production Compose syntax check, and the CI suite passed (37 test files / 115 tests), including auth recovery, email delivery, metrics access, retries, worker behavior, route isolation and triggers. This test run required localhost access for its temporary HTTP servers; running without that permission caused route-test timeouts.

### Production boundary

Code being present does not make external systems live. The password reset migration has not been applied to a production MySQL instance; SendGrid, AI-provider credentials, OIDC, AWS Secrets Manager, AWS hosting, DNS, backups, hosted alerts, billing, and external security testing are not connected or verified here. On 2026-10-22, the existing local Docker stack was healthy, `/ready` reported the database reachable, and `pnpm db:check` passed both in the local workspace and in the running app container. This confirms the existing local stack only; it is not a rebuild of the latest workspace changes or a production deployment. Do not describe the project as production-ready until the external setup and acceptance evidence in Phases 2–7 are complete.

## Provider, security, and deployment progress — 2026-12-08

- Added Gemini and Azure OpenAI OpenAI-compatible chat, streaming, and structured-output adapters, plus Amazon Bedrock Converse/ConverseStream using the AWS SDK credential chain. Bedrock can use an ECS task role and does not require static AWS keys. Provider credentials are read server-side and never returned in adapter metadata.
- Generalized explicitly enabled failover so a workspace may choose a different registered provider/model; transient failures only trigger it when the fallback is enabled and governance reports it ready. Failed and fallback usage records use actual provider/model IDs.
- Cost estimates for Gemini and Azure are marked unavailable until pricing is configured. Monthly cost quotas are rejected for those models rather than silently treating them as free; daily token quotas remain available.
- Hardened live HTTP workflow calls: production requires an exact hostname allow-list; private, loopback, and link-local targets are rejected; credential-bearing headers require an approved reference; redirects are blocked; query values with secret-like names are redacted from results.
- Added a token-protected Prometheus endpoint, CodeQL scanning, Dependabot, production dependency audit in CI, and ECR scan-on-push infrastructure.
- Added two CloudFormation templates for the approved Mumbai resilient deployment: private Multi-AZ RDS with TLS required, ECR, two-AZ private Fargate, Secrets Manager field injection, IAM task roles, CloudFront, CloudWatch alarms, and post-migration service scaling. `cfn-lint` passes both templates.
- Closed the CloudFront origin bypass path: the ALB listener now returns `403` unless the request carries a per-deployment token injected by this CloudFront distribution. The value is a `NoEcho` stack parameter; the runbook covers generation and rotation.
- Added a restrictive network ACL to the private app subnets: application egress is limited to DNS, MySQL in the RDS subnets, ALB return traffic, the ECS task-credential endpoint, and HTTPS; other private, loopback, link-local, carrier NAT, and special-use IPv4 ranges are denied. This adds a network-level SSRF boundary beneath hostname checks and the reviewed destination allow-list.
- Added a dedicated CI job to lint both AWS templates with a pinned `cfn-lint` package; Dependabot checks its updates weekly. Installed the same pinned linter into a temporary directory and verified that it passes both templates, including the origin-token listener and app subnet ACL. AWS deployment and deployed connectivity smoke tests remain outstanding.
- GitHub Actions verification on commit `4b09586` passed: CloudFormation lint, frozen pnpm install, production dependency audit, TypeScript typecheck, the CI test suite, frontend/backend build, Drizzle migration check, and CodeQL analysis. CI was corrected to read the pnpm version from `package.json`, then upgraded to the current Node 24 compatible action majors.
- Added verified-TLS database URL composition for ECS-injected user/password fields; app and migration tasks can consume the least-privilege database-user secret without using the RDS master user.
- Updated production dependencies to patched versions. `pnpm audit --prod --audit-level low` reports no known advisories.
- Current code verification before the final infrastructure changes: TypeScript typecheck, production frontend/backend build, and CI suite (39 files / 122 tests) passed. GitHub CI on commit `4b09586` also passed production dependency audit, typecheck, tests, build, migration check, CloudFormation lint, and CodeQL. Live provider calls, hosted monitoring, AWS resource deployment, database restore, load, and external security validation remain unverified.
- AWS access check on 2026-12-08: AWS CLI, shared credential/config files, and AWS credential environment variables are absent. AWS account authentication still needs the account owner to complete the pending browser sign-in. No AWS resources have been created. The prior support-case status is stale and must be checked after sign-in.

## AI triggers and observability follow-up — 2026-12-10

- Replaced stale OpenAI and Gemini model defaults, made OpenAI/Anthropic model IDs configurable, refreshed the Anthropic default, and corrected provider capability declarations to match the implemented text, streaming, and structured-output adapter. Gemini uses the standard rate scheduled for 2027-01-01 when estimating cost, avoiding a quota estimate that becomes too low after the scheduled change.
- Added stable idempotency keys for scheduled occurrences. A failed enqueue restores the previous due time for retry; duplicate dispatcher attempts resolve to the same execution through the database uniqueness constraint.
- Prometheus now includes bounded per-provider request/failure counts and aggregate provider duration. These counters are process-local and reset on restart; deployed collection and alerting remain external work.
- TypeScript check passed. CloudFormation lint and Docker Compose validation could not run in this environment because `cfn-lint` and `docker` are unavailable. No provider credentials are configured, so no live provider request was made. AWS resources, hosted alerts, database restore/load exercises, and an authorized external security assessment remain outstanding.
