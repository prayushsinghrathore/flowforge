import { describe, expect, it } from "vitest";
import { WorkflowValidationError, parseWorkflowDraft } from "./validation";

const validDraft = {
  name: "Support triage",
  nodes: [
    { id: "start", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} },
    { id: "format", type: "transform.text", category: "data", position: { x: 220, y: 0 }, configuration: {} },
  ],
  edges: [{ id: "start-to-format", source: "start", target: "format" }],
};

describe("workflow validation", () => {
  it("accepts a serializable workflow graph", () => {
    expect(parseWorkflowDraft(validDraft)).toMatchObject({ name: "Support triage", nodes: expect.any(Array) });
  });

  it("rejects dangling graph edges", () => {
    expect(() => parseWorkflowDraft({ ...validDraft, edges: [{ id: "missing", source: "start", target: "unknown" }] }))
      .toThrow(WorkflowValidationError);
  });

  it("rejects inline secrets in a node configuration", () => {
    expect(() => parseWorkflowDraft({ ...validDraft, nodes: [{ ...validDraft.nodes[0], configuration: { apiKey: "unsafe" } }] }))
      .toThrow(/Workflow definition is invalid/);
  });

  it("normalizes optional fields by stripping unsupported editor-only properties", () => {
    const parsed = parseWorkflowDraft({ ...validDraft, viewport: { x: 42, y: 18, zoom: 1.2 } });

    expect(parsed).not.toHaveProperty("viewport");
    expect(parsed.schemaVersion).toBe("1.0");
  });
});
