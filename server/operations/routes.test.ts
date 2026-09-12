import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import { describe, expect, it } from "vitest";
import { identityApiErrorHandler } from "../identity/errorHandler";
import { operationsApiErrorHandler, createOperationsRouter } from "./routes";
import { OperationsService } from "./service";

function createApp() {
  const calls: string[] = [];
  const service = {
    listAudit: async () => ({ events: [{ id: "audit-a" }], page: { limit: 24, offset: 0 } }),
    listActivity: async () => ({ activity: [{ id: "activity-a" }], page: { limit: 24, offset: 0 } }),
    history: async () => ({ items: [{ id: "history-a" }], nextCursor: "cursor-a" }),
    exportHistory: async () => "\"id\"\r\n\"history-a\"\r\n",
    search: async () => ({ results: [{ id: "workflow-a", type: "workflow" }], query: "on" }),
    dashboard: async () => ({ workflowCount: 1 }),
    onboarding: async () => ({ isReady: false, steps: [] }),
    dismissOnboarding: async () => { calls.push("dismiss-onboarding"); },
    listNotifications: async () => ({ notifications: [], unreadCount: 0, page: { limit: 24, offset: 0 } }),
    notificationPreferences: async () => ({ inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true }),
    updateNotificationPreferences: async () => ({ inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true }),
    markAllNotificationsRead: async () => ({ updated: 0 }),
    markNotificationRead: async () => { calls.push("read-notification"); },
    dismissNotification: async () => { calls.push("dismiss-notification"); },
  } as unknown as OperationsService;
  const app = express();
  app.use(express.json());
  app.use("/api/v1/operations", createOperationsRouter(service, { guards: [(request, _response, next) => { const role = request.get("x-test-role") as "owner" | "admin" | "editor" | "viewer" | undefined; request.identity = { user: { id: 1 } } as never; request.activeWorkspace = { id: "workspace-a", name: "Test", slug: "test", ownerId: 1, role: role ?? "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }] }));
  app.use(operationsApiErrorHandler);
  app.use(identityApiErrorHandler);
  return { app, calls };
}

async function request(app: Express, method: string, path: string, role = "owner") {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "x-test-role": role } });
    const contentType = response.headers.get("content-type") ?? "";
    return { status: response.status, body: response.status === 204 ? undefined : contentType.includes("application/json") ? await response.json() : await response.text(), contentType };
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

describe("Phase 4B operations API", () => {
  it("permits members to view activity, search, dashboard, and onboarding while reserving audit governance for owner and admin", async () => {
    const { app } = createApp();
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/activity", "viewer")).status).toBe(200);
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/search?q=on", "viewer")).status).toBe(200);
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/dashboard", "viewer")).status).toBe(200);
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/onboarding", "viewer")).status).toBe(200);
    expect((await request(app, "GET", "/api/v1/operations/notifications/preferences", "viewer")).status).toBe(200);
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/activity/history", "viewer")).status).toBe(200);
    expect(await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/audit", "viewer")).toMatchObject({ status: 403, body: { error: { code: "WORKSPACE_PERMISSION_DENIED" } } });
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/audit/history", "viewer")).status).toBe(403);
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/audit", "admin")).status).toBe(200);
    expect(await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/activity/export", "viewer")).toMatchObject({ status: 200, contentType: expect.stringContaining("text/csv"), body: expect.stringContaining("history-a") });
    expect((await request(app, "GET", "/api/v1/operations/workspaces/workspace-a/audit/export", "admin")).status).toBe(200);
  });

  it("rejects foreign workspace identifiers and scopes notification mutation calls to the authenticated active workspace", async () => {
    const { app, calls } = createApp();
    expect(await request(app, "GET", "/api/v1/operations/workspaces/workspace-b/activity")).toMatchObject({ status: 403, body: { error: { code: "WORKSPACE_FORBIDDEN" } } });
    expect((await request(app, "POST", "/api/v1/operations/notifications/notification-a/read", "viewer")).status).toBe(204);
    expect((await request(app, "DELETE", "/api/v1/operations/notifications/notification-a", "viewer")).status).toBe(204);
    expect(calls).toEqual(["read-notification", "dismiss-notification"]);
  });
});
