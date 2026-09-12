import type { NodeProps } from "@xyflow/react";
import { Handle, Position } from "@xyflow/react";
import type { FlowWorkflowNode } from "./adapters";
export function WorkflowNodeCard({ data, selected }: NodeProps<FlowWorkflowNode>) { return <div className={`workflow-node-card category-${data.category} ${selected ? "is-selected" : ""}`}><Handle type="target" position={Position.Left} /><span>{data.category}</span><strong>{data.title}</strong><small>{data.executionStatus ? `Execution: ${data.executionStatus}` : data.type}</small><Handle type="source" position={Position.Right} /></div>; }
