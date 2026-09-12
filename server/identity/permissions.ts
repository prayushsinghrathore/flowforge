import type { WorkspacePermission, WorkspaceRole } from "./types";

const grants: Readonly<Record<WorkspaceRole, readonly WorkspacePermission[]>> = {
  owner: ["workflow:read", "workflow:write", "execution:read", "execution:run", "members:manage", "workspace:manage", "ownership:transfer"],
  admin: ["workflow:read", "workflow:write", "execution:read", "execution:run", "members:manage"],
  editor: ["workflow:read", "workflow:write", "execution:read", "execution:run"],
  viewer: ["workflow:read", "execution:read"],
};

export function roleHasPermission(role: WorkspaceRole, permission: WorkspacePermission) { return grants[role].includes(permission); }

export function roleCanManageTarget(actor: WorkspaceRole, target: WorkspaceRole) {
  if (actor === "owner") return target !== "owner";
  return actor === "admin" && target !== "owner";
}
