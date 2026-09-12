# Approval-Gated Anthropic Fallback Replay Verification Plan

## Status and scope

This is a **planning artifact only**. It authorizes no network request, model generation, credential inspection, or connector change. Execution requires a new explicit approval from the task owner after every preflight gate below is recorded as confirmed. FlowForge must retain the existing classification: the earlier single Anthropic Messages verification returned HTTP 400 with its body deliberately suppressed, which is a **blocked live-verification outcome**, not an adapter failure.

The plan validates one already-implemented execution path: a controlled OpenAI source attempt that fails with a normalized transient error, followed by one eligible Anthropic fallback attempt. It neither diagnoses the historic HTTP 400 from suppressed content nor changes tenant policy, authentication, connectors, models, quotas, or source code.

## Mandatory preflight confirmations

| Gate | Confirmation required from task owner or provider console | Evidence permitted in FlowForge | Stop condition |
| --- | --- | --- | --- |
| Credential mode | Confirm whether the project connector supplies a direct Anthropic API key or an OAuth/project connector, without disclosing any credential value. | A boolean readiness result and connector mode label only. | Unknown, mismatched, revoked, expired, or unavailable mode. |
| Authentication headers | Confirm the exact headers required by that credential mode. Direct Messages API key calls require `x-api-key`, `anthropic-version`, and JSON content type; the adapter must not invent optional headers. [1] | Header **names** only; never values. | Header contract is unknown or differs from the adapter. |
| Approved model | Confirm a Messages-compatible live-generation model ID authorized for the project. Anthropic's current overview lists `claude-haiku-4-5-20251001` as the pinned Claude API ID for Claude Haiku 4.5; it remains unapproved in FlowForge until task-owner confirmation. [4] | Provider/model identifier only. | No explicit approved model ID. |
| Model-generation access | Confirm that the project/workspace may generate with the selected model through the confirmed credential mode. | Boolean entitlement confirmation only. | Missing, restricted, or uncertain entitlement. |
| Spend, quota, and rate limits | Confirm current account/workspace spend headroom, rate-limit headroom, and FlowForge tenant governance allowance. Anthropic documents that self-set organization/workspace spend limits can return HTTP 400, while rate limits commonly return HTTP 429. [2] [3] | Boolean pass/fail per limit; no account balances, request bodies, or raw errors. | Any account, workspace, or FlowForge limit is reached or unknown. |
| Historic HTTP 400 review | Provider/project owner must determine whether the prior status maps to policy, malformed request, model access, or an account/workspace limit. The historic response body remains unavailable by design. | One approved classification label, or `unresolved`. | `unresolved` or a classification that requires a code/configuration change. |

> The Messages API requires a `model`, `max_tokens`, and `messages` request structure. A system instruction, if used, belongs in the top-level `system` field, not a message with a `system` role. [1]

## Single-use verification protocol

After all gates pass and the task owner explicitly authorizes execution, FlowForge may perform exactly the sequence below. The worker must be paused immediately after the sequence completes or stops.

| Step | Controlled action | Boundaries and assertions | Immediate stop condition |
| --- | --- | --- | --- |
| 1 | Create one isolated tenant-authorized verification execution using a non-production, no-side-effect workflow. | Assign one execution ID and one source node-attempt ID. Confirm cancellation is not requested. | RBAC, tenant selection, workflow validation, or governance preflight fails. |
| 2 | Make exactly one **source** attempt configured to result in a normalized transient source error, using the implementation's existing controlled source-provider boundary. | Persist only source provider/model, normalized code, attempt index `0`, timing, and protected accounting. Do not log a prompt, request, response, credential, or provider payload. | Any non-transient source result, cancellation, or pre-response policy failure. |
| 3 | Evaluate Anthropic fallback eligibility. | Require configured tenant fallback selection, enabled registry model, connector readiness, healthy fallback posture, and unused tenant quota/rate allowance. Emit only redacted `ProviderFallbackStarted` metadata. | Any readiness/governance failure: emit only `ProviderFallbackBlocked`; do not call Anthropic. |
| 4 | Make exactly one Anthropic Messages fallback attempt using the confirmed credentials, headers, and approved model. | Derive a stable fallback idempotency key from the execution/node boundary with fallback index `1`. Use the existing official HTTPS allowlist and timeout/retry policy. Suppress all request and response bodies. | **Any non-2xx response**, network failure, timeout, cancellation, or response parsing/validation failure. No retry, no second fallback, and no secondary diagnostic request. |
| 5 | Evaluate only safe success signals. | Require a 2xx status, valid runtime completion, expected structured-output result if configured, `ProviderFallbackCompleted`, source record at index `0`, fallback record at index `1`, and no secret/raw-text leakage in events/logs. | Missing/unsafe observability, idempotency mismatch, or validation failure. |

## Required redaction and idempotency assertions

The verification must demonstrate that execution events, durable event records, audit data, application logs, and test output do **not** contain an API key, authorization value, prompt text, generated completion text, raw provider error, or raw request/response body. The only allowed provider-facing event metadata is provider ID, model ID, normalized source code, attempt index, timing, outcome, and redaction flags.

The source attempt uses fallback index `0`; the single Anthropic attempt uses index `1`. Both must share the same execution and node-attempt correlation boundary. Replaying an already-completed source/fallback boundary must be prevented by the existing idempotency control rather than issuing a second provider call.

## Expected success criteria

Success requires exactly one source attempt and exactly one Anthropic fallback attempt; a 2xx fallback status; a valid runtime completion; successful output validation; a protected usage record for each attempt; safe start/completion observability; and clean redaction assertions. The result does **not** make an uncontrolled provider chain generally available; it verifies this single governed replay boundary.

If any non-2xx result occurs, the run stops immediately, records only a normalized blocked/failure classification and safe correlation metadata, and leaves Phase 5C.4 actual live fallback replay incomplete. No body capture, retry, model substitution, connector change, or additional diagnostic request is permitted in the same pass.

## References

[1] [Anthropic Messages API](https://docs.anthropic.com/en/api/messages)

[2] [Anthropic API errors](https://docs.anthropic.com/en/api/errors)

[3] [Anthropic rate limits and spend limits](https://docs.anthropic.com/en/api/rate-limits)

[4] [Anthropic Models overview](https://platform.claude.com/docs/en/models/overview)
