import { describe, expect, it } from "vitest";
import { CredentialReferenceService } from "./service";
import type { CredentialReferenceRepository } from "./repository";
import type { WorkspaceCredentialReference } from "./types";

const workspaceId = "workspace-credential";

function memoryRepository(initial: WorkspaceCredentialReference[] = []): CredentialReferenceRepository & { rows: WorkspaceCredentialReference[] } {
  const rows = [...initial];
  return {
    rows,
    list: async space => rows.filter(row => row.workspaceId === space),
    find: async (space, id) => rows.find(row => row.workspaceId === space && row.id === id),
    create: async input => { const now = "2026-08-26T00:00:00.000Z"; const reference: WorkspaceCredentialReference = { ...input, status: "approved", createdAt: now, updatedAt: now }; rows.unshift(reference); return reference; },
    setStatus: async (space, id, status) => { const index = rows.findIndex(row => row.workspaceId === space && row.id === id); if (index < 0) return false; rows[index] = { ...rows[index]!, status, updatedAt: "2026-08-26T00:01:00.000Z" }; return true; },
  };
}

describe("workspace credential references", () => {
  it("creates reference-only approvals and rejects attempted secret storage", async () => {
    const repository = memoryRepository(); const service = new CredentialReferenceService(repository);
    const created = await service.create(workspaceId, 7, { label: "CRM delivery", authorizationScheme: "bearer" });
    expect(created).toMatchObject({ workspaceId, label: "CRM delivery", authorizationScheme: "bearer", status: "approved", createdByUserId: 7 });
    expect(created).not.toHaveProperty("value");
    await expect(service.create(workspaceId, 7, { label: "Unsafe", authorizationScheme: "api_key", secret: "never-store" })).rejects.toMatchObject({ issues: expect.arrayContaining([expect.stringContaining("secret cannot be stored")]) });
  });

  it("validates HTTP references within their workspace and blocks unknown or revoked ids", async () => {
    const approved: WorkspaceCredentialReference = { id: "approved-reference", workspaceId, label: "Approved", authorizationScheme: "oauth2", status: "approved", createdByUserId: 7, createdAt: "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:00:00.000Z" };
    const revoked: WorkspaceCredentialReference = { ...approved, id: "revoked-reference", label: "Revoked", status: "revoked" };
    const service = new CredentialReferenceService(memoryRepository([approved, revoked]));
    const nodes = (id: string) => [{ id: "http", type: "integration.http", category: "integration" as const, position: { x: 0, y: 0 }, configuration: { credentialReferenceId: id } }];
    expect(await service.validateHttpReferences(workspaceId, nodes("approved-reference"))).toEqual([]);
    expect(await service.validateHttpReferences(workspaceId, nodes("missing-reference"))).toEqual([expect.objectContaining({ code: "HTTP_CREDENTIAL_REFERENCE_UNKNOWN", nodeId: "http" })]);
    expect(await service.validateHttpReferences(workspaceId, nodes("revoked-reference"))).toEqual([expect.objectContaining({ code: "HTTP_CREDENTIAL_REFERENCE_REVOKED", nodeId: "http" })]);
    expect(await service.validateHttpReferences("other-workspace", nodes("approved-reference"))).toEqual([expect.objectContaining({ code: "HTTP_CREDENTIAL_REFERENCE_UNKNOWN" })]);
  });
});
