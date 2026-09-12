import {
  WORKFLOW_NODE_CATEGORIES,
  WORKFLOW_SCHEMA_VERSION,
  isWorkflowNodeCategory,
  type CanonicalWorkflowDefinition,
} from "../../packages/common/src";
import { describe, expect, it } from "vitest";

describe("FlowForge canonical contracts", () => {
  it("keeps the workflow model independent of editor-specific types", () => {
    const workflow: CanonicalWorkflowDefinition = {
      id: "workflow-phase-0",
      name: "Phase 0 contract example",
      schemaVersion: WORKFLOW_SCHEMA_VERSION,
      nodes: [],
      edges: [],
      createdAt: "2026-08-25T00:00:00.000Z",
      updatedAt: "2026-08-25T00:00:00.000Z",
    };

    expect(workflow.nodes).toEqual([]);
    expect(WORKFLOW_NODE_CATEGORIES).toContain("logic");
    expect(isWorkflowNodeCategory("ai")).toBe(true);
    expect(isWorkflowNodeCategory("react-flow")).toBe(false);
  });
});
