import { workspaceHeaders } from "@/features/identity/identityApi";

export type CredentialReference = Readonly<{ id: string; workspaceId: string; label: string; authorizationScheme: "none" | "bearer" | "basic" | "api_key" | "custom_header" | "oauth2"; status: "approved" | "revoked"; createdByUserId: number; createdAt: string; updatedAt: string }>;
async function request<T>(workspaceId: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", headers: workspaceHeaders(workspaceId, Boolean(init?.body)), ...init });
  const body = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(body?.error?.message ?? "Credential reference request failed");
  return body as T;
}
export const credentialReferenceApi = {
  list: async (workspaceId: string) => (await request<{ references: CredentialReference[] }>(workspaceId, `/api/v1/workspaces/${workspaceId}/references`)).references,
  create: async (workspaceId: string, input: { label: string; authorizationScheme: CredentialReference["authorizationScheme"] }) => (await request<{ reference: CredentialReference }>(workspaceId, `/api/v1/workspaces/${workspaceId}/references`, { method: "POST", body: JSON.stringify(input) })).reference,
  revoke: (workspaceId: string, id: string) => request<void>(workspaceId, `/api/v1/workspaces/${workspaceId}/references/${id}`, { method: "DELETE" }),
};
