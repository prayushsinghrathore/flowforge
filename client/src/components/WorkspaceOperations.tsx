import { Activity, BarChart3, CheckCircle2, ClipboardList, Download, LoaderCircle, Search, ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Link } from "wouter";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { useIdentity } from "@/contexts/IdentityContext";
import { operationsApi, type AuditEvent, type Onboarding, type OperationsDashboard, type SearchResult } from "@/features/operations/operationsApi";

function time(value: string) { return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
function label(action: string) { return action.split(".").join(" ").replace(/(^|\s)\S/g, character => character.toUpperCase()); }

function ActivityRows({ events }: { events: readonly AuditEvent[] }) { return <div className="operations-activity-list">{events.length === 0 ? <p className="operations-empty">Operational activity will appear after authenticated workspace actions occur.</p> : events.map(event => <article key={event.id}><span className="operations-activity-dot" /><div><strong>{label(event.action)}</strong><p>{event.actor?.name ?? "Workspace action"} · {event.resourceType}</p></div><time dateTime={event.createdAt}>{time(event.createdAt)}</time></article>)}</div>; }

const trendConfig = { succeeded: { label: "Succeeded", color: "#90aa61" }, failed: { label: "Failed", color: "#c9785d" }, active: { label: "Active", color: "#7b61d6" } } satisfies ChartConfig;

function ExecutionTrendChart({ dashboard }: { dashboard?: OperationsDashboard }) {
  const trend = dashboard?.executionTrend ?? [];
  const hasData = trend.some(point => point.total > 0);
  return <article className="operations-trend-panel"><header><div><p className="forge-eyebrow"><BarChart3 size={13} /> EXECUTION TREND</p><h3>Fourteen-day dry-run signal</h3></div><span>{dashboard?.lastExecutionAt ? `Latest ${time(dashboard.lastExecutionAt)}` : "No runs yet"}</span></header>{hasData ? <ChartContainer config={trendConfig} className="operations-trend-chart"><BarChart data={Array.from(trend)} margin={{ top: 12, right: 4, left: -22, bottom: 0 }}><CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" /><YAxis allowDecimals={false} tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent indicator="dot" />} /><Bar dataKey="succeeded" stackId="runs" fill="var(--color-succeeded)" radius={[3, 3, 0, 0]} /><Bar dataKey="failed" stackId="runs" fill="var(--color-failed)" radius={[3, 3, 0, 0]} /><Bar dataKey="active" stackId="runs" fill="var(--color-active)" radius={[3, 3, 0, 0]} /></BarChart></ChartContainer> : <p className="operations-empty">Trend charts activate from real safe dry-runs in this workspace. No sample run data is shown.</p>}</article>;
}

function HistoryPanel({ workspaceId, canViewAudit }: { workspaceId: string; canViewAudit: boolean }) {
  const [kind, setKind] = useState<"activity" | "audit">("activity");
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string>();
  const load = useCallback(async (next?: string) => { setLoading(true); setError(undefined); try { const page = await operationsApi.history(workspaceId, kind, next); setEvents(current => next ? [...current, ...page.items] : page.items); setCursor(page.nextCursor); } catch (cause) { setError(cause instanceof Error ? cause.message : "History could not be loaded"); } finally { setLoading(false); } }, [kind, workspaceId]);
  useEffect(() => { setEvents([]); setCursor(undefined); void load(); }, [load]);
  const exportCsv = async () => { setExporting(true); setError(undefined); try { const blob = await operationsApi.exportHistory(workspaceId, kind); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `flowforge-${kind}-history.csv`; anchor.click(); URL.revokeObjectURL(url); } catch (cause) { setError(cause instanceof Error ? cause.message : "History export could not be created"); } finally { setExporting(false); } };
  return <section className="operations-history" aria-labelledby="operations-history-heading"><header><div><p className="forge-eyebrow"><ClipboardList size={13} /> HISTORY</p><h3 id="operations-history-heading">Cursor history</h3></div><div className="operations-history-actions"><button type="button" className={kind === "activity" ? "is-active" : ""} onClick={() => setKind("activity")}>Activity</button>{canViewAudit && <button type="button" className={kind === "audit" ? "is-active" : ""} onClick={() => setKind("audit")}>Audit</button>}<button type="button" onClick={() => void exportCsv()} disabled={exporting}><Download size={13} /> {exporting ? "Preparing…" : "CSV"}</button></div></header>{error && <p className="operations-error">{error}</p>}<ActivityRows events={events} />{cursor && <button type="button" className="operations-load-more" onClick={() => void load(cursor)} disabled={loading}>{loading ? <LoaderCircle size={13} className="is-spinning" /> : null} Load older records</button>}</section>;
}

function OnboardingChecklist({ workspaceId }: { workspaceId: string }) {
  const [state, setState] = useState<Onboarding>();
  const [error, setError] = useState<string>();
  const load = useCallback(async () => { try { setError(undefined); setState((await operationsApi.onboarding(workspaceId)).onboarding); } catch (cause) { setError(cause instanceof Error ? cause.message : "Readiness could not be loaded"); } }, [workspaceId]);
  useEffect(() => { void load(); }, [load]);
  const dismiss = async () => { try { await operationsApi.dismissOnboarding(workspaceId); setState(current => current ? { ...current, dismissedAt: new Date().toISOString() } : current); } catch (cause) { setError(cause instanceof Error ? cause.message : "Checklist could not be dismissed"); } };
  if (state?.dismissedAt) return null;
  return <section className="operations-onboarding" aria-labelledby="operations-readiness-heading"><div><p className="forge-eyebrow"><CheckCircle2 size={14} /> READINESS</p><h2 id="operations-readiness-heading">Workshop readiness</h2><span>{state?.isReady ? "This workspace has completed its core operational setup." : "Progress is calculated from live workspace facts, not a demo checklist."}</span></div><div className="operations-checklist">{state ? state.steps.map(step => <p className={step.complete ? "is-complete" : ""} key={step.id}><i>{step.complete ? "✓" : ""}</i>{step.label}</p>) : <p className="operations-empty"><LoaderCircle size={14} className="is-spinning" /> Loading readiness…</p>}</div><button type="button" onClick={() => void dismiss()} title="Dismiss readiness checklist"><X size={14} /> Dismiss</button>{error && <em>{error}</em>}</section>;
}

export function WorkspaceOperations() {
  const { activeWorkspace } = useIdentity();
  const [dashboard, setDashboard] = useState<OperationsDashboard>();
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const canViewAudit = activeWorkspace?.role === "owner" || activeWorkspace?.role === "admin";
  const load = useCallback(async () => { if (!activeWorkspace) return; setLoading(true); setError(undefined); try { const [dashboardResult, auditResult] = await Promise.all([operationsApi.dashboard(activeWorkspace.id), canViewAudit ? operationsApi.audit(activeWorkspace.id, 6) : Promise.resolve(undefined)]); setDashboard(dashboardResult.dashboard); setAudit(auditResult?.events ?? []); } catch (cause) { setError(cause instanceof Error ? cause.message : "Operations data could not be loaded"); } finally { setLoading(false); } }, [activeWorkspace?.id, canViewAudit]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!activeWorkspace || query.trim().length < 2) { setResults([]); return; } const timer = window.setTimeout(() => { void operationsApi.search(activeWorkspace.id, query.trim()).then(result => setResults(result.results)).catch(() => setResults([])); }, 240); return () => window.clearTimeout(timer); }, [activeWorkspace?.id, query]);
  if (!activeWorkspace) return null;
  return <section className="operations-workbench" id="operations" aria-labelledby="operations-heading"><div className="forge-section-heading"><div><p className="forge-eyebrow"><Activity size={14} /> ENTERPRISE OPERATIONS</p><h2 id="operations-heading">Operational pulse</h2></div><button type="button" className="forge-refresh" onClick={() => void load()} disabled={loading}><LoaderCircle size={14} className={loading ? "is-spinning" : ""} /> Refresh live data</button></div>{error ? <p className="operations-error">{error}</p> : <><div className="operations-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search workflows, members, or real activity" aria-label="Search this workspace" />{results.length > 0 && <div className="operations-search-results">{results.map(result => result.actionPath?.startsWith("/workflows/") ? <Link href={result.actionPath} key={`${result.type}-${result.id}`}><b>{result.type}</b><strong>{result.title}</strong><span>{result.subtitle}</span></Link> : <div key={`${result.type}-${result.id}`}><b>{result.type}</b><strong>{result.title}</strong><span>{result.subtitle}</span></div>)}</div>}</div><div className="operations-metrics" aria-label="Live workspace metrics"><article><span>WORKFLOWS</span><strong>{dashboard?.workflowCount ?? "—"}</strong></article><article><span>MEMBERS</span><strong>{dashboard?.memberCount ?? "—"}</strong></article><article><span>DRY-RUNS</span><strong>{dashboard?.executionCount ?? "—"}</strong></article><article><span>SUCCESS RATE</span><strong>{dashboard?.successRate === null || dashboard?.successRate === undefined ? "—" : `${dashboard.successRate}%`}</strong></article></div><ExecutionTrendChart dashboard={dashboard} /><OnboardingChecklist workspaceId={activeWorkspace.id} /><div className="operations-grid"><article className="operations-panel"><header><div><p className="forge-eyebrow"><Activity size={13} /> ACTIVITY</p><h3>Workspace activity</h3></div><span>All members</span></header><ActivityRows events={dashboard?.recentActivity ?? []} /></article><article className="operations-panel operations-governance"><header><div><p className="forge-eyebrow"><ShieldCheck size={13} /> GOVERNANCE</p><h3>Audit register</h3></div><span>{canViewAudit ? "Owner · Admin" : "Restricted"}</span></header>{canViewAudit ? <ActivityRows events={audit} /> : <p className="operations-empty"><ClipboardList size={17} /> Audit records are available to workspace owners and administrators. Shared activity remains visible alongside the live metrics.</p>}</article></div><HistoryPanel workspaceId={activeWorkspace.id} canViewAudit={canViewAudit} /></>}</section>;
}
