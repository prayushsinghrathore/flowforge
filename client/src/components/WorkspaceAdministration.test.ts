import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IdentityContext } from "@/contexts/IdentityContext";
import { WorkspaceAdministration } from "./WorkspaceAdministration";

const viewerWorkspace = { id: "workspace-viewer", name: "Viewer Studio", slug: "viewer-studio", role: "viewer" as const, ownerId: 3, timezone: "UTC", executionDefaults: "{}", themePreference: "system" as const, createdAt: "2026-08-25T00:00:00.000Z", updatedAt: "2026-08-25T00:00:00.000Z" };
(globalThis as typeof globalThis & { React: typeof React }).React = React;

describe("workspace administration authorization state", () => {
  it("renders an explicit collaboration denial for a viewer rather than hiding the management surface", () => {
    const value = { user: { id: 8, name: "Viewer", email: "viewer@example.com", status: "active" as const, createdAt: "2026-08-25T00:00:00.000Z", updatedAt: "2026-08-25T00:00:00.000Z" }, workspaces: [viewerWorkspace], activeWorkspace: viewerWorkspace, loading: false, login: async () => undefined, register: async () => undefined, logout: async () => undefined, selectWorkspace: () => undefined, createWorkspace: async () => undefined, refresh: async () => undefined };
    const markup = renderToStaticMarkup(createElement(IdentityContext.Provider, { value }, createElement(WorkspaceAdministration)));
    expect(markup).toContain("Workspace administration"); expect(markup).toContain("viewer"); expect(markup).toContain("restricted to administrators and owners");
  });
});
