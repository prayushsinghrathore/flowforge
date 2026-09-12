# Controlled Anthropic Fallback Replay

FlowForge retains Anthropic as a **server-only, tenant-governed fallback** for a transient OpenAI provider failure. The replay path remains subject to the workspace fallback selection, registry capabilities, health posture, rate-limit and quota checks, and the existing approved credential-reference policy. Runtime observability records only provider IDs, model IDs, normalized error codes, attempt indexes, and timing; it never records credentials, prompts, generated text, raw provider errors, or provider payloads.

| Control | Current behavior |
| --- | --- |
| Outbound policy | Anthropic requests are limited to HTTPS `https://api.anthropic.com/v1/messages`. |
| Credential boundary | The task-owner/project connector is resolved only in the backend adapter. |
| Replay eligibility | Only normalized transient source errors may attempt the configured Anthropic fallback. Authentication, invalid-request, quota, cancellation, and policy blocks do not replay. |
| Correlation | Source and fallback attempts share the execution/node boundary; usage records use `fallbackIndex` zero and one. |
| Events | Blocked, started, and completed fallback events contain safe metadata only. |

## Controlled live verification status

Exactly one minimal Anthropic Messages request was made using server-only authentication, model `claude-haiku-4-5`, `max_tokens: 16`, and the text instruction `Return exactly: ok`. The response was **HTTP 400**. Its body was intentionally suppressed, so FlowForge cannot safely distinguish invalid request shape, connector credential mode, project policy, model availability, header/version requirements, or account/workspace spend-limit behavior.

> **Phase 5C.4 actual live fallback replay is blocked, not failed.** No additional live Anthropic generation request is permitted in this implementation pass.

Before a future single controlled live request, the task owner must confirm the exact credential mode (API key or OAuth connector), mode-specific required headers, project/workspace model-generation entitlement, an approved Messages-compatible model ID, and whether account spend or workspace limits could return HTTP 400. The response body must remain suppressed unless a separately approved safe diagnostic procedure is established.

## References

[1] [Anthropic Messages API](https://docs.anthropic.com/en/api/messages)

[2] [Anthropic API errors](https://docs.anthropic.com/en/api/errors)

[3] [Anthropic rate limits](https://docs.anthropic.com/en/api/rate-limits)
