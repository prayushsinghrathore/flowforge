import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { workspaceHeaders } from "@/features/identity/identityApi";

export class WorkflowApiError extends Error { constructor(message: string, public readonly status = 500, public readonly issues: readonly string[] = []) { super(message); } }
async function request<T>(workspaceId: string, path: string, init?: RequestInit): Promise<T> { const response = await fetch(path, { ...init, credentials: "same-origin", headers: { ...workspaceHeaders(workspaceId, Boolean(init?.body)), ...(init?.headers ?? {}) } }); const body = response.status === 204 ? undefined : await response.json().catch(() => undefined); if (!response.ok) throw new WorkflowApiError(body?.error?.message ?? "Workflow request failed", response.status, body?.error?.issues ?? []); return body as T; }
export const workflowApi = {
  list: async (workspaceId: string) => (await request<{ workflows: CanonicalWorkflowDefinition[] }>(workspaceId, "/api/v1/workflows")).workflows,
  get: async (workspaceId: string, id: string) => (await request<{ workflow: CanonicalWorkflowDefinition }>(workspaceId, `/api/v1/workflows/${id}`)).workflow,
  create: async (workspaceId: string, draft: Omit<CanonicalWorkflowDefinition, "id" | "createdAt" | "updatedAt">) => (await request<{ workflow: CanonicalWorkflowDefinition }>(workspaceId, "/api/v1/workflows", { method: "POST", body: JSON.stringify(draft) })).workflow,
  replace: async (workspaceId: string, id: string, draft: Omit<CanonicalWorkflowDefinition, "id" | "createdAt" | "updatedAt">) => (await request<{ workflow: CanonicalWorkflowDefinition }>(workspaceId, `/api/v1/workflows/${id}`, { method: "PUT", body: JSON.stringify(draft) })).workflow,
  update: async (workspaceId: string, id: string, draft: Omit<CanonicalWorkflowDefinition, "id" | "createdAt" | "updatedAt">) => (await request<{ workflow: CanonicalWorkflowDefinition }>(workspaceId, `/api/v1/workflows/${id}`, { method: "PUT", body: JSON.stringify(draft) })).workflow,
  remove: (workspaceId: string, id: string) => request<void>(workspaceId, `/api/v1/workflows/${id}`, { method: "DELETE" }),
};
