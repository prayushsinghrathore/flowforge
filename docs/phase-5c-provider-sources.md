# Phase 5C Provider Adapter Sources

The first additive provider adapter is grounded in the official OpenAI Responses API documentation. The streaming guide specifies HTTP server-sent events with `stream=true` and identifies `response.created`, `response.output_text.delta`, `response.completed`, and `error` as the key lifecycle events for text streaming. It also notes the moderation considerations of emitting partial responses. The Phase 5C adapter will translate these provider events into FlowForge’s existing provider-neutral runtime events without exposing provider payloads outside the protected execution workbench.

The official pricing page lists standard token prices per million tokens. At the time of design, the listed `gpt-5.6-luna` rate is USD 0.20 input and USD 1.20 output per million tokens. The model registry treats prices as versioned metadata, computes only a server-side estimated cost in integer microdollars, and will document that pricing must be reviewed whenever model metadata is refreshed.

The Anthropic model overview presents model IDs, capabilities, model lifecycle, and a Models API. FlowForge therefore treats an Anthropic registry entry as an **activation-gated descriptor** whose allowed models should be refreshed by a future backend adapter rather than selected from a browser-held credential or an assumed permanent list. The Gemini documentation presents model families alongside separate structured-output, function-calling, streaming, token-counting, safety, and rate-limit guidance. Its future descriptor similarly records only an integration seam and declared capabilities until a task-owner-managed credential and adapter are approved. [3] [4]

## References

1. [OpenAI, “Streaming API responses.”](https://developers.openai.com/api/docs/guides/streaming-responses)
2. [OpenAI, “Pricing.”](https://developers.openai.com/api/docs/pricing)
3. [Anthropic, “Models overview.”](https://platform.claude.com/docs/en/models/overview)
4. [Google, “Gemini API models.”](https://ai.google.dev/gemini-api/docs/models)
