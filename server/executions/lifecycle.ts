import type { ExecutionStatus } from "@flowforge/common";

const terminal = new Set<ExecutionStatus>(["succeeded", "failed", "cancelled"]);
const allowed: Readonly<Record<ExecutionStatus, readonly ExecutionStatus[]>> = {
  pending: ["queued", "cancelling", "failed"], queued: ["running", "cancelling", "stalled"], running: ["retrying", "cancelling", "succeeded", "failed", "stalled"], retrying: ["queued", "failed", "cancelling"], cancelling: ["cancelled", "failed"], cancelled: [], succeeded: [], failed: [], stalled: ["queued", "failed", "cancelling"],
};

export class ExecutionTransitionError extends Error { constructor(readonly from: ExecutionStatus, readonly to: ExecutionStatus) { super(`Execution cannot transition from '${from}' to '${to}'`); this.name = "ExecutionTransitionError"; } }
export const isTerminalExecution = (status: ExecutionStatus) => terminal.has(status);
export function assertExecutionTransition(from: ExecutionStatus, to: ExecutionStatus) { if (from === to || allowed[from].includes(to)) return; throw new ExecutionTransitionError(from, to); }
