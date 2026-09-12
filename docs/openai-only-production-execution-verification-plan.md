# OpenAI-Only Production Execution Verification Plan

## Operating posture

FlowForge’s sole executable live-provider path is **OpenAI Responses**. OpenAI remains subject to the existing backend-only task-owner credential boundary, official HTTPS allowlist, workspace-scoped approval checks, stable node-attempt idempotency, bounded timeout, normalized error handling, redacted runtime events, and durable execution controls. The registered OpenAI model is `gpt-5.6-luna`.[1] [2]

Anthropic code and its fully mocked tests remain in the repository, but its descriptor is disabled by the explicit `ANTHROPIC_FALLBACK_ENABLED = false` feature flag. The registry cannot create an Anthropic adapter, and the execution fallback branch rejects the fallback before an Anthropic endpoint could be selected. This document does not reopen Anthropic preflight, request approval for Anthropic, or authorize any Anthropic provider traffic.

| Operating concern | OpenAI-only control |
| --- | --- |
| Executable live provider | OpenAI Responses only, after workspace policy and approved credential-reference validation. |
| Anthropic behavior | Retained source and mocked tests only; runtime descriptor and fallback feature are disabled. |
| Provider requests | None are authorized by this plan. A future OpenAI verification requires a separate task-owner approval. |
| Fallback behavior | No multi-provider replay. A normalized OpenAI failure is terminal for the controlled verification. |
| Observability | Events and usage records retain safe provider/model/status/timing metadata only; no key, prompt, completion, raw payload, or raw error is retained. |

## Preconditions for a future OpenAI-only verification

The prior OpenAI live verification received HTTP 429 with its provider response suppressed. It remains an availability block rather than an adapter defect. No automatic retry or repeated diagnostic request is permitted. Before a new controlled run can be proposed, the task owner must provide redacted confirmation that the enabled OpenAI task-owner connector, the approved `gpt-5.6-luna` model, and current project/account quota and rate-limit availability are ready for one request.

The actual workspace must also have an owner-approved OpenAI provider policy and credential reference. FlowForge must pass its local daily-token, monthly-cost, and per-minute limits before it begins the request. The verification harness must preserve the existing official endpoint policy and must not add tools, background execution, prior-response chaining, custom metadata, or browser-side provider access.[1]

### Latest redacted readiness status

The task owner has confirmed that the OpenAI connector is enabled. Generation authorization for `gpt-5.6-luna`, project/account quota headroom, and rate-limit headroom are each **not confirmed**. Accordingly, this plan remains non-executable: it does not authorize a provider request and it is not yet permissible to present a final single-run approval request.

## Proposed single-run verification protocol

After all OpenAI readiness conditions receive redacted confirmation, FlowForge may present a **separate approval request** for exactly one minimal text-only OpenAI Responses execution. That approval request will identify the selected model and control constraints but will not expose a request body, credential, prompt, generated text, raw response, or raw provider error.

The authorized run, if separately approved, will create one durable execution and one workspace-managed OpenAI LLM attempt with a stable execution/node-attempt idempotency boundary. It will assert that execution state, safe lifecycle events, safe usage accounting, and redaction controls are recorded correctly. It will make no fallback attempt. Any non-2xx provider response is a terminal stop: FlowForge will suppress the provider body, classify only the normalized safe error category, and make no second verification, model substitution, or diagnostic call.

| Verification outcome | Required handling |
| --- | --- |
| HTTP success | Verify safe persisted execution state, event redaction, provider/model metadata, and usage accounting; do not record generated content in this plan. |
| HTTP non-2xx | Stop immediately. Retain only the normalized safe category and redaction evidence; make no further OpenAI or Anthropic request. |
| Local governance block | Treat as no-request outcome and correct the authorized workspace policy before seeking a new approval. |
| Timeout or transport failure before response | Follow the adapter’s bounded pre-response retry policy within the one authorized execution; do not initiate a separate diagnostic verification. |

## Non-live verification retained

The implementation must continue to pass type checking, production build, health, diff, and focused mocked tests for the OpenAI adapter, provider registry, workspace governance, durable execution, and the disabled Anthropic fallback. The mocked suites inject local transport doubles and do not invoke either provider.

## References

[1]: https://developers.openai.com/api/reference/resources/responses/methods/create "OpenAI Responses API: Create a model response"

[2]: https://developers.openai.com/api/docs/guides/latest-model "OpenAI API: Using GPT-5.6"
