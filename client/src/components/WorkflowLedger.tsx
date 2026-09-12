import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { Database, RefreshCw, Waypoints } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useIdentity } from "@/contexts/IdentityContext";
import { workflowApi } from "@/features/workflow-editor/workflowApi";

type WorkflowLedgerState = "loading" | "ready" | "error";

export function WorkflowLedger() {
  const { activeWorkspace } = useIdentity();
  const [workflows, setWorkflows] = useState<CanonicalWorkflowDefinition[]>([]);
  const [state, setState] = useState<WorkflowLedgerState>("loading");
  const nodeCount = workflows.reduce((total, workflow) => total + workflow.nodes.length, 0);
  const edgeCount = workflows.reduce((total, workflow) => total + workflow.edges.length, 0);

  const load = useCallback(async () => {
    setState("loading");
    try {
      if (!activeWorkspace) throw new Error("No authorized workspace is selected");
      setWorkflows(await workflowApi.list(activeWorkspace.id));
      setState("ready");
    } catch {
      setState("error");
    }
  }, [activeWorkspace?.id]);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="forge-ledger" aria-labelledby="workflow-registry-heading">
      <div className="forge-section-heading">
        <div><p className="forge-eyebrow"><Database size={14} /> {activeWorkspace?.slug ?? "WORKSPACE"}</p><h2 id="workflow-registry-heading">Workflow registry</h2></div>
        <div className="forge-ledger-actions"><Link className="forge-new-workflow" href="/workflows/new"><Waypoints size={14} /> New workflow</Link><button className="forge-refresh" onClick={() => void load()} disabled={state === "loading"}><RefreshCw size={14} className={state === "loading" ? "is-spinning" : ""} /> Refresh</button></div>
      </div>
      <div className="forge-registry-stats" aria-label="Workspace workflow summary"><div><b>{workflows.length}</b><span>workflows</span></div><div><b>{nodeCount}</b><span>structural nodes</span></div><div><b>{edgeCount}</b><span>connections</span></div></div>

      {state === "error" ? (
        <p className="forge-ledger-message is-error">The registry could not be reached. The workshop shell remains available; check the managed database connection before creating workflow records.</p>
      ) : state === "loading" ? (
        <div className="forge-ledger-skeleton" aria-label="Loading workflow registry"><i /><i /><i /></div>
      ) : workflows.length === 0 ? (
        <div className="forge-empty-ledger"><Waypoints size={22} /><div><strong>Registry ready for its first canonical workflow.</strong><p>Open a new workflow to begin mapping it on the visual canvas.</p></div></div>
      ) : (
        <div className="forge-ledger-list" aria-live="polite">
          {workflows.map(workflow => <Link className="forge-ledger-row" href={`/workflows/${workflow.id}`} key={workflow.id}><span className="forge-ledger-orbit" /><div><strong>{workflow.name}</strong><p>{workflow.nodes.length} nodes · {workflow.edges.length} edges · schema {workflow.schemaVersion}</p></div><time dateTime={workflow.updatedAt}>{new Date(workflow.updatedAt).toLocaleDateString()}</time></Link>)}
        </div>
      )}
    </section>
  );
}
