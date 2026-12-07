import { workspaceHeaders } from "@/features/identity/identityApi";

export type WorkflowTrigger = Readonly<{ id: string; workspaceId: string; workflowId: string; type: "webhook" | "schedule"; name: string; schedule?: string; enabled: boolean; nextRunAt?: string; createdAt: string; updatedAt: string }>;
async function request<T>(workspaceId: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", headers: workspaceHeaders(workspaceId, Boolean(init?.body)), ...init });
  const body = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(body?.error?.message ?? "Workflow trigger request failed");
  return body as T;
}
export const workflowTriggerApi = {
  list: async (workspaceId: string, workflowId: string) => (await request<{ triggers: WorkflowTrigger[] }>(workspaceId, `/api/v1/workflows/${workflowId}/triggers`)).triggers,
  create: (workspaceId: string, workflowId: string, input: { type: WorkflowTrigger["type"]; name: string; schedule?: string }) => request<{ trigger: WorkflowTrigger; secret?: string }>(workspaceId, `/api/v1/workflows/${workflowId}/triggers`, { method: "POST", body: JSON.stringify(input) }),
  update: async (workspaceId: string, id: string, patch: { enabled: boolean }) => (await request<{ trigger: WorkflowTrigger }>(workspaceId, `/api/v1/triggers/${id}`, { method: "PATCH", body: JSON.stringify(patch) })).trigger,
  remove: (workspaceId: string, id: string) => request<void>(workspaceId, `/api/v1/triggers/${id}`, { method: "DELETE" }),
};
