<div align="center">

# ⚡ FlowForge

### The operating system for reliable AI workflows

Design workflows like a canvas.<br />Operate them like a business-critical system.

<p>
  <a href="https://github.com/prayushsinghrathore/flowforge/actions/workflows/ci.yml"><img src="https://github.com/prayushsinghrathore/flowforge/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/prayushsinghrathore/flowforge"><img src="https://img.shields.io/github/last-commit/prayushsinghrathore/flowforge?logo=git&logoColor=white" alt="Last commit" /></a>
  <a href="https://github.com/prayushsinghrathore/flowforge/stargazers"><img src="https://img.shields.io/github/stars/prayushsinghrathore/flowforge?style=flat&logo=github" alt="GitHub stars" /></a>
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827" alt="React 19" />
  <img src="https://img.shields.io/badge/MySQL-Drizzle%20ORM-4479A1?logo=mysql&logoColor=white" alt="MySQL and Drizzle ORM" />
  <a href="https://github.com/prayushsinghrathore/flowforge/blob/main/LICENSE"><img src="https://img.shields.io/github/license/prayushsinghrathore/flowforge" alt="License" /></a>
</p>

<p>
  <a href="#-what-is-flowforge">What is it?</a> ·
  <a href="#-the-flowforge-difference">The difference</a> ·
  <a href="#-run-it-in-60-seconds">Run it</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-production-scorecard">Scorecard</a>
</p>

</div>

<br />

> FlowForge turns AI workflow ideas into validated, durable, observable operations—without hiding the hard parts behind a “Run” button.

## 🧭 What is FlowForge?

FlowForge is a visual workflow automation platform for teams building AI-powered operations, internal tools, and repeatable business processes.

It gives a workflow a complete lifecycle:

```text
Idea → Contract → Version → Validate → Queue → Execute → Observe → Improve
```

The important distinction is what happens after the first successful demo. FlowForge is designed for the moment a workflow needs to be trusted by a team, scoped to a workspace, retried safely, inspected by an operator, and connected to real providers.

<div align="center">

| 🧩 Compose             | 🛡️ Govern                      | ⚙️ Execute                      | 📈 Operate                     |
| ---------------------- | ------------------------------ | ------------------------------- | ------------------------------ |
| Visual workflow studio | Identity, tenancy, permissions | Durable execution control plane | Metrics, events, audit history |

</div>

## ✨ The FlowForge difference

Most workflow builders stop at a canvas and a button. FlowForge is built around the operational details that appear after the first successful run.

| Principle                      | What it means in FlowForge                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| **Contracts before execution** | Workflows, nodes, edges, inputs, outputs, and versions are validated before work starts.                                   |
| **Durable by default**         | Runs are queued and persisted instead of disappearing inside an HTTP request.                                              |
| **AI with boundaries**         | Providers and credentials are governed outside workflow definitions.                                                       |
| **Tenant-aware everywhere**    | Protected operations are scoped to identity, workspace, membership, and permission.                                        |
| **Observable by design**       | Operators can inspect health, readiness, execution state, activity, metrics, and event history.                            |
| **Honest readiness**           | The service reports degraded readiness when a real database is not configured; it never pretends persistence is available. |

## 🧱 Product surface

<table>
  <tr>
    <td width="50%"><strong>🎛️ Workflow Studio</strong><br />Compose and inspect visual workflows with typed nodes, edges, configuration, save states, and run controls.</td>
    <td width="50%"><strong>📚 Workflow Registry</strong><br />Persist, normalize, validate, version, retrieve, and safely update canonical workflow definitions.</td>
  </tr>
  <tr>
    <td><strong>⚙️ Execution Control Plane</strong><br />Queue work with idempotency, leases, retries, cancellation, recovery, worker heartbeats, and lifecycle events.</td>
    <td><strong>🧠 AI Runtime</strong><br />Route controlled prompts to approved providers with structured output, normalized errors, and secret isolation.</td>
  </tr>
  <tr>
    <td><strong>🔐 Identity & Tenancy</strong><br />Password authentication, MFA/TOTP, OIDC SSO, workspace membership, roles, permissions, and cross-tenant protection.</td>
    <td><strong>🔌 Credentials & Integrations</strong><br />Resolve external credentials at runtime so API keys never travel through browser state, workflow JSON, or audit events.</td>
  </tr>
  <tr>
    <td><strong>📡 Triggers</strong><br />Start workflows through authenticated webhooks and interval schedules.</td>
    <td><strong>📊 Operations Workbench</strong><br />Review live workspace metrics, activity, onboarding, notifications, audit records, and execution history.</td>
  </tr>
</table>

<details>
<summary><strong>See the supported execution guarantees</strong></summary>

FlowForge’s durable runtime supports:

- workspace-scoped idempotency keys;
- persisted queue jobs and execution events;
- queue leases and expired-lease recovery;
- bounded execution-level retries;
- cancellation checks between planned nodes;
- immutable terminal runs with a new run created for manual retry;
- cursor-based event replay;
- worker heartbeats and stalled-run recovery;
- safe event serialization without credentials or provider payloads.

</details>

## 🏗️ Architecture

```mermaid
flowchart LR
    U[Operator] --> S[Workflow Studio]
    S --> A[Versioned API]
    A --> I[Identity + workspace policy]
    A --> R[Workflow registry]
    A --> Q[Durable execution queue]
    Q --> W[Execution worker]
    W --> N[Validated node runtime]
    N --> P[AI + HTTP providers]
    Q --> E[Persisted events]
    E --> O[Operations workbench]
    R --> D[(MySQL / Drizzle)]
    Q --> D
    E --> D
    I --> D
```

### The execution lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> queued
    queued --> running
    running --> succeeded
    running --> failed
    failed --> retrying
    retrying --> queued
    running --> cancelling
    cancelling --> cancelled
    running --> stalled
    stalled --> queued: recover
    succeeded --> [*]
    cancelled --> [*]
    failed --> [*]
```

### What happens when someone clicks “Run”?

1. The active workspace and workflow permissions are checked.
2. The canonical workflow is loaded and structurally validated.
3. An execution record is persisted before node work begins.
4. A queue job and `ExecutionQueued` event are written.
5. The API returns a stable execution ID with `202 Accepted`.
6. A worker claims the job and moves the execution to `running`.
7. Each node is evaluated through the validated runtime boundary.
8. State, retries, cancellation, and terminal events are persisted.
9. The workbench follows the event stream and shows the final result.

## 🗺️ API highlights

| Endpoint                                             | Purpose                                                                    |
| ---------------------------------------------------- | -------------------------------------------------------------------------- |
| `GET /health`                                        | Lightweight process health response.                                       |
| `GET /ready`                                         | Dependency-aware readiness response; fails closed without database access. |
| `POST /api/v1/workflows/:workflowId/executions`      | Queue a durable execution with optional `Idempotency-Key`.                 |
| `GET /api/v1/executions/:executionId`                | Read a workspace-scoped execution detail record.                           |
| `POST /api/v1/executions/:executionId/cancel`        | Request safe cancellation of active work.                                  |
| `POST /api/v1/executions/:executionId/retry`         | Create a new queued run from a failed execution.                           |
| `GET /api/v1/executions/:executionId/events?after=n` | Replay persisted execution events from a cursor.                           |
| `POST /api/v1/triggers/webhooks`                     | Create authenticated webhook triggers.                                     |

<details>
<summary><strong>Show the trigger formats</strong></summary>

Webhook triggers return a secret once at creation time. Calls must provide it through `x-flowforge-webhook-secret`.

Schedule triggers use compact interval expressions:

```text
every:5m
every:1h
every:1d
```

Trigger dispatch creates the execution, queue job, and initial event transactionally when MySQL is configured.

</details>

## 🚀 Run it in 60 seconds

### Requirements

- Node.js 22+
- pnpm 10+
- MySQL 8+ for durable persistence

### Local foundation mode

```bash
git clone https://github.com/prayushsinghrathore/flowforge.git
cd flowforge
pnpm install
cp .env.example .env
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

This mode is useful for exploring the UI and foundation behavior. Without a database, `/ready` intentionally reports degraded readiness.

### Durable local mode

Set a real MySQL connection in `.env`:

```dotenv
DATABASE_URL=mysql://flowforge:change-me@127.0.0.1:3306/flowforge
JWT_SECRET=replace-with-a-long-random-secret
```

Then apply migrations and start the app:

```bash
pnpm db:migrate
pnpm dev
```

### Production-shaped Docker mode

```bash
export MYSQL_PASSWORD='use-a-local-password'
export MYSQL_ROOT_PASSWORD='use-a-local-root-password'
export JWT_SECRET='use-a-long-random-secret'
docker compose -f docker-compose.production.yml up --build
```

The included container and compose files are a repeatable baseline. Real production deployment still needs managed infrastructure, secret storage, backups, DNS, HTTPS, provider credentials, monitoring, and external security validation.

## ✅ Verification command center

Run the same checks used by the repository workflow:

```bash
pnpm typecheck   # strict TypeScript validation
pnpm test:ci     # CI-safe test suite
pnpm build       # frontend + backend production build
pnpm db:check    # Drizzle schema alignment check
```

The current verified local baseline is **31 test files and 105 tests passing**. The live status badge at the top links directly to GitHub Actions.

<details>
<summary><strong>What CI verifies</strong></summary>

GitHub Actions performs:

1. frozen dependency installation;
2. strict TypeScript validation;
3. the CI-safe Vitest suite;
4. frontend and backend production builds;
5. Drizzle schema alignment verification.

Workflow definition: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

</details>

## 🔐 Security model

FlowForge treats security as a system boundary rather than a visual feature.

| Boundary        | Protection                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| **Session**     | HttpOnly session cookies, password hashing, logout invalidation, and rate-limited authentication paths.       |
| **Mutation**    | Same-origin mutation protection, CSRF token checks, request IDs, and security response headers.               |
| **MFA**         | Encrypted TOTP secrets and one-time recovery codes.                                                           |
| **SSO**         | OIDC discovery, state, nonce, redirect validation, and signed-token verification.                             |
| **Tenant**      | Workspace predicates and membership authorization on protected reads and writes.                              |
| **Credentials** | Backend-only resolution; no raw provider secrets in workflow definitions, browser state, or execution events. |
| **Readiness**   | Database reachability is checked before declaring the service ready.                                          |

<details>
<summary><strong>Security launch rule</strong></summary>

Do not place production customer data in the system until the deployment has a real secret manager, encrypted managed database, backup/restore test, monitoring, identity configuration, and an independently authorized security assessment.

</details>

## ☁️ Production topology

```text
Route 53 → CloudFront → HTTPS load balancer → ECS/Fargate
                                           ├─ FlowForge web/API
                                           └─ durable worker + scheduler

ECS → Secrets Manager
ECS → private RDS MySQL
ECS → approved AI and integration providers
```

Recommended launch choices:

| Concern    | Recommended baseline                                                                  |
| ---------- | ------------------------------------------------------------------------------------- |
| Compute    | ECS Fargate behind an HTTPS load balancer                                             |
| Region     | `ap-south-1` for an India-first deployment                                            |
| Edge       | CloudFront with API paths excluded from caching                                       |
| Database   | Private RDS MySQL with Multi-AZ and automated backups                                 |
| Secrets    | AWS Secrets Manager with least-privilege task access                                  |
| Identity   | Auth0 with OIDC, Universal Login, MFA, and enterprise connections                     |
| Email      | Amazon SES with verified domain, DKIM, SPF, and DMARC                                 |
| Billing    | Stripe Billing with signed, idempotent webhooks                                       |
| Monitoring | CloudWatch for infrastructure plus Sentry for application errors                      |
| Security   | GuardDuty, Security Hub, dependency scanning, restore testing, and an external review |

See the [production readiness guide](docs/production-readiness.md) for the deployment sequence and required account decisions.
See the [phasewise production roadmap](docs/phasewise-production-roadmap.md) for the phase plan, approval gates, and latest phase audit.

## 📊 Production scorecard

This repository intentionally separates code completion from real customer launch readiness.

| Area                       | Code completion | Launch readiness | Remaining proof                                              |
| -------------------------- | --------------: | ---------------: | ------------------------------------------------------------ |
| Application implementation |         **92%** |                — | Managed deployment and live environment verification         |
| Database and deployment    |         **92%** |          **55%** | Provision MySQL, secrets, DNS, HTTPS, backups, and hosting   |
| AI and providers           |         **95%** |          **60%** | Supply approved credentials, configure Azure/Bedrock prices, and run live smoke tests |
| Workflow integrations      |         **92%** |          **75%** | Add customer-specific connectors and credentials             |
| Authentication             |         **88%** |          **65%** | Configure production identity tenant and recovery email      |
| UI and editor              |         **96%** |          **90%** | Accessibility review and target-device acceptance testing    |
| Monitoring and security    |         **85%** |          **75%** | Deployed dashboards/alerts, restore test, image scan review, external assessment |
| Commercial readiness       |         **60%** |          **35%** | Billing, legal, email, support, plans, SLA, retention policy |

<div align="center">

**The code is substantially complete. The remaining gap is production proof.**

</div>

## 🗂️ Repository map

```text
client/       React workflow studio, editor, identity, and operations UI
server/       API, identity, execution, providers, triggers, and persistence
shared/       Shared contracts between client and server
packages/     Reusable workspace packages
drizzle/      MySQL schema and migrations
docs/         Architecture, milestone evidence, launch, and audit records
.github/      Continuous integration workflow
```

## 📖 Deep documentation

<details>
<summary><strong>Architecture and launch documents</strong></summary>

- [Production readiness guide](docs/production-readiness.md)
- [Final production audit](docs/final-production-audit.md)
- [Customer launch checklist](docs/customer-launch-checklist.md)
- [Technical audit](docs/flowforge-technical-audit.md)
- [Phase 6 execution runtime](docs/phase-6-production-execution-runtime.md)
- [Identity and tenancy milestone](docs/identity-tenancy-milestone.md)
- [UI modernization verification](docs/ui-modernization-verification.md)

</details>

<details>
<summary><strong>AI and provider documents</strong></summary>

- [Controlled OpenAI integration](docs/controlled-openai-integration.md)
- [OpenAI-only production execution plan](docs/openai-only-production-execution-verification-plan.md)
- [Provider infrastructure](docs/phase-5c-provider-infrastructure.md)
- [Provider source notes](docs/phase-5c-provider-sources.md)
- [Anthropic fallback replay plan](docs/controlled-anthropic-fallback-replay.md)

</details>

## 🛣️ What is next?

The next milestones are operational and customer-facing:

1. Connect managed MySQL and run production migrations.
2. Deploy the container behind HTTPS with backups and readiness gates.
3. Configure the identity tenant, MFA policy, email delivery, and password recovery.
4. Add approved AI/provider credentials through a secret manager.
5. Connect Stripe billing and entitlement webhooks.
6. Add production monitoring, alert routing, restore drills, and dependency scanning.
7. Run an authorized external security assessment and remediation retest.

## 🤝 Contributing

Keep changes small, typed, testable, and explicit about their security boundary. Before opening a pull request:

```bash
pnpm typecheck
pnpm test:ci
pnpm build
pnpm db:check
```

Never commit `.env` files, provider keys, database credentials, session secrets, or customer data.

## 📄 License

FlowForge is released under the MIT License.

<div align="center">

<sub>Built for teams that want AI workflows they can actually trust.</sub>

</div>
