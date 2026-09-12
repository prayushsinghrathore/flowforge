# Phase 5C.1 — Provider Infrastructure

**Status:** Implemented and verified in mock-compatible mode. The OpenAI Responses adapter is present but remains inactive until a task-owner-managed backend credential becomes available.

## Scope and security boundary

Phase 5C.1 introduces a provider-neutral control plane rather than a browser-visible credential system. The implementation adds a model registry, provider registry, backend-only secret-resolution contract, tenant-scoped provider policy, normalized provider errors, protected token-usage records, and live-execution route seams. Workspace configuration stores only an **opaque approved credential-reference ID**; it does not store secret material, request headers, provider payloads, or credential values.

| Area | Implemented behavior | Deliberate boundary |
|---|---|---|
| Model registry | Registers models, capabilities, token-cost metadata, output limits, and selection validation. | Registry metadata contains no key material or provider response content. |
| Provider registry | Registers deterministic Mock and OpenAI Responses adapters plus disabled Anthropic, Gemini, Bedrock, Azure OpenAI, and Ollama integration seams. | Disabled providers have no models, credentials, network transports, or executable adapters. |
| Secret resolution | Resolves provider-specific environment values only inside a backend adapter. | Secret values cannot enter the database, workflow JSON, client API, execution history, debug data, logs, or audit metadata. |
| Workspace policy | Owner-only provider/model, fallback-readiness, quota-default, timeout, and approved-reference configuration. | Editors and viewers cannot modify policy; a reference does not represent or contain a credential. |
| Execution preflight | Validates workspace-managed LLM selection, streaming/structured-output capability, approved reference state, and model limits before planning a run. | Existing explicit `mock` nodes remain deterministic; real provider choice must use workspace policy. |
| Usage accounting | Persists workspace-scoped request status, token totals, estimated microdollar cost, duration, and safe error code. | No completion text, request body, credentials, URLs, or raw provider failures are written to usage records. |
| Governance | Derives daily quota posture, monthly estimated-cost posture, failure state, rate-limit observations, and fallback readiness from tenant-local usage records and registry policy. | It performs no external provider health probe and therefore never sends a request merely to measure health. |

## Provider and model registry

The registry exposes two intentionally small adapter entries. The **Deterministic Mock** is active for dry runs and mock-compatible live-route verification. The OpenAI Responses entry exposes `chat`, `streaming`, `structured_output`, `json`, `vision`, and `tool_calling` capabilities, but reports `backend_credential_required` until a managed secret exists. Anthropic, Gemini, Bedrock, Azure OpenAI, and Ollama are present as disabled integration seams only: they cannot be selected, have no registered models, and return a typed disabled-provider result. Registry validation centralizes unknown-provider, disabled-provider, unknown-model, and missing-capability errors.

> Provider activation state is public capability metadata, not evidence that a secret is configured. A server-side resolver remains the only component permitted to read a secret.

The OpenAI adapter and server-sent-event handling follow the vendor’s Responses streaming guidance. The maintained research record is available in [Phase 5C provider sources](./phase-5c-provider-sources.md). [1]

## Workspace policy and execution flow

Workspace owners can inspect registered providers and models, select a default model, record a reference-only approval ID for a provider requiring a secret, define fallback readiness, and inspect safe usage totals. The execution service validates all workspace-managed LLM nodes before creating an execution. Invalid provider policy, a revoked reference, or unsupported structured-output capability fails with a typed execution issue rather than reaching any adapter.

The additive live endpoints preserve existing dry-run endpoints and require the same workspace execution permission. Before user-managed secret access is available, they remain verifiably safe through the mock adapter. Their events and audit metadata identify only execution mode and safe execution summaries.

## Governance controls

The provider usage service derives daily token consumption and current-month estimated cost from existing workspace-local usage records. Before a workspace-managed **live** LLM run reaches an adapter, the execution service checks the owner-configured per-minute request limit and performs a conservative local estimate using configured prompt length and requested completion tokens. A projected breach produces `AI_PROVIDER_WORKSPACE_RATE_LIMIT_EXCEEDED`, `AI_PROVIDER_DAILY_TOKEN_QUOTA_EXCEEDED`, or `AI_PROVIDER_MONTHLY_COST_QUOTA_EXCEEDED` as a typed execution failure before transport begins. The additive migration introduces `perMinuteRequestLimit` with a default of zero, which preserves the existing unlimited behavior until an owner deliberately configures a limit.

The same persisted records yield a daily health snapshot. A provider with rate-limit observations or a failure ratio of at least one-half is reported as `unavailable`; partial failures are `degraded`; error-free usage is `healthy`. This is intentionally an observability signal, not an active health probe. Fallback readiness is derived from the configured fallback’s registry validation and is reported as `not_configured`, `ready`, or `blocked`; fallback replay remains disabled. The owner-facing workspace administration surface presents quota posture, health state, and fallback readiness; viewers can read safe workspace-local governance data through the protected API but cannot change policy.

## Secure owner activation procedure

If the task owner later approves real-provider work, the owner—not an agent or workspace member—must use the task’s secure connector configuration to set the backend-only `OPENAI_API_KEY` field and explicitly enable and save the OpenAI connector. The key must never be entered in chat, workflow configuration, workspace records, browser-visible settings, or a source-controlled environment file. Once the owner has confirmed the secure change, the task may perform a read-only connector-state check that confirms only activation metadata; it must not print, copy, persist, or test a secret value. A live transport implementation and verification may resume only after that enabled state is confirmed and separately approved.

## Verification evidence

| Verification | Result |
|---|---|
| Type checking | Passed after registry, policy, preflight, client-contract, and live-route changes. |
| Focused provider tests | Provider registry, normalized adapter errors, resolver contract, settings service, settings routes, execution preflight, and live-route SSE/RBAC tests passed. |
| Tenant and RBAC checks | Owner-only provider-policy mutation, foreign-workspace denial, viewer execution denial, and editor/owner live-route permission were covered. |
| Secret safety | Tests verify resolver output stays adapter-local and audit metadata does not include a credential reference ID. |
| Multi-provider seams | Disabled Anthropic, Gemini, Bedrock, Azure OpenAI, and Ollama registry entries are validated as non-executable and transport-free. |
| Governance | Quota posture, rate-limit-derived health, governance endpoint tenancy, and pre-adapter quota denial are covered with mock-compatible tests. |
| Migration | The additive `0011_giant_sphinx.sql` rate-limit column migration was reviewed and applied with the default unlimited value. |
| Real transport | Deferred. The supported secure activation path is documented for the task owner; no credential was accepted, stored, or used in this work. |

## Explicit deferrals

Phase 5C.2 activation and real multi-provider transports remain deferred. Fallback replay, active health probes, enforced request-rate limits, and an expanded cost dashboard remain deferred as later Phase 5C work. The persistence and policy seams are additive, and mock execution continues to provide deterministic verification without an external provider call.

## References

[1] [OpenAI, “Streaming API responses”](https://developers.openai.com/api/docs/guides/streaming-responses)
