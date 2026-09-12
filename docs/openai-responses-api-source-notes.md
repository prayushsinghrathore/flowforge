# OpenAI Responses API Source Notes

This implementation uses the official OpenAI Responses API reference, which documents `POST /responses`, text input, system/developer/user message roles, JSON output formats, and streaming response events. It is the source for FlowForge’s narrow OpenAI transport request shape and streaming parser.

The official GPT-5.6 guidance identifies `gpt-5.6-luna` as the efficient high-volume model in the GPT-5.6 family and recommends the Responses API for production workflows. FlowForge retains its existing `gpt-5.6-luna` registry selection and does not enable tools, background execution, conversation storage, file inputs, or other nonessential API features for this initial adapter.

Sources:

- https://developers.openai.com/api/reference/resources/responses/methods/create
- https://developers.openai.com/api/docs/guides/latest-model
