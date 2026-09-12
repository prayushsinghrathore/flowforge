import { identityApi, type SafeUser, type Workspace } from "@/features/identity/identityApi";
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";

type IdentityState = { user?: SafeUser; workspaces: Workspace[]; activeWorkspace?: Workspace; loading: boolean; error?: string };
type IdentityContextValue = IdentityState & { login: (email: string, password: string, mfaCode?: string) => Promise<void>; register: (name: string, email: string, password: string) => Promise<void>; logout: () => Promise<void>; selectWorkspace: (id: string) => void; createWorkspace: (name: string) => Promise<void>; refresh: () => Promise<void>; };
export const IdentityContext = createContext<IdentityContextValue | undefined>(undefined);
const workspacePreferenceKey = "flowforge.active-workspace";

function chooseWorkspace(workspaces: Workspace[]) { const preferred = localStorage.getItem(workspacePreferenceKey); return workspaces.find(workspace => workspace.id === preferred) ?? workspaces[0]; }

export function IdentityProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<IdentityState>({ workspaces: [], loading: true });
  const hydrate = useCallback(async () => { setState(current => ({ ...current, loading: true, error: undefined })); try { const result = await identityApi.me(); const activeWorkspace = chooseWorkspace(result.workspaces); setState({ user: result.user, workspaces: result.workspaces, activeWorkspace, loading: false }); } catch (error) { const status = (error as { status?: number }).status; setState({ workspaces: [], loading: false, ...(status === 401 ? {} : { error: error instanceof Error ? error.message : "Identity could not be loaded" }) }); } }, []);
  useEffect(() => { void hydrate(); }, [hydrate]);
  const selectWorkspace = useCallback((id: string) => setState(current => { const activeWorkspace = current.workspaces.find(workspace => workspace.id === id); if (activeWorkspace) localStorage.setItem(workspacePreferenceKey, activeWorkspace.id); return { ...current, activeWorkspace }; }), []);
  const login = useCallback(async (email: string, password: string, mfaCode?: string) => { const result = await identityApi.login({ email, password, ...(mfaCode ? { mfaCode } : {}) }); const activeWorkspace = chooseWorkspace(result.workspaces); if (activeWorkspace) localStorage.setItem(workspacePreferenceKey, activeWorkspace.id); setState({ user: result.user, workspaces: result.workspaces, activeWorkspace, loading: false }); }, []);
  const register = useCallback(async (name: string, email: string, password: string) => { const result = await identityApi.register({ name, email, password }); localStorage.setItem(workspacePreferenceKey, result.workspace.id); setState({ user: result.user, workspaces: result.workspaces, activeWorkspace: result.workspace, loading: false }); }, []);
  const logout = useCallback(async () => { await identityApi.logout(); localStorage.removeItem(workspacePreferenceKey); setState({ workspaces: [], loading: false }); }, []);
  const createWorkspace = useCallback(async (name: string) => { const { workspace } = await identityApi.createWorkspace(name); setState(current => ({ ...current, workspaces: [workspace, ...current.workspaces], activeWorkspace: workspace })); localStorage.setItem(workspacePreferenceKey, workspace.id); }, []);
  const value = useMemo(() => ({ ...state, login, register, logout, selectWorkspace, createWorkspace, refresh: hydrate }), [state, login, register, logout, selectWorkspace, createWorkspace, hydrate]);
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}
export function useIdentity() { const value = useContext(IdentityContext); if (!value) throw new Error("useIdentity must be used within IdentityProvider"); return value; }
