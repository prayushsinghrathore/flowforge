import type { RuntimeEvent } from "@flowforge/common";
import type { RuntimeEventSink } from "./types";

export class RuntimeEventCollector implements RuntimeEventSink {
  private readonly values: RuntimeEvent[] = [];
  private readonly redactedProviderNodes = new Set<string>();
  constructor(private readonly observer?: RuntimeEventSink) {}
  emit(event: RuntimeEvent) {
    const data = (event.data ?? {}) as Readonly<Record<string, unknown>>;
    if (event.type === "StreamingStarted" && event.nodeId && data.provider === "openai") this.redactedProviderNodes.add(event.nodeId);
    const redacted = event.nodeId && this.redactedProviderNodes.has(event.nodeId) ? this.redact(event, data) : event;
    this.values.push(redacted); this.observer?.emit(redacted);
  }
  private redact(event: RuntimeEvent, data: Readonly<Record<string, unknown>>): RuntimeEvent {
    if (event.type === "ChunkReceived" && typeof data.chunk === "string") { const { chunk, ...rest } = data; return { ...event, data: { ...rest, chunkLength: chunk.length, responseRedacted: true } }; }
    if (event.type === "ValidationFailed" && typeof data.receivedOutput === "string") { const { receivedOutput, ...rest } = data; return { ...event, data: { ...rest, receivedOutput: `[redacted ${receivedOutput.length} characters]`, responseRedacted: true } }; }
    return event;
  }
  snapshot(): readonly RuntimeEvent[] { return Object.freeze([...this.values]); }
}
