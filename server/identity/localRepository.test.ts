import { afterEach, describe, expect, it, vi } from "vitest";
import { identityRepository } from "./repository";
import { IdentityService } from "./service";

describe("local development identity storage", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("serves member and invitation administration from the same local workspace store", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "");
    const service = new IdentityService(identityRepository);
    const owner = await service.register({ name: "Local Owner", email: `owner-${crypto.randomUUID()}@example.test`, password: "local-development-password" });
    const invitation = await service.createInvitation(owner.user.id, owner.workspace.id, { email: `member-${crypto.randomUUID()}@example.test`, role: "editor" });

    expect(await service.listMembers(owner.user.id, owner.workspace.id)).toHaveLength(1);
    expect(await service.listInvitations(owner.user.id, owner.workspace.id)).toMatchObject([{ id: invitation.invitation.id, status: "pending", role: "editor" }]);

    const member = await service.register({ name: "Local Member", email: invitation.invitation.email, password: "local-development-password" });
    await service.acceptInvitation(member.user.id, invitation.token);

    expect(await service.listMembers(owner.user.id, owner.workspace.id)).toHaveLength(2);
    expect(await service.listInvitations(owner.user.id, owner.workspace.id)).toMatchObject([{ id: invitation.invitation.id, status: "accepted" }]);
  });
});
