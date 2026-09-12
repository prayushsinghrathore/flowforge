import type { ExecutionIssue, ExecutionPayload, RuntimeEvent, WorkflowNode } from "@flowforge/common";

export type RuntimeValue = string | number | boolean | null | readonly RuntimeValue[] | Readonly<{ [key: string]: RuntimeValue }>;
export type RuntimeVariables = Readonly<Record<string, RuntimeValue>>;
export type ExecutionMetadata = Readonly<{ provider?: string; model?: string; estimatedInputTokens?: number; estimatedOutputTokens?: number; simulatedLatencyMs?: number; dryRun: boolean }>;
export type ProviderResult = Readonly<{ completion: string; estimatedInputTokens: number; estimatedOutputTokens: number; simulatedLatencyMs: number; metadata: Readonly<Record<string, string | number | boolean>> }>;
export type JsonSchema = Readonly<{ type?: "object" | "array" | "string" | "number" | "integer" | "boolean"; properties?: Readonly<Record<string, JsonSchema>>; required?: readonly string[]; items?: JsonSchema; enum?: readonly (string | number | boolean | null)[]; minimum?: number; maximum?: number; minLength?: number; maxLength?: number; pattern?: string; minItems?: number; maxItems?: number }>;
export type JsonValidationResult = Readonly<{ valid: boolean; errors: readonly string[] }>;
export type ProviderStreamChunk = Readonly<{ kind: "token" | "completed"; text?: string; result?: ProviderResult }>;
export type RenderedPrompt = Readonly<{ systemPrompt: string; userPrompt: string; variables: readonly string[] }>;
export type NodeResult = Readonly<{ output: ExecutionPayload; variables: RuntimeVariables; metadata: ExecutionMetadata; debug: Readonly<{ renderedPrompt?: RenderedPrompt; provider?: ProviderResult; variables: RuntimeVariables; structuredOutput?: Readonly<{ enabled: boolean; schema?: JsonSchema; valid: boolean; errors?: readonly string[]; receivedOutput?: string }> }> }>;
export type ExecutionMemory = Readonly<{ nodeResults: Readonly<Record<string, ExecutionPayload>> }>;
export type ExecutionContext = Readonly<{ executionId: string; workflowId: string; workspaceId?: string; dryRun: boolean; variables: RuntimeVariables; memory: ExecutionMemory }>;
export type NodeExecutionContext = ExecutionContext & Readonly<{ node: WorkflowNode; sequence: number; attempt?: number; providerSelection?: Readonly<{ providerId: string; modelId: string; credentialReferenceId?: string }>; events?: RuntimeEventSink }>;
export interface RuntimeEventSink { emit(event: RuntimeEvent): void; }
export type AIProviderRequest = Readonly<{ model: string; systemPrompt: string; userPrompt: string; temperature: number; maxTokens: number; timeoutMs: number; dryRun: boolean; workspaceId?: string; credentialReferenceId?: string; idempotencyKey?: string; responseSchema?: JsonSchema; forceInvalidStructuredOutput?: boolean }>;
export interface AIProvider { readonly id: string; validate(request: AIProviderRequest): readonly ExecutionIssue[]; execute(request: AIProviderRequest): Promise<ProviderResult>; stream(request: AIProviderRequest): AsyncIterable<ProviderStreamChunk>; estimateCost(request: AIProviderRequest): number; estimateTokens(request: AIProviderRequest): Readonly<{ input: number; output: number }>; metadata(): Readonly<Record<string, string | number | boolean>>; }
export interface NodeRuntime { readonly type: "ai.variable" | "ai.prompt" | "ai.llm"; validate(node: WorkflowNode): readonly ExecutionIssue[]; execute(context: NodeExecutionContext): Promise<NodeResult>; dryRun(context: NodeExecutionContext): Promise<NodeResult>; debug(context: NodeExecutionContext): Promise<NodeResult>; serialize(result: NodeResult): ExecutionPayload; }
