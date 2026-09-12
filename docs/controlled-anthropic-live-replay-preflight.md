# Controlled Anthropic Live Replay Preflight Record

**Execution status:** No live Anthropic request is authorized or has been issued during this preflight pass.

| Required gate | Redacted evidence recorded | Status | Required action before approval request |
| --- | --- | --- | --- |
| Connector enabled | Built-in Anthropic connector is enabled; credential replacement is managed by the connector boundary. | Confirmed | None. |
| Server-side binding | `ANTHROPIC_API_KEY` is present to the FlowForge server process; its value was not read or displayed. | Confirmed | None. |
| Credential mode | Task owner confirmed **direct API key** mode. The credential value remains unread and undisclosed. | Confirmed | None. |
| Required headers | Task owner confirmed the documented direct-key header names: `content-type`, `x-api-key`, and `anthropic-version`; header values remain protected. [1] | Confirmed | None. |
| Approved live model | Task owner confirmed `claude-haiku-4-5-20251001` as the required model selection. Provider documentation lists this as the pinned Claude API ID for Claude Haiku 4.5. [4] | Confirmed for selection; not confirmed for use | Align registry/runtime configuration non-live; retain the entitlement gate below. |
| Project/workspace generation access | Task owner explicitly reported that generation entitlement for the approved model and project/workspace is **not confirmed**. | Blocked pending confirmation | Obtain a boolean entitlement confirmation. |
| Spend, quota, and rate-limit status | Task owner explicitly reported account spend, workspace spend, and Messages rate-limit headroom as **not confirmed**. FlowForge local governance remains separate from provider-side headroom. [2] [3] | Blocked pending confirmation | Obtain a boolean headroom confirmation for each provider-side limit. |
| Prior HTTP 400 classification | Task owner confirmed the historic HTTP 400 remains `unresolved`; request and response bodies remain suppressed. | Unresolved by design | Obtain a provider/task-owner classification without revealing the historic response body. |

## Redacted console-readiness observation

An authenticated Claude Console review was available during this preflight. Its rate-limit area displayed configured limits, but the selected-workspace utilization view did not produce a reliable current-headroom result. No account identity, workspace identifier, balance, credential value, request body, response body, or provider error was retained. Because the Console session cannot be safely linked to FlowForge's protected connector binding, this observation is **not** entitlement or spend/rate-limit confirmation; the corresponding gates remain pending task-owner/provider confirmation.

## Non-live source-alignment status

The approved non-live alignment pass now uses `claude-haiku-4-5-20251001` consistently in the Anthropic registry, configured fallback selection, and safe fallback lifecycle metadata. Fallback governance now deterministically blocks a configured fallback provider with a recent tenant-local `unavailable` health snapshot. Focused mocked regression coverage verifies the pinned selection, unavailable-health block, source/fallback usage indexes, and absence of test credential values in runtime events. No registry or credential boundary was exposed, and no Anthropic API request was made.

This alignment does **not** confirm live-generation entitlement, account/workspace spend headroom, Messages rate-limit headroom, or the historic HTTP 400 classification. Those gates remain blocked or unresolved exactly as shown above; it is not yet permissible to present or execute a live replay approval request.

## Latest task-owner gate confirmation

The task owner has reconfirmed that approved-model generation entitlement, account spend headroom, workspace spend headroom, and Messages rate-limit headroom are each **not confirmed**. The historic HTTP 400 classification remains **unresolved**. This is a blocking preflight result, not a runtime failure. FlowForge must retain the live replay block and must not present a final single-run approval request until every remaining gate receives redacted confirmation.

The Messages API requires a Messages-compatible model, `max_tokens`, and `messages`; direct key mode uses the documented authentication/version header contract. [1] The historic HTTP 400 must remain classified as **blocked verification** until the pending provider-side confirmations are complete; no inference should be made from status code alone because account/workspace spend limits can use HTTP 400. [2] [3]

## References

[1] [Anthropic Messages API](https://docs.anthropic.com/en/api/messages)

[2] [Anthropic API errors](https://docs.anthropic.com/en/api/errors)

[3] [Anthropic rate limits and spend limits](https://docs.anthropic.com/en/api/rate-limits)

[4] [Anthropic Models overview](https://platform.claude.com/docs/en/models/overview)
