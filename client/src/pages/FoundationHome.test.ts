import React, { createElement } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IdentityContext } from "@/contexts/IdentityContext";
import FoundationHome from "./FoundationHome";

const workspace = { id: "workspace-a", name: "Operations Atelier", slug: "operations-atelier", role: "owner" as const, ownerId: 7, createdAt: "2026-08-25T00:00:00.000Z", updatedAt: "2026-08-25T00:00:00.000Z" };
(globalThis as typeof globalThis & { React: typeof React }).React = React;
(globalThis as typeof globalThis & { location: Pick<Location, "pathname" | "search" | "hash"> }).location = { pathname: "/", search: "", hash: "" };

describe("authenticated workshop shell", () => {
  it("renders real workspace selection, room creation, logout, and the current Phase 4 operations milestone from server-backed context", () => {
    const value = { user: { id: 7, name: "Ada Lovelace", email: "ada@example.com", status: "active" as const, createdAt: "2026-08-25T00:00:00.000Z", updatedAt: "2026-08-25T00:00:00.000Z" }, workspaces: [workspace], activeWorkspace: workspace, loading: false, login: async () => undefined, register: async () => undefined, logout: async () => undefined, selectWorkspace: () => undefined, createWorkspace: async () => undefined, refresh: async () => undefined };
    const markup = renderToStaticMarkup(createElement(IdentityContext.Provider, { value }, createElement(FoundationHome)));
    expect(markup).toContain("Operations Atelier"); expect(markup).toContain("Ada Lovelace"); expect(markup).toContain("Room"); expect(markup).toContain("Join room"); expect(markup).toContain("Sign out"); expect(markup).toContain("Collaboration &amp; operations"); expect(markup).toContain("Workspace verified"); expect(markup).toContain("Operational pulse"); expect(markup).toContain("In-product notifications");
  });

  it("keeps the authenticated workspace controls in a responsive top-bar contract at the narrow breakpoint", () => {
    const css = readFileSync(resolve(process.cwd(), "client/src/index.css"), "utf8");
    expect(css).toContain("@media (max-width: 620px) { .forge-topbar { min-height: 64px; flex-wrap: wrap;");
    expect(css).toContain(".forge-topbar-identity { width: 100%; justify-content: space-between; gap: 6px; }");
    expect(css).toContain(".workspace-switcher { min-width: 0; flex: 1; }");
    expect(css).toContain(".workspace-switcher select { max-width: 100%; }");
  });

  it("keeps the premium visual system constrained to the existing canvas and accessibility contracts", () => {
    const css = readFileSync(resolve(process.cwd(), "client/src/index.css"), "utf8");
    expect(css).toContain(".canvas-ambient");
    expect(css).toContain(".flowforge-edge-active .react-flow__edge-path");
    expect(css).toContain(".workflow-node-sheen");
    expect(css).toContain(".workflow-node-card.execution-running");
    expect(css).toContain(".forge-registry-stats");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("keeps the authenticated workflow editor usable through its tablet and narrow canvas transitions", () => {
    const css = readFileSync(resolve(process.cwd(), "client/src/index.css"), "utf8");
    expect(css).toContain("@media (max-width: 1080px) { .builder-topbar { grid-template-columns: 130px 1fr auto;");
    expect(css).toContain(".builder-workspace { grid-template-columns: 216px minmax(0, 1fr); }");
    expect(css).toContain(".builder-inspector { position: absolute; top: 72px; right: 0; bottom: 0; width: 270px;");
    expect(css).toContain("@media (max-width: 760px) { .builder-topbar { grid-template-columns: 1fr auto;");
    expect(css).toContain(".builder-workspace { grid-template-columns: 1fr; height: calc(100vh - 117px); }");
  });

  it("keeps the live Phase 4B operations panels and notification center responsive without inventing data", () => {
    const css = readFileSync(resolve(process.cwd(), "client/src/operations.css"), "utf8");
    expect(css).toContain(".operations-workbench");
    expect(css).toContain(".operations-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));");
    expect(css).toContain(".operations-onboarding { display: grid;");
    expect(css).toContain(".notification-panel");
    expect(css).toContain("@media (max-width: 620px) { .notification-panel { position: fixed;");
    expect(css).toContain(".operations-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }");
    const enhancements = readFileSync(resolve(process.cwd(), "client/src/operations-enhancements.css"), "utf8");
    expect(enhancements).toContain(".operations-trend-panel");
    expect(enhancements).toContain(".operations-history");
    expect(enhancements).toContain(".operations-trend-chart { height: 210px;");
  });
});
