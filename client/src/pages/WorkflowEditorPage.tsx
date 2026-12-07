import { WorkflowNodeCard } from "@/features/workflow-editor/WorkflowNodeCard";
import { applyExecutionStates, canonicalToEditor, canonicalNodeToFlowNode, createEditorEdge, editorToWorkflowDraft, flowNodeToCanonical, type FlowWorkflowEdge, type FlowWorkflowNode, updateFlowEdgeMetadata, updateFlowNodeConfiguration, workflowFingerprint } from "@/features/workflow-editor/adapters";
import { credentialReferenceApi, type CredentialReference } from "@/features/credentials/credentialReferenceApi";
import { WorkflowTriggersPanel } from "@/features/workflow-editor/WorkflowTriggersPanel";
import { executionApi } from "@/features/workflow-editor/executionApi";
import { applyNodeConfigurationTemplate, configurationIssues, createStructuralNode, getNodeDefinition, STRUCTURAL_NODE_DEFINITIONS } from "@/features/workflow-editor/nodeRegistry";
import { WorkflowApiError, workflowApi } from "@/features/workflow-editor/workflowApi";
import type { RuntimeEvent, WorkflowExecutionStep } from "@flowforge/common";
import { Background, BackgroundVariant, Controls, ReactFlow, ReactFlowProvider, type NodeTypes, type ReactFlowInstance, useEdgesState, useNodesState } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowLeft, Check, ChevronLeft, CircleAlert, CircleDot, CopyPlus, GitBranch, ListTree, LoaderCircle, Maximize2, PanelRightClose, PanelRightOpen, Play, Plus, Radio, Save, Search, TerminalSquare, Trash2, WandSparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useIdentity } from "@/contexts/IdentityContext";

const nodeTypes: NodeTypes = { workflowNode: WorkflowNodeCard };
type SaveState = "saved" | "unsaved" | "saving" | "failed";
type ExecutionView = "history" | "plan" | "debug";
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const readable = (value: unknown) => JSON.stringify(value, null, 2);
const conciseValue = (value: unknown) => Array.isArray(value) ? `${value.length} items` : value && typeof value === "object" ? `${Object.keys(value as Record<string, unknown>).length} fields` : value === undefined ? "not available" : String(value);
function intelligenceSummary(nodeType: string, output: Record<string, unknown>): readonly (readonly [string, string])[] {
  if (nodeType === "transform.json") return [["Operations", String(output.operations ?? 0)], ["Result", conciseValue(output.transformed)]];
  if (nodeType === "integration.http") { const response = record(output.response); return [["Mock status", `${String(response.status ?? "—")} ${response.ok === false ? "not OK" : "OK"}`], ["Response body", output.mockResponseConfigured === true ? "Configured scenario" : "Default scenario"]]; }
  if (nodeType === "flow.retry") { const retry = record(output.retry); const schedule = Array.isArray(retry.scheduleMs) ? retry.scheduleMs.join(", ") : ""; return [["Jitter", `${String(retry.jitterPercent ?? 0)}% deterministic`], ["Schedule", schedule ? `${schedule} ms` : "No retry attempts"]]; }
  if (nodeType === "flow.merge") { const merge = record(output.merge); const sources = Array.isArray(merge.sourceNodeIds) ? merge.sourceNodeIds.map(String).join(", ") : ""; return [["Inputs", String(merge.inputCount ?? 0)], ["Sources", sources || "No completed sources"]]; }
  if (nodeType === "logic.decision" || nodeType === "logic.switch") return [["Selected branch", String(output.branch ?? "default")]];
  if (nodeType === "flow.delay") return [["Wait", output.skippedWait === true ? "Simulated; no wait performed" : "Not simulated"], ["Duration", `${String(output.simulatedDurationMs ?? 0)} ms`]];
  if (nodeType === "flow.loop") { const loop = record(output.loop); return [["Iterations", String(loop.count ?? 0)], ["Bounds", loop.truncated === true ? "Truncated at configured limit" : "Within configured limit"]]; }
  return [];
}

export function RuntimeWorkbench({ events, steps }: { events: readonly RuntimeEvent[]; steps: readonly WorkflowExecutionStep[] }) {
  return <div className="runtime-workbench">{events.length > 0 && <section className="runtime-timeline"><span>LIVE RUNTIME TIMELINE</span><ol>{events.map((event, index) => <li key={`${event.type}-${event.at}-${index}`} className={`runtime-event is-${event.type.toLowerCase()}`}><b>{event.type}</b><small>{event.nodeId ?? "workflow"} · {new Date(event.at).toLocaleTimeString()}</small>{event.data !== undefined && <code>{readable(event.data)}</code>}</li>)}</ol></section>}<section className="runtime-step-details"><span>FINAL DEBUG PAYLOAD</span>{steps.filter(step => step.output !== undefined).map(step => { const output = record(step.output); const runtime = record(output.runtime); const renderedPrompt = record(runtime.renderedPrompt); const metadata = record(runtime.metadata); const structured = record(runtime.structuredOutput); const llm = step.nodeType === "ai.llm"; const summary = intelligenceSummary(step.nodeType, output); return <article key={step.id}><header><strong>{step.nodeType}</strong><small>{step.durationMs ?? 0} ms{llm ? ` · ${String(metadata.estimatedInputTokens ?? 0)} in / ${String(metadata.estimatedOutputTokens ?? 0)} out` : " · deterministic final result"}</small></header>{summary.length > 0 && <dl className="grid grid-cols-1 gap-1 rounded-md border border-border/60 bg-background/40 p-2 text-xs sm:grid-cols-2">{summary.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="truncate font-medium text-foreground" title={value}>{value}</dd></div>)}</dl>}{llm && Object.keys(renderedPrompt).length > 0 && <><b>Prompt</b><code>{readable(renderedPrompt)}</code></>}{llm && runtime.variables !== undefined && <><b>Variables</b><code>{readable(runtime.variables)}</code></>}{llm && Object.keys(metadata).length > 0 && <><b>Provider metadata</b><code>{readable(metadata)}</code></>}{llm && Object.keys(structured).length > 0 && <><b>JSON validation</b><code>{readable(structured)}</code></>}{llm && output.completion !== undefined && <><b>Final completion</b><code>{String(output.completion)}</code></>}{!llm && <><b>Node result</b><code>{readable(output)}</code></>}</article>; })}</section></div>;
}

function WorkflowEditor({ workflowId }: { workflowId: string }) {
  const [, setLocation] = useLocation();
  const { activeWorkspace } = useIdentity();
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowWorkflowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowWorkflowEdge>([]);
  const [name, setName] = useState(workflowId === "new" ? "Untitled workflow" : "");
  const [description, setDescription] = useState("");
  const [schemaVersion, setSchemaVersion] = useState("1.0");
  const [activeWorkflowId, setActiveWorkflowId] = useState(workflowId === "new" ? undefined : workflowId);
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
  const [credentialReferences, setCredentialReferences] = useState<CredentialReference[]>([]);
  const [isPaletteOpen, setPaletteOpen] = useState(true);
  const [isInspectorOpen, setInspectorOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 1080);
  const [isExecutionDockOpen, setExecutionDockOpen] = useState(true);
  const [isTriggersOpen, setTriggersOpen] = useState(false);
  const [isLoading, setLoading] = useState(workflowId !== "new");
  const [loadError, setLoadError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [saveState, setSaveState] = useState<SaveState>(workflowId === "new" ? "unsaved" : "saved");
  const [savedFingerprint, setSavedFingerprint] = useState<string>();
  const [executionView, setExecutionView] = useState<ExecutionView>("history");
  const [executionState, setExecutionState] = useState<"idle" | "loading" | "running">("idle");
  const [executionMode, setExecutionMode] = useState<"dry-run" | "live">("dry-run");
  const [executionError, setExecutionError] = useState<string>();
  const [executionHistory, setExecutionHistory] = useState<Awaited<ReturnType<typeof executionApi.history>>>([]);
  const [selectedExecution, setSelectedExecution] = useState<Awaited<ReturnType<typeof executionApi.get>>>();
  const [executionSteps, setExecutionSteps] = useState<Awaited<ReturnType<typeof executionApi.steps>>>([]);
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof executionApi.plan>>>();
  const [validation, setValidation] = useState<Awaited<ReturnType<typeof executionApi.validate>>>();
  const [runtimeEvents, setRuntimeEvents] = useState<RuntimeEvent[]>([]);
  const [nodeSearch, setNodeSearch] = useState("");
  const flowRef = useRef<ReactFlowInstance<FlowWorkflowNode, FlowWorkflowEdge> | null>(null);

  const visualEdges = useMemo<FlowWorkflowEdge[]>(() => edges.map(edge => ({ ...edge, animated: executionState === "running" || Boolean(edge.animated), className: `${edge.className ?? ""} ${executionState === "running" ? "flowforge-edge-active" : ""}`.trim() })), [edges, executionState]);

  const draft = useMemo(() => editorToWorkflowDraft({ name: name.trim(), description: description.trim() || undefined, schemaVersion }, nodes, edges), [name, description, schemaVersion, nodes, edges]);
  const fingerprint = useMemo(() => workflowFingerprint(draft), [draft]);
  const selectedNode = nodes.find(node => node.id === selectedNodeId);
  const selectedEdge = edges.find(edge => edge.id === selectedEdgeId);
  const selectedDefinition = selectedNode ? getNodeDefinition(selectedNode.data.type) : undefined;
  const selectedIssues = selectedNode ? configurationIssues(flowNodeToCanonical(selectedNode)).map(issue => issue.message) : [];
  const selectedPromptPreview = selectedNode ? ((selectedNode.data.type === "ai.prompt" || selectedNode.data.type === "ai.llm") ? `${String(selectedNode.data.configuration.systemPrompt ?? "")}\n\n${String(selectedNode.data.configuration.userPrompt ?? "")}`.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, "‹$1›") : selectedNode.data.type === "logic.decision" ? `Decision\n${String(selectedNode.data.configuration.leftExpression ?? "")} ${String(selectedNode.data.configuration.operator ?? "equals")} ${String(selectedNode.data.configuration.rightExpression ?? "")}\n→ ${String(selectedNode.data.configuration.trueBranch ?? "true")} / ${String(selectedNode.data.configuration.defaultBranch ?? "default")}` : selectedNode.data.type === "logic.switch" ? `Switch\n${String(selectedNode.data.configuration.expression ?? "")}\n${String(selectedNode.data.configuration.cases ?? "[]")}` : selectedNode.data.type === "transform.json" ? `Transform source\n${String(selectedNode.data.configuration.sourceExpression ?? "previous.output")}\n\n${String(selectedNode.data.configuration.operations ?? "[]")}` : selectedNode.data.type === "integration.http" ? `HTTP mock preview\n${String(selectedNode.data.configuration.method ?? "GET")} ${String(selectedNode.data.configuration.url ?? "")}` : selectedNode.data.type === "flow.delay" ? `Delay simulation\n${String(selectedNode.data.configuration.duration ?? "0")} ${String(selectedNode.data.configuration.unit ?? "seconds")}` : selectedNode.data.type === "flow.retry" ? `Retry schedule preview\n${String(selectedNode.data.configuration.maxRetries ?? "0")} ${String(selectedNode.data.configuration.backoff ?? "linear")} retries` : selectedNode.data.type === "flow.loop" ? `Loop preview\n${String(selectedNode.data.configuration.itemsExpression ?? "items")} (max ${String(selectedNode.data.configuration.maxIterations ?? "25")})` : selectedNode.data.type === "flow.merge" ? `Merge preview\n${String(selectedNode.data.configuration.strategy ?? "mergeObjects")}` : undefined) : undefined;
  const filteredNodeDefinitions = useMemo(() => { const query = nodeSearch.trim().toLowerCase(); return query ? STRUCTURAL_NODE_DEFINITIONS.filter(definition => `${definition.title} ${definition.description} ${definition.category} ${definition.type}`.toLowerCase().includes(query)) : STRUCTURAL_NODE_DEFINITIONS; }, [nodeSearch]);
  const approvedCredentialReferences = useMemo(() => credentialReferences.filter(reference => reference.status === "approved"), [credentialReferences]);

  useEffect(() => {
    if (saveState !== "saving" && savedFingerprint !== undefined) setSaveState(fingerprint === savedFingerprint ? "saved" : "unsaved");
  }, [fingerprint, savedFingerprint, saveState]);

  useEffect(() => {
    let active = true;
    if (workflowId === "new") {
      setActiveWorkflowId(undefined); setName("Untitled workflow"); setDescription(""); setSchemaVersion("1.0"); setNodes([]); setEdges([]); setSelectedNodeId(undefined); setSavedFingerprint(undefined); setSaveState("unsaved"); setLoading(false); setLoadError(undefined); setExecutionHistory([]); setSelectedExecution(undefined); setExecutionSteps([]); setPlan(undefined); setValidation(undefined); setExecutionError(undefined);
      return () => { active = false; };
    }
    if (!activeWorkspace) return;
    setLoading(true); setLoadError(undefined);
    void workflowApi.get(activeWorkspace.id, workflowId).then(workflow => {
      if (!active) return;
      const graph = canonicalToEditor(workflow);
      setActiveWorkflowId(workflow.id); setName(workflow.name); setDescription(workflow.description ?? ""); setSchemaVersion(workflow.schemaVersion); setNodes(graph.nodes); setEdges(graph.edges); setSelectedNodeId(undefined); setSavedFingerprint(workflowFingerprint(workflow)); setSaveState("saved");
      void executionApi.history(activeWorkspace.id, workflow.id).then(async history => {
        if (!active) return;
        setExecutionHistory(history);
        const latest = history[0];
        if (!latest) return;
        const steps = await executionApi.steps(activeWorkspace.id, latest.id);
        if (!active) return;
        setSelectedExecution(latest); setExecutionSteps(steps); setNodes(current => applyExecutionStates(current, steps));
      }).catch(() => { if (active) setExecutionError("Execution history could not be loaded."); });
    }).catch(error => { if (active) setLoadError(error instanceof Error ? error.message : "The workflow could not be loaded"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [workflowId, activeWorkspace?.id, setEdges, setNodes]);

  useEffect(() => {
    let active = true;
    if (!activeWorkspace) { setCredentialReferences([]); return () => { active = false; }; }
    void credentialReferenceApi.list(activeWorkspace.id).then(references => { if (active) setCredentialReferences(references); }).catch(() => { if (active) setCredentialReferences([]); });
    return () => { active = false; };
  }, [activeWorkspace?.id]);

  const addNode = useCallback((type: string) => {
    const offset = nodes.length * 26;
    const node = canonicalNodeToFlowNode(createStructuralNode(type, { x: 160 + (offset % 240), y: 150 + (offset % 180) }));
    setNodes(current => [...current, node]); setSelectedNodeId(node.id); setInspectorOpen(true);
  }, [nodes.length, setNodes]);
  const onConnect = useCallback((connection: Parameters<typeof createEditorEdge>[0]) => setEdges(current => { const edge = createEditorEdge(connection, current, nodes); return edge ? [...current, edge] : current; }), [nodes, setEdges]);
  const updateConfiguration = (key: string, value: unknown) => { if (selectedNodeId) setNodes(current => current.map(node => node.id === selectedNodeId ? updateFlowNodeConfiguration(node, key, value) : node)); };
  const applyTemplate = (templateId: string) => { if (!selectedNodeId) return; setNodes(current => current.map(node => { if (node.id !== selectedNodeId) return node; const next = applyNodeConfigurationTemplate(flowNodeToCanonical(node), templateId); return { ...node, data: { ...node.data, configuration: next.configuration, metadata: next.metadata } }; })); };
  const updateEdge = (key: string, value: unknown) => { if (selectedEdgeId) setEdges(current => current.map(edge => edge.id === selectedEdgeId ? updateFlowEdgeMetadata(edge, key, value) : edge)); };
  const deleteSelectedNode = () => { if (selectedNodeId) { setNodes(current => current.filter(node => node.id !== selectedNodeId)); setEdges(current => current.filter(edge => edge.source !== selectedNodeId && edge.target !== selectedNodeId)); setSelectedNodeId(undefined); } };
  const deleteSelectedEdge = () => { if (selectedEdgeId) { setEdges(current => current.filter(edge => edge.id !== selectedEdgeId)); setSelectedEdgeId(undefined); } };

  const save = async () => {
    if (!draft.name) { setSaveError("A workflow name is required before saving."); setSaveState("failed"); return; }
    const issues = nodes.flatMap(node => configurationIssues(flowNodeToCanonical(node)));
    if (issues.length) { setSaveError(issues.map(issue => issue.message).join(" · ")); setSaveState("failed"); return; }
    setSaveError(undefined); setSaveState("saving");
    if (!activeWorkspace) { setSaveError("Select an authorized workspace before saving."); setSaveState("failed"); return; }
    try {
      const saved = activeWorkflowId ? await workflowApi.update(activeWorkspace.id, activeWorkflowId, draft) : await workflowApi.create(activeWorkspace.id, draft);
      const graph = canonicalToEditor(saved);
      setActiveWorkflowId(saved.id); setName(saved.name); setDescription(saved.description ?? ""); setSchemaVersion(saved.schemaVersion); setNodes(graph.nodes); setEdges(graph.edges); setSavedFingerprint(workflowFingerprint(saved)); setSaveState("saved");
      if (!activeWorkflowId) setLocation(`/workflows/${saved.id}`);
    } catch (error) { setSaveError(error instanceof WorkflowApiError && error.issues.length ? error.issues.join(" · ") : error instanceof Error ? error.message : "Workflow save failed"); setSaveState("failed"); }
  };

  const requirePersistedWorkflow = () => {
    if (activeWorkflowId) return activeWorkflowId;
    setExecutionError("Save this workflow before validating, planning, or starting a dry run."); setExecutionDockOpen(true); return undefined;
  };
  const showExecution = async (executionId: string) => {
    setExecutionState("loading"); setExecutionError(undefined); setExecutionDockOpen(true); setExecutionView("debug");
    if (!activeWorkspace) return;
    try { const [execution, steps] = await Promise.all([executionApi.get(activeWorkspace.id, executionId), executionApi.steps(activeWorkspace.id, executionId)]); setSelectedExecution(execution); setExecutionSteps(steps); setNodes(current => applyExecutionStates(current, steps)); }
    catch (error) { setExecutionError(error instanceof Error ? error.message : "Execution details could not be loaded."); }
    finally { setExecutionState("idle"); }
  };
  const validate = async () => {
    const id = requirePersistedWorkflow(); if (!id) return; setExecutionState("loading"); setExecutionError(undefined); setExecutionDockOpen(true); setExecutionView("plan");
    try { setValidation(await executionApi.validate(activeWorkspace!.id, id)); }
    catch (error) { setExecutionError(error instanceof Error ? error.message : "Workflow validation failed."); }
    finally { setExecutionState("idle"); }
  };
  const planWorkflow = async () => {
    const id = requirePersistedWorkflow(); if (!id) return; setExecutionState("loading"); setExecutionError(undefined); setExecutionDockOpen(true); setExecutionView("plan");
    try { const nextPlan = await executionApi.plan(activeWorkspace!.id, id); setPlan(nextPlan); setValidation(nextPlan.validation); }
    catch (error) { setExecutionError(error instanceof Error ? error.message : "Execution planning failed."); }
    finally { setExecutionState("idle"); }
  };
  const dryRun = async () => {
    const id = requirePersistedWorkflow(); if (!id) return; setExecutionMode("dry-run"); setExecutionState("running"); setExecutionError(undefined); setExecutionDockOpen(true); setExecutionView("debug");
    try { setRuntimeEvents([]); const result = await executionApi.dryRunStream(activeWorkspace!.id, id, {}, event => setRuntimeEvents(current => [...current, event])); setSelectedExecution(result.execution); setExecutionSteps(result.steps); setPlan(result.plan); setValidation(result.plan.validation); setNodes(current => applyExecutionStates(current, result.steps)); setExecutionHistory(current => [result.execution, ...current.filter(item => item.id !== result.execution.id)]); }
    catch (error) { setExecutionError(error instanceof WorkflowApiError && error.issues.length ? error.issues.join(" · ") : error instanceof Error ? error.message : "Dry run failed."); }
    finally { setExecutionState("idle"); }
  };
  const startQueuedRun = async () => {
    const id = requirePersistedWorkflow(); if (!id || !activeWorkspace) return;
    setExecutionMode("live"); setExecutionState("running"); setExecutionError(undefined); setExecutionDockOpen(true); setExecutionView("debug"); setRuntimeEvents([]);
    try { const result = await executionApi.start(activeWorkspace.id, id, {}, crypto.randomUUID()); setSelectedExecution(result.execution); setExecutionSteps([]); setExecutionHistory(current => [result.execution, ...current.filter(item => item.id !== result.execution.id)]); void executionApi.subscribe(activeWorkspace.id, result.execution.id, 0, event => setRuntimeEvents(current => [...current, event]), async execution => { setSelectedExecution(execution); const steps = await executionApi.steps(activeWorkspace.id, execution.id); setExecutionSteps(steps); setNodes(current => applyExecutionStates(current, steps)); setExecutionHistory(current => [execution, ...current.filter(item => item.id !== execution.id)]); setExecutionState("idle"); }); }
    catch (error) { setExecutionError(error instanceof Error ? error.message : "Queued execution could not be started."); setExecutionState("idle"); }
  };
  const cancelQueuedRun = async () => { if (!activeWorkspace || !selectedExecution) return; try { const result = await executionApi.cancel(activeWorkspace.id, selectedExecution.id); setSelectedExecution(result.execution); } catch (error) { setExecutionError(error instanceof Error ? error.message : "Execution cancellation could not be requested."); } };
  const retryQueuedRun = async () => { if (!activeWorkspace || !selectedExecution) return; try { const result = await executionApi.retry(activeWorkspace.id, selectedExecution.id); setSelectedExecution(result.execution); setExecutionSteps([]); setRuntimeEvents([]); setExecutionState("running"); setExecutionHistory(current => [result.execution, ...current.filter(item => item.id !== result.execution.id)]); void executionApi.subscribe(activeWorkspace.id, result.execution.id, 0, event => setRuntimeEvents(current => [...current, event]), async execution => { setSelectedExecution(execution); setExecutionSteps(await executionApi.steps(activeWorkspace.id, execution.id)); setExecutionState("idle"); }); } catch (error) { setExecutionError(error instanceof Error ? error.message : "Execution retry could not be queued."); } };
  const liveRun = async () => {
    const id = requirePersistedWorkflow(); if (!id) return;
    if (!window.confirm("Run this workflow through the workspace-configured provider? This may use your provider account quota and create protected token-usage records.")) return;
    setExecutionMode("live"); setExecutionState("running"); setExecutionError(undefined); setExecutionDockOpen(true); setExecutionView("debug");
    try { setRuntimeEvents([]); const result = await executionApi.liveRunStream(activeWorkspace!.id, id, {}, event => setRuntimeEvents(current => [...current, event])); setSelectedExecution(result.execution); setExecutionSteps(result.steps); setPlan(result.plan); setValidation(result.plan.validation); setNodes(current => applyExecutionStates(current, result.steps)); setExecutionHistory(current => [result.execution, ...current.filter(item => item.id !== result.execution.id)]); }
    catch (error) { setExecutionError(error instanceof WorkflowApiError && error.issues.length ? error.issues.join(" · ") : error instanceof Error ? error.message : "Provider execution failed."); }
    finally { setExecutionState("idle"); }
  };

  if (isLoading) return <div className="builder-loading"><LoaderCircle className="is-spinning" size={22} /> Loading workflow workspace…</div>;
  if (loadError) return <div className="builder-load-error"><CircleAlert size={22} /><div><strong>Unable to load this workflow.</strong><p>{loadError}</p><Link href="/">Return to registry</Link></div></div>;

  return <div className="builder-shell">
    <header className="builder-topbar">
      <Link href="/" className="builder-back"><span className="builder-wordmark"><i>FF</i><span>FlowForge<small>WORKFLOW STUDIO</small></span></span><b /><ArrowLeft size={15} /> Registry</Link>
      <div className="builder-title-fields"><input aria-label="Workflow name" value={name} onChange={event => setName(event.target.value)} placeholder="Workflow name" /><input aria-label="Workflow description" value={description} onChange={event => setDescription(event.target.value)} placeholder="Optional description" /></div>
      <div className="builder-save-group"><div className="builder-run-actions"><button onClick={() => void validate()} disabled={executionState !== "idle"}>Validate</button><button onClick={() => void planWorkflow()} disabled={executionState !== "idle"}><GitBranch size={13} /> Plan</button><button className="builder-dry-run" onClick={() => void dryRun()} disabled={executionState !== "idle"}>{executionState === "running" && executionMode === "dry-run" ? <LoaderCircle className="is-spinning" size={13} /> : <Play size={13} />} Dry Run</button><button className="builder-live-run" onClick={() => void startQueuedRun()} disabled={executionState !== "idle"}>{executionState === "running" && executionMode === "live" ? <LoaderCircle className="is-spinning" size={13} /> : <Play size={13} />} Queue run</button>{selectedExecution && ["pending", "queued", "running", "retrying", "cancelling", "stalled"].includes(selectedExecution.status) && <button className="builder-dry-run" onClick={() => void cancelQueuedRun()}>Cancel</button>}{selectedExecution?.status === "failed" && <button className="builder-dry-run" onClick={() => void retryQueuedRun()}>Retry</button>}</div><button className="builder-save" onClick={() => setTriggersOpen(true)} disabled={!activeWorkflowId || saveState !== "saved"} title={!activeWorkflowId ? "Save the workflow before adding triggers" : "Manage webhook and schedule triggers"}><Radio size={14} /> Triggers</button><span className={`builder-save-state is-${saveState}`}>{saveState === "saving" ? <LoaderCircle className="is-spinning" size={14} /> : saveState === "saved" ? <Check size={14} /> : <CircleDot size={14} />}{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "failed" ? "Save failed" : "Unsaved changes"}</span><button className="builder-save" onClick={() => void save()} disabled={saveState === "saving"}><Save size={15} /> Save</button></div>
    </header>
    {saveError && <div className="builder-error"><CircleAlert size={16} /><span>{saveError}</span><button onClick={() => setSaveError(undefined)} aria-label="Dismiss save error"><X size={14} /></button></div>}
    {isTriggersOpen && activeWorkspace && activeWorkflowId && <WorkflowTriggersPanel workspaceId={activeWorkspace.id} workflowId={activeWorkflowId} onClose={() => setTriggersOpen(false)} />}
    <div className="builder-workspace">
      {isPaletteOpen && <aside className="builder-palette"><div className="builder-panel-header"><div><span>STRUCTURAL TOOLS</span><strong>Node palette</strong></div><button onClick={() => setPaletteOpen(false)} aria-label="Close palette"><ChevronLeft size={16} /></button></div><p className="builder-panel-copy">Supported nodes dry-run locally. Placeholders remain safely non-executing.</p><label className="builder-node-search"><Search size={14} /><input aria-label="Search node palette" value={nodeSearch} onChange={event => setNodeSearch(event.target.value)} placeholder="Search logic, data, flow, network…" /></label><div className="builder-node-catalog">{filteredNodeDefinitions.map(definition => <button className={`builder-palette-node category-${definition.category}`} onClick={() => addNode(definition.type)} key={definition.type}><span>{definition.title}</span><small>{definition.availability === "placeholder" ? "Placeholder" : definition.description}</small><Plus size={15} /></button>)}{filteredNodeDefinitions.length === 0 && <div className="builder-empty-catalog">No matching node type.</div>}</div></aside>}
      <main className="builder-canvas-shell">
        <div className="canvas-ambient" aria-hidden="true"><i /><i /><i /><i /><b /></div>
        {!isPaletteOpen && <button className="builder-float-action palette" onClick={() => setPaletteOpen(true)}><CopyPlus size={15} /> Nodes</button>}
        <button className="builder-float-action fit" onClick={() => flowRef.current?.fitView({ padding: 0.22, duration: 280 })}><Maximize2 size={15} /> Fit view</button>
        <ReactFlowProvider><ReactFlow nodes={nodes} edges={visualEdges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeClick={(_, node) => { setSelectedNodeId(node.id); setSelectedEdgeId(undefined); setInspectorOpen(true); }} onEdgeClick={(event, edge) => { event.stopPropagation(); setSelectedEdgeId(edge.id); setSelectedNodeId(undefined); setInspectorOpen(true); }} onPaneClick={() => { setSelectedNodeId(undefined); setSelectedEdgeId(undefined); }} onInit={instance => { flowRef.current = instance; }} deleteKeyCode={["Backspace", "Delete"]} onNodesDelete={() => setSelectedNodeId(undefined)} onEdgesDelete={() => setSelectedEdgeId(undefined)} fitView className="flowforge-canvas"><Background variant={BackgroundVariant.Dots} gap={22} size={1} color="#c8c7bf" /><Controls showInteractive={false} /></ReactFlow></ReactFlowProvider>
        {nodes.length === 0 && <div className="builder-empty-canvas"><WandSparkles size={25} /><strong>Build your workflow</strong><p>Start with a structural node, then connect your idea.</p><button onClick={() => { setPaletteOpen(true); addNode("trigger.manual"); }}><Plus size={15} /> Add first node</button></div>}
        {isExecutionDockOpen && <section className="execution-dock"><header><div><span>EXECUTION WORKBENCH</span><strong>{executionState === "running" ? `${executionMode === "live" ? "Provider" : "Dry"} run in progress` : selectedExecution ? `Execution ${selectedExecution.status}` : "Validate, plan, and observe"}</strong></div><button onClick={() => setExecutionDockOpen(false)} aria-label="Close execution workbench"><ChevronLeft size={16} /></button></header><nav><button className={executionView === "history" ? "active" : ""} onClick={() => setExecutionView("history")}>History <b>{executionHistory.length}</b></button><button className={executionView === "plan" ? "active" : ""} onClick={() => setExecutionView("plan")}>Plan</button><button className={executionView === "debug" ? "active" : ""} onClick={() => setExecutionView("debug")}>Debug</button></nav>{executionError && <div className="execution-error"><CircleAlert size={14} /><span>{executionError}</span><button onClick={() => setExecutionError(undefined)}><X size={12} /></button></div>}{executionView === "history" && <div className="execution-dock-body">{executionHistory.length ? executionHistory.map(item => <button className={`execution-history-row is-${item.status}`} onClick={() => void showExecution(item.id)} key={item.id}><span><i />{item.status}</span><strong>{new Date(item.createdAt).toLocaleString()}</strong><small>{item.completedAt && item.startedAt ? `${Math.max(0, new Date(item.completedAt).getTime() - new Date(item.startedAt).getTime())} ms` : "Awaiting completion"}</small></button>) : <div className="execution-empty"><TerminalSquare size={18} /><span>No runs yet. Validate your saved graph, then dry-run it safely or use a configured workspace provider.</span></div>}</div>}{executionView === "plan" && <div className="execution-dock-body">{validation && <div className={`execution-validation is-${validation.valid ? "valid" : "invalid"}`}><Check size={14} /><span>{validation.valid ? "Workflow structure is ready for deterministic planning." : `${validation.errors.length} structural issue${validation.errors.length === 1 ? "" : "s"} block execution.`}</span></div>}{plan ? <ol className="execution-plan-list">{plan.orderedSteps.map(step => <li key={step.nodeId}><b>{step.sequence}</b><span>{step.nodeType}</span><small>{step.dependencies.length ? `After ${step.dependencies.join(", ")}` : "Entry step"}</small></li>)}</ol> : <div className="execution-empty"><GitBranch size={18} /><span>Generate a plan to inspect deterministic execution order and dependencies.</span></div>}</div>}{executionView === "debug" && <div className="execution-dock-body">{selectedExecution ? <><div className={`execution-summary is-${selectedExecution.status}`}><span>{selectedExecution.status}</span><strong>{selectedExecution.error?.message ?? (executionMode === "live" ? "Workspace provider execution" : "Safe local dry run")}</strong><small>Workflow schema {selectedExecution.workflowVersion}</small></div><div className="execution-step-list">{executionSteps.map(step => <button onClick={() => { setSelectedNodeId(step.nodeId); setInspectorOpen(true); }} className={`execution-step-row is-${step.status}`} key={step.id}><b>{step.sequence}</b><span>{step.nodeType}<small>{step.nodeId}</small></span><em>{step.status}</em><i>{step.durationMs ?? 0} ms</i>{step.error && <small className="step-error">{step.error.message}</small>}{step.output && <code>{JSON.stringify(step.output)}</code>}</button>)}</div></> : <div className="execution-empty"><TerminalSquare size={18} /><span>Run or choose an execution to inspect safe node-level outputs and errors.</span></div>}</div>}</section>}
        {isExecutionDockOpen && executionView === "debug" && <RuntimeWorkbench events={runtimeEvents} steps={executionSteps} />}
        {!isExecutionDockOpen && <button className="builder-float-action execution" onClick={() => setExecutionDockOpen(true)}><TerminalSquare size={15} /> Runs</button>}
      </main>
      {isInspectorOpen && <aside className="builder-inspector"><div className="builder-panel-header"><div><span>{selectedEdge ? "EDGE INSPECTOR" : "NODE INSPECTOR"}</span><strong>{selectedNode ? selectedNode.data.title : selectedEdge ? "Connection label" : "Select a node or edge"}</strong></div><button onClick={() => setInspectorOpen(false)} aria-label="Close inspector"><PanelRightClose size={16} /></button></div>{selectedNode && selectedDefinition ? <div className="builder-inspector-body"><div className={`builder-node-badge category-${selectedNode.data.category}`}>{selectedNode.data.executionStatus ? `Dry run: ${selectedNode.data.executionStatus}` : selectedDefinition.availability === "placeholder" ? "Editor placeholder" : selectedNode.data.type.startsWith("ai.") ? "Deterministic runtime" : "Structural node"}</div><p>{selectedDefinition.description}</p>{selectedDefinition.templates?.length ? <section className="builder-node-templates"><span>REUSABLE CONFIGURATION</span>{selectedDefinition.templates.map(template => <button key={template.id} onClick={() => applyTemplate(template.id)}><b>{template.label}</b><small>{template.description}</small></button>)}</section> : null}{selectedDefinition.fields.map(field => <label className={`builder-field ${field.control === "checkbox" ? "is-checkbox" : ""}`} key={field.key}>{field.label}{field.required && <em>Required</em>}{field.key === "credentialReferenceId" ? <select aria-label={field.label} value={String(selectedNode.data.configuration[field.key] ?? "")} onChange={event => updateConfiguration(field.key, event.target.value)}><option value="">No credential reference</option>{approvedCredentialReferences.map(reference => <option value={reference.id} key={reference.id}>{reference.label} · {reference.authorizationScheme}</option>)}</select> : field.control === "checkbox" ? <input type="checkbox" checked={selectedNode.data.configuration[field.key] === true} onChange={event => updateConfiguration(field.key, event.target.checked)} /> : field.control === "select" ? <select value={String(selectedNode.data.configuration[field.key] ?? "")} onChange={event => updateConfiguration(field.key, event.target.value)}>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : field.control === "textarea" ? <textarea value={String(selectedNode.data.configuration[field.key] ?? "")} onChange={event => updateConfiguration(field.key, event.target.value)} placeholder={field.placeholder} rows={field.key.includes("Prompt") ? 5 : 3} /> : <input type={field.control === "number" ? "number" : "text"} value={String(selectedNode.data.configuration[field.key] ?? "")} onChange={event => updateConfiguration(field.key, event.target.value)} placeholder={field.placeholder} />}</label>)}{selectedNode.data.type === "integration.http" && <p className="builder-credential-note">Only approved references from this workspace appear here. The deterministic runtime never reads a secret or sends a network request.</p>}{selectedPromptPreview !== undefined && <div className="builder-prompt-preview"><span>PREVIEW · VARIABLES MARKED</span><code>{selectedPromptPreview || "Add a user prompt to preview the rendered structure."}</code><small>Values resolve from immutable runtime variables during a safe dry run.</small></div>}{selectedIssues.map(issue => <span className="builder-field-error" key={issue}><CircleAlert size={13} /> {issue}</span>)}<div className="builder-node-actions"><button onClick={deleteSelectedNode}><Trash2 size={14} /> Delete node</button></div></div> : selectedEdge ? <div className="builder-inspector-body"><div className="builder-node-badge category-logic">Workflow connection</div><p>Use a visible label to clarify the route. Decision and Switch edges also use the branch key during deterministic dry runs.</p><label className="builder-field">Visible edge label<input aria-label="Visible edge label" value={String(selectedEdge.data?.metadata?.label ?? "")} onChange={event => updateEdge("label", event.target.value)} placeholder={String(selectedEdge.data?.metadata?.branch ?? "e.g. Gold customers")} /></label><label className="builder-field">Branch output key<input aria-label="Branch output key" value={String(selectedEdge.data?.metadata?.branch ?? "")} onChange={event => updateEdge("branch", event.target.value)} placeholder="e.g. priority or default" /></label><small className="builder-credential-note">Leave the branch key blank for a normal non-branch connection. Named keys must match the Decision or Switch output declaration.</small><div className="builder-node-actions"><button onClick={deleteSelectedEdge}><Trash2 size={14} /> Delete connection</button></div></div> : <div className="builder-inspector-empty"><ListTree size={20} /><p>Select a canvas node or connection to inspect its configuration.</p></div>}</aside>}
      {!isInspectorOpen && <button className="builder-float-action inspector" onClick={() => setInspectorOpen(true)}><PanelRightOpen size={15} /> Inspector</button>}
    </div>
  </div>;
}

export default function WorkflowEditorPage({ workflowId }: { workflowId: string }) { return <WorkflowEditor workflowId={workflowId} />; }
