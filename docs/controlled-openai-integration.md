# Controlled OpenAI Integration

## Scope

FlowForge now contains a narrow, production-shaped OpenAI Responses adapter as its first live integration reference. It is restricted to backend execution and works only with task-owner-managed connector credentials. The adapter neither accepts an API key from a workflow, browser payload, chat message, execution event, nor persisted workspace data.

| Boundary | Implemented behavior |
| --- | --- |
| Credential | `OPENAI_API_KEY` is resolved only in the backend through the enabled task-owner connector path. The adapter receives the value transiently and never returns or persists it. |
| Outbound policy | Only `https://api.openai.com/v1/responses` is permitted. Non-HTTPS or non-OpenAI base URLs fail before a request is sent. |
| Request policy | Requests use the Responses API with `store: false`; no tools, background mode, previous response ID, prompt-cache options, or connector metadata are enabled. |
| Idempotency | A live workspace-managed LLM invocation produces a stable `flowforge:<execution>:<node>:<attempt>` key, which is forwarded only as the OpenAI idempotency header. |
| Timeouts and retries | Each request has an abort deadline from the node timeout. The adapter retries only once before a response body is accepted and only for normalized transient categories. The durable execution worker retains its own bounded execution-level retry policy. |
| Errors | Missing, unauthorized, expired, rate-limited, timeout, network, quota, and temporary-provider failures are normalized to safe FlowForge error codes. Raw OpenAI error payloads are not logged or persisted. |
| Runtime data | Adapter metadata is limited to safe primitive diagnostics such as latency, transport attempt count, request/response redaction flags, and outbound policy. |

The request shape follows the official Responses API contract, which supports text inputs, streamed events, and structured JSON outputs.[1] The registered verification model remains `gpt-5.6-luna`, the efficient high-volume GPT-5.6 option documented by OpenAI.[2]

## Verification outcome

The task-owner OpenAI connector was enabled. A non-billing model-access check for `gpt-5.6-luna` returned HTTP 200, confirming that the secure credential can access the model record. The user then approved exactly one final canonical text-only Responses verification with this body:

```json
{
  "model": "gpt-5.6-luna",
  "input": "Return exactly: ok",
  "max_output_tokens": 16,
  "store": false
}
```

That final request returned **HTTP 429**. Its response body, generated content, and all credential material were suppressed. This is classified as a **provider rate-limit or account quota availability condition**, not an adapter implementation failure. No further live Responses retry was performed.

## Operational next step

The adapter remains merged behind FlowForge’s existing workspace provider policy, approved credential-reference checks, preflight quota controls, durable execution worker, and normalized error surface. After the task owner confirms rate-limit or quota availability in the OpenAI project, one controlled verification can be resumed. Until then, mock execution and all non-provider workflow capabilities remain available.

## References

[1]: https://developers.openai.com/api/reference/resources/responses/methods/create "OpenAI Responses API: Create a model response"
[2]: https://developers.openai.com/api/docs/guides/latest-model "OpenAI API: Using GPT-5.6"
