import { afterEach, describe, expect, it, vi } from "vitest";
import { credentialReferenceRepository } from "./repository";

describe("local development credential-reference storage", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("supports workspace-scoped reference metadata without storing secret values", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "");
    const workspaceId = crypto.randomUUID();
    const reference = await credentialReferenceRepository.create({ id: crypto.randomUUID(), workspaceId, label: "Local CRM reference", authorizationScheme: "bearer", createdByUserId: 4 });

    expect(reference).toMatchObject({ workspaceId, label: "Local CRM reference", authorizationScheme: "bearer", status: "approved" });
    expect(await credentialReferenceRepository.list(workspaceId)).toEqual([reference]);
    expect(await credentialReferenceRepository.find(crypto.randomUUID(), reference.id)).toBeUndefined();
    expect(await credentialReferenceRepository.setStatus(workspaceId, reference.id, "revoked")).toBe(true);
    expect(await credentialReferenceRepository.list(workspaceId)).toMatchObject([{ id: reference.id, status: "revoked" }]);
  });
});
