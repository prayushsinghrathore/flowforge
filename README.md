# FlowForge

### The operating system for reliable AI workflows

FlowForge is a visual workflow automation platform for teams that need more than a demo. It turns an idea into a versioned workflow, validates the contract, runs it through a durable execution control plane, and leaves an auditable trail of what happened.

![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827)
![MySQL](https://img.shields.io/badge/MySQL-Drizzle%20ORM-4479A1?logo=mysql&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-22C55E)

> Design workflows like a canvas. Operate them like a business-critical system.

## Why FlowForge exists

Most workflow builders stop at a canvas and a button. FlowForge is built around the hard parts that appear after the first successful run:

- **Contracts before execution** — workflows, nodes, edges, inputs, outputs, and versions are validated before work starts.
- **Durable runs** — executions are queued, persisted, leased, retried, cancelled, recovered, and replayed instead of disappearing inside an HTTP request.
- **Safe AI** — providers are governed outside workflow definitions; credentials never travel through the browser or workflow JSON.
- **Workspace boundaries** — every protected operation is scoped to identity, workspace, permissions, and audit history.
- **Operational visibility** — operators can inspect activity, execution state, health, readiness, metrics, and event history.

## Product surface

| Surface | What it does |
| --- | --- |
| **Workflow Studio** | Compose and inspect visual workflows with typed nodes and edges. |
| **Workflow Registry** | Persist, version, validate, and retrieve workflow definitions. |
| **Execution Control Plane** | Queue and run work with idempotency, retries, cancellation, leases, recovery, and lifecycle events. |
| **AI Runtime** | Route controlled prompts to configured providers with structured output and safe error handling. |
| **Credentials & Integrations** | Keep external secrets out of workflow definitions and bind them at runtime. |
| **Identity & Tenancy** | Password authentication, MFA/TOTP, OIDC SSO, workspace membership, roles, and permissions. |
| **Operations Workbench** | Review workspace activity, live metrics, audit records, onboarding, and execution history. |
| **Triggers** | Start workflows through authenticated webhooks and interval schedules. |
| **Production Baseline** | Docker image, production compose file, migrations, readiness checks, security headers, metrics, and CI verification. |

## Architecture

```mermaid
flowchart LR
    User[Operator] --> Studio[Workflow Studio]
    Studio --> API[Versioned API boundary]
    API --> Auth[Identity + workspace policy]
    API --> Registry[Workflow registry]
    API --> Queue[Durable execution queue]
    Queue --> Worker[Execution worker]
    Worker --> Nodes[Validated node runtime]
    Nodes --> Providers[AI + HTTP providers]
    Queue --> Events[Execution events]
    Events --> Ops[Operations workbench]
    Registry --> DB[(MySQL / Drizzle)]
    Queue --> DB
    Events --> DB
    Auth --> DB
```

## Reliability model

Every durable execution follows an explicit lifecycle:

```text
pending → queued → running → succeeded
                    ├──────→ failed → retrying → queued
                    ├──────→ cancelling → cancelled
                    └──────→ stalled → queued (recovered)
```

The runtime supports:

- workspace-scoped idempotency keys;
- queue leases and expired-lease recovery;
- bounded execution retries;
- cancellation checks between planned nodes;
- immutable terminal runs with a new run created for manual retry;
- safe persisted events with cursor-based replay;
- worker heartbeats and stalled-run recovery.

## Quick start

### Requirements

- Node.js 22+
- pnpm 10+
- MySQL 8+ for durable persistence

### Install and run

```bash
pnpm install
cp .env.example .env
pnpm dev
```

The app starts on the configured `PORT` (normally `3000`). Open `http://localhost:3000`.

For a real database, set `DATABASE_URL` in `.env`, then run:

```bash
pnpm db:migrate
pnpm dev
```

Without a database, the application can render its foundation UI, but `/ready` intentionally reports degraded readiness. It does not pretend that durable persistence is available.

## Verification commands

```bash
pnpm typecheck   # strict TypeScript validation
pnpm test:ci     # CI-safe test suite
pnpm build       # frontend + backend production build
pnpm db:check    # Drizzle schema alignment check
```

The repository CI runs dependency installation, type checking, tests, production build, and schema verification on pushes and pull requests.

## Environment configuration

`.env.example` documents the supported configuration names. Production secrets belong in the deployment secret manager, never in Git, browser storage, workflow JSON, or database records.

Important groups include:

| Group | Variables |
| --- | --- |
| Runtime | `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET` |
| Identity | `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI` |
| MFA | `MFA_ENCRYPTION_KEY` |
| AI | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, provider feature flags |
| Execution | `FLOWFORGE_EXECUTION_WORKER`, `FLOWFORGE_TRIGGER_SCHEDULER` |
| Customer operations | `FLOWFORGE_PLAN`, `FLOWFORGE_SUPPORT_EMAIL`, legal-page URLs |

## Production deployment shape

The recommended hosted topology is:

```text
Route 53 → CloudFront → HTTPS load balancer → ECS/Fargate
                                           ├─ FlowForge web/API
                                           └─ durable worker + scheduler

ECS → Secrets Manager
ECS → private RDS MySQL
ECS → approved AI and integration providers
```

The repository includes [`Dockerfile`](Dockerfile), [`docker-compose.production.yml`](docker-compose.production.yml), and a GitHub Actions workflow. A real launch still requires the operator-owned cloud account, managed database, domain, DNS, provider credentials, email delivery, billing account, identity tenant, monitoring, backups, and independent security validation.

## Security boundaries

FlowForge treats security as a system boundary, not a UI feature:

- same-origin mutation protection and security response headers;
- request IDs and restricted metrics endpoint;
- password hashing and rate-limited authentication paths;
- encrypted MFA secrets and one-time recovery codes;
- OIDC state, nonce, and signed-token verification;
- workspace membership and permission checks on protected routes;
- credential references instead of raw provider secrets in workflow data;
- safe execution events without provider payloads or secret-resolver output;
- readiness checks that fail closed when durable infrastructure is missing.

Before accepting real customer data, run a staged external assessment against an explicitly authorized scope and remediate the findings.

## Repository map

```text
client/       React workflow studio and operations UI
server/       API, identity, execution, providers, triggers, and persistence
shared/       Shared contracts between client and server
packages/     Reusable workspace packages
drizzle/      MySQL schema and migrations
docs/         Architecture, milestone evidence, launch, and audit records
.github/      Continuous integration workflow
```

## Documentation

- [Production readiness guide](docs/production-readiness.md)
- [Final production audit](docs/final-production-audit.md)
- [Customer launch checklist](docs/customer-launch-checklist.md)
- [Technical audit](docs/flowforge-technical-audit.md)
- [Phase 6 execution runtime](docs/phase-6-production-execution-runtime.md)
- [Identity and tenancy milestone](docs/identity-tenancy-milestone.md)
- [Controlled OpenAI integration](docs/controlled-openai-integration.md)

## Current status

The repository implementation is substantially complete and verified locally. The remaining launch boundary is operational rather than cosmetic: real cloud provisioning, live provider accounts, production email and billing, identity-tenant configuration, restore testing, hosted CI, and independent security testing.

That distinction is intentional. FlowForge’s code can be tested in a local checkout; production readiness must be proven in the infrastructure and accounts that will actually serve customers.

## License

FlowForge is released under the MIT License.
