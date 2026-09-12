export const WORKFLOW_SCHEMA_VERSION = "1.0";

export const WORKFLOW_NODE_CATEGORIES = [
  "trigger",
  "logic",
  "action",
  "ai",
  "http",
  "transform",
  "data",
  "flow",
  "integration",
] as const;

export type WorkflowNodeCategory = (typeof WORKFLOW_NODE_CATEGORIES)[number];

export function isWorkflowNodeCategory(value: unknown): value is WorkflowNodeCategory {
  return typeof value === "string" && (WORKFLOW_NODE_CATEGORIES as readonly string[]).includes(value);
}

export const EXECUTION_RECOGNIZED_NODE_TYPES = [
  "trigger.manual",
  "logic.start",
  "logic.condition",
  "logic.decision",
  "logic.switch",
  "action.placeholder",
  "ai.placeholder",
  "ai.variable",
  "ai.prompt",
  "ai.llm",
  "http.placeholder",
  "integration.http",
  "transform.data",
  "transform.json",
  "flow.delay",
  "flow.retry",
  "flow.loop",
  "flow.merge",
] as const;

export type ExecutionRecognizedNodeType =
  (typeof EXECUTION_RECOGNIZED_NODE_TYPES)[number];

export type ExecutionStatus =
  | "pending"
  | "queued"
  | "running"
  | "retrying"
  | "cancelling"
  | "cancelled"
  | "succeeded"
  | "failed"
  | "stalled";

export type WorkflowExecutionStepStatus =
  | "pending"
  | "ready"
  | "running"
  | "waiting"
  | "skipped"
  | "succeeded"
  | "failed"
  | "retrying"
  | "cancelled";

export type ExecutionPayload = Readonly<Record<string, unknown>>;
export type WorkflowMetadata = Readonly<Record<string, unknown>>;

export interface WorkflowNode {
  readonly id: string;
  readonly type: string;
  readonly category: WorkflowNodeCategory;
  readonly position: Readonly<{ x: number; y: number }>;
  readonly configuration: Readonly<Record<string, unknown>>;
  readonly metadata?: WorkflowMetadata;
}

export interface WorkflowEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly metadata?: WorkflowMetadata;
}

export interface CanonicalWorkflowDefinition {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly schemaVersion: string;
  readonly nodes: readonly WorkflowNode[];
  readonly edges: readonly WorkflowEdge[];
  readonly metadata?: WorkflowMetadata;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NodeTypeContract {
  readonly type: string;
  readonly label: string;
  readonly category: WorkflowNodeCategory;
  readonly description?: string;
  readonly defaultConfiguration?: Readonly<Record<string, unknown>>;
}

export interface ExecutionIssue {
  readonly code: string;
  readonly message: string;
  readonly nodeId?: string;
  readonly edgeId?: string;
}

export interface WorkflowValidationResult {
  readonly valid: boolean;
  readonly errors: readonly ExecutionIssue[];
  readonly warnings: readonly ExecutionIssue[];
}

export interface ExecutionPlanStep {
  readonly nodeId: string;
  readonly nodeType: string;
  readonly sequence: number;
  readonly dependencies: readonly string[];
}

export interface ExecutionPlan {
  readonly workflowId: string;
  readonly workflowVersion: string;
  readonly orderedSteps: readonly ExecutionPlanStep[];
  readonly validation: WorkflowValidationResult;
}

export interface WorkflowExecution {
  readonly id: string;
  readonly workflowId: string;
  readonly workflowVersion: string;
  readonly workflowSnapshot?: ExecutionPayload;
  readonly status: ExecutionStatus;
  readonly workspaceId?: string;
  readonly createdByUserId?: number;
  readonly triggerType?: string;
  readonly idempotencyKey?: string;
  readonly currentAttempt?: number;
  readonly maxAttempts?: number;
  readonly cancellationRequested?: boolean;
  readonly cancellationRequestedByUserId?: number;
  readonly cancellationRequestedAt?: string;
  readonly cancellationReason?: string;
  readonly lastHeartbeatAt?: string;
  readonly input?: ExecutionPayload;
  readonly output?: ExecutionPayload;
  readonly error?: ExecutionIssue;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly createdAt: string;
  readonly updatedAt?: string;
}

export interface WorkflowExecutionStep {
  readonly id: string;
  readonly executionId: string;
  readonly nodeId: string;
  readonly nodeType: string;
  readonly status: WorkflowExecutionStepStatus;
  readonly sequence: number;
  readonly input?: ExecutionPayload;
  readonly output?: ExecutionPayload;
  readonly error?: ExecutionIssue;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly durationMs?: number;
}

export type RuntimeEventType =
  | "ExecutionCreated"
  | "ExecutionQueued"
  | "ExecutionStarted"
  | "ExecutionUpdated"
  | "ExecutionSucceeded"
  | "ExecutionFailed"
  | "ExecutionCancelling"
  | "ExecutionCancelled"
  | "ExecutionRetrying"
  | "ExecutionRecovered"
  | "ExecutionStalled"
  | "ExecutionCompleted"
  | "NodeStarted"
  | "NodeUpdated"
  | "NodeSucceeded"
  | "NodeFailed"
  | "NodeRetrying"
  | "NodeSkipped"
  | "ChunkReceived"
  | "StreamingStarted"
  | "StreamingFinished"
  | "ValidationSucceeded"
  | "ValidationFailed"
  | "StructuredOutputValidated"
  | "ProviderFallbackStarted"
  | "ProviderFallbackBlocked"
  | "ProviderFallbackCompleted"
  | "Log"
  | "Heartbeat";

export interface RuntimeEvent {
  readonly type: RuntimeEventType;
  readonly executionId: string;
  readonly nodeId?: string;
  readonly at: string;
  readonly sequence?: number;
  readonly data?: ExecutionPayload;
}
