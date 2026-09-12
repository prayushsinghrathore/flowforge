import {
  Activity,
  ArrowUpRight,
  Braces,
  CheckCircle2,
  CircleDot,
  Database,
  GitBranch,
  Hexagon,
  LockKeyhole,
  Orbit,
  Route,
  ShieldCheck,
  Sparkles,
  Waypoints,
  LogOut,
  Plus,
  UsersRound,
  X,
} from "lucide-react";
import { NotificationCenter } from "@/components/NotificationCenter";
import { WorkspaceOperations } from "@/components/WorkspaceOperations";
import { WorkflowLedger } from "@/components/WorkflowLedger";
import { WorkspaceAdministration } from "@/components/WorkspaceAdministration";
import { InvitationAcceptance } from "@/components/InvitationAcceptance";
import { useIdentity } from "@/contexts/IdentityContext";
import { useState } from "react";

const foundationModules = [
  { icon: Braces, label: "Canonical contracts", detail: "Domain-owned workflow types", accent: "violet", target: "#contracts" },
  { icon: Route, label: "Versioned API", detail: "Validated workflow CRUD", accent: "orange", target: "#workflow-registry" },
  { icon: Database, label: "Workflow persistence", detail: "Drizzle record + migration", accent: "lime", target: "#workflow-registry" },
  { icon: ShieldCheck, label: "Safety boundaries", detail: "Secrets and AI stay outside graphs", accent: "turquoise", target: "#boundaries" },
];

const phaseMap = [
  ["00", "Foundation", "complete"],
  ["01", "Persistence", "complete"],
  ["02", "Visual builder", "complete"],
  ["03", "Execution planning", "complete"],
  ["04", "Collaboration & operations", "active"],
];

export default function FoundationHome() {
  const { user, workspaces, activeWorkspace, selectWorkspace, createWorkspace, logout, refresh } = useIdentity();
  const [isCreatingWorkspace, setCreatingWorkspace] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceError, setWorkspaceError] = useState<string>();
  const [creating, setCreating] = useState(false);
  const create = async (event: React.FormEvent) => { event.preventDefault(); setCreating(true); setWorkspaceError(undefined); try { await createWorkspace(workspaceName); setWorkspaceName(""); setCreatingWorkspace(false); } catch (error) { setWorkspaceError(error instanceof Error ? error.message : "Workspace creation failed"); } finally { setCreating(false); } };
  return (
    <div className="forge-shell">
      <aside className="forge-sidebar forge-sidebar-premium">
        <div className="forge-brand">
          <div className="forge-brand-mark"><Hexagon size={18} strokeWidth={2.4} /></div>
          <div><p>FlowForge</p><span>IDENTITY LAYER</span></div>
        </div>
        <nav aria-label="FlowForge foundation navigation" className="forge-nav">
          <a className="forge-nav-item is-active" href="#foundation"><Orbit size={17} /> Foundation</a>
          <a className="forge-nav-item" href="#contracts"><Braces size={17} /> Contracts</a>
          <a className="forge-nav-item" href="#boundaries"><LockKeyhole size={17} /> Boundaries</a>
          <a className="forge-nav-item" href="#phase-map"><GitBranch size={17} /> Phase map</a>
          <a className="forge-nav-item" href="#workspace-administration"><UsersRound size={17} /> Collaboration</a>
          <a className="forge-nav-item" href="#operations"><Activity size={17} /> Operations</a>
        </nav>
        <div className="forge-sidebar-note"><span className="forge-pulse" /><p><strong>Workspace verified</strong>Workflow access follows server-confirmed membership.</p></div>
      </aside>

      <main className="forge-main" id="foundation">
        <header className="forge-topbar forge-topbar-premium">
          <div className="forge-breadcrumb"><span>Workspace</span><i /> <strong>{activeWorkspace?.name}</strong></div>
          <div className="forge-topbar-identity"><label className="workspace-switcher"><span>ROOM</span><select value={activeWorkspace?.id ?? ""} onChange={event => selectWorkspace(event.target.value)}>{workspaces.map(workspace => <option value={workspace.id} key={workspace.id}>{workspace.name} · {workspace.role}</option>)}</select></label><button className="forge-add-workspace" onClick={() => setCreatingWorkspace(true)}><Plus size={14} /> Room</button><InvitationAcceptance onAccepted={refresh} /><NotificationCenter /><button className="forge-user-button" onClick={() => void logout()} title="Sign out"><span>{user?.name?.slice(0, 1).toUpperCase()}</span><small>{user?.name}</small><LogOut size={14} /></button></div>
        </header>
        <section className="forge-hero">
          <div className="forge-hero-copy">
            <p className="forge-eyebrow"><Sparkles size={14} /> THE LIVING DIGITAL WORKSHOP</p>
            <h1>Shape the workflow<br /><em>before</em> it runs.</h1>
            <p className="forge-lede">Your current room is a real tenant boundary. Draw, save, validate, and dry-run workflows without letting workspace state become a front-end trust assumption.</p>
            <div className="forge-hero-meta"><span><CircleDot size={15} /> Visual builder</span><span><Waypoints size={15} /> Canonical definition</span><span><LockKeyhole size={15} /> Workspace access</span></div>
          </div>
          <div className="forge-core-scene" aria-label="Abstract FlowForge workflow core">
            <div className="forge-scene-grid" /><div className="forge-orbit forge-orbit-one" /><div className="forge-orbit forge-orbit-two" />
            <div className="forge-core"><span>FF</span></div>
            <div className="forge-orb forge-orb-orange" /><div className="forge-orb forge-orb-violet" /><div className="forge-orb forge-orb-lime" /><div className="forge-orb forge-orb-turquoise" />
            <p>workflow<br />core</p>
          </div>
        </section>
        <section className="forge-section" id="contracts">
          <div className="forge-section-heading"><div><p className="forge-eyebrow">SYSTEM MATERIALS</p><h2>Workshop modules</h2></div><span>Identity-aware workspace</span></div>
          <div className="forge-module-grid">
            {foundationModules.map(({ icon: Icon, label, detail, accent, target }) => (
              <a href={target} className={`forge-module forge-accent-${accent}`} key={label}>
                <div className="forge-module-icon"><Icon size={19} /></div><div><h3>{label}</h3><p>{detail}</p></div><ArrowUpRight size={16} className="forge-module-arrow" />
              </a>
            ))}
          </div>
        </section>
        <section className="forge-bottom-grid">
          <article className="forge-boundary-card" id="boundaries">
            <div className="forge-section-heading"><div><p className="forge-eyebrow">GUARDRAILS</p><h2>Designing for safe extension</h2></div></div>
            <div className="forge-boundary-list"><p><span className="forge-dot forge-dot-orange" />Editor state is not the workflow domain model.</p><p><span className="forge-dot forge-dot-violet" />AI output must pass validation and human approval.</p><p><span className="forge-dot forge-dot-lime" />Secrets never live inside workflow definitions.</p></div>
          </article>
          <article className="forge-phase-card" id="phase-map">
            <div className="forge-section-heading"><div><p className="forge-eyebrow">ROADMAP</p><h2>Phase boundary</h2></div></div>
            <div className="forge-phase-list">{phaseMap.map(([number, label, state]) => <div className={`forge-phase ${state}`} key={number}><span>{number}</span><strong>{label}</strong><i /></div>)}</div>
          </article>
        </section>
        <WorkspaceOperations />
        <div id="workflow-registry"><WorkflowLedger /></div>
        <div id="workspace-administration"><WorkspaceAdministration /></div>
      </main>
      {isCreatingWorkspace && <div className="workspace-veil" role="dialog" aria-modal="true" aria-label="Create workspace"><form className="workspace-creator" onSubmit={create}><button type="button" className="workspace-close" onClick={() => setCreatingWorkspace(false)} aria-label="Close workspace creation"><X size={16} /></button><p>NEW ROOM</p><h2>Name a workspace.</h2><span>Creating a room also creates an owner membership for you. The server confirms that relationship before any workflow is shown.</span><input value={workspaceName} onChange={event => setWorkspaceName(event.target.value)} placeholder="e.g. Operations Atelier" minLength={2} maxLength={160} autoFocus required />{workspaceError && <em>{workspaceError}</em>}<button disabled={creating}>{creating ? "Creating room…" : "Create owned workspace"}</button></form></div>}
    </div>
  );
}
