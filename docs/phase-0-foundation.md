# FlowForge Phase 0 Foundation

## Purpose and Boundaries

Phase 0 establishes a dependable platform for FlowForge without delivering workflow CRUD, workflow persistence, visual editing, or execution behavior. The workflow will eventually be a canonical domain definition that can be rendered, validated, persisted, executed, observed, versioned, and assisted by AI.

| Module | Responsibility | Phase 0 rule |
|---|---|---|
| `packages/common` | Canonical workflow, node, edge, node-contract, and execution-concept types | Does not import React Flow, Drizzle, or Express |
| `server/foundation` | Minimal versioned REST boundary and runtime health response | Contains no workflow CRUD or engine logic |
| `server/_core` | Runtime, OAuth, static serving, and tRPC infrastructure | Avoid feature-specific modification except mounting the health boundary |
| `client/src` | Internal-tool shell and visual-system expression | Does not model or edit workflows |
| `drizzle` | Platform database and migration configuration | Adds no FlowForge workflow tables or migrations |

## Architecture and API

React Flow or any future canvas will adapt to the canonical shared model; it never becomes the domain model. The only Phase 0 REST endpoints are `GET /health` and `GET /api/v1/health`. Workflow, execution, AI, and integration endpoints are deferred.

## Database, Security, and AI

The generated project provides a Drizzle configuration and managed database connection strategy. Phase 0 adds no FlowForge persistence tables or migrations. The approved standalone product direction remains SQLite with Drizzle; a runtime-database change requires a deliberate and tested infrastructure decision.

Workflow definitions must never contain API keys, passwords, access tokens, or secret values. Future integrations must reference isolated credentials. AI may eventually create structured workflow drafts, but it must never bypass canonical contracts, validation, authorization, or explicit human approval.

## Design Direction and Phase Map

The Living Digital Workshop uses graphite and ivory materials, restrained depth, tactile surfaces, and semantic accents: orange for triggers, violet for logic, lime for data, turquoise for integrations, and magenta for future AI. Motion communicates state and spatial hierarchy, not decoration.

| Phase | Scope |
|---|---|
| 0 | Architecture, contracts, shells, conventions, design direction, and verification |
| 1 | Workflow foundation and persistence |
| 2 | Visual workflow builder |
| 3 | Workflow execution engine |
| 4 | AI workflow intelligence |
| 5 | Integrations and action nodes |
| 6 | Security and production reliability |
| 7 | Observability, debugging, operations, and versioning |
| 8 | Deployment, scaling, optimization, and hardening |

## Development Conventions

Use strict TypeScript, minimal dependencies, small well-bounded modules, and tests for public contracts. Run `pnpm typecheck`, `pnpm build`, and `pnpm test` before declaring a change verified. Never add speculative tables, dependencies, API resources, or abstractions. Environment values belong in deployment configuration; `.env.example` records names only and never contains real secrets.

## Environment Configuration

The managed runtime supplies platform variables such as `DATABASE_URL`, `JWT_SECRET`, OAuth settings, and the application title. Phase 0 does not require any user-provided secret. Add a new environment value only when a future phase has a concrete integration need, register it through the project secrets interface, and document its purpose without committing a value to the repository. Local runtime ports are optional: when omitted, the server selects its configured default and safely falls back to an available port.
