import { describe, expect, it } from "vitest";
import { NotificationStream } from "./notificationStream";

describe("notification stream", () => {
  it("delivers a notification only to the matching authenticated workspace and user connection", () => {
    const stream = new NotificationStream();
    const first: string[] = []; const second: string[] = []; const foreign: string[] = [];
    const unsubscribeFirst = stream.subscribe("workspace-a", 1, { write: value => { first.push(value); } } as never);
    stream.subscribe("workspace-a", 2, { write: value => { second.push(value); } } as never);
    stream.subscribe("workspace-b", 1, { write: value => { foreign.push(value); } } as never);
    stream.publish({ workspaceId: "workspace-a", userId: 1, notification: { id: "notice-a", workspaceId: "workspace-a", type: "execution-failed", title: "Needs attention", metadata: {}, createdAt: "2026-08-25T12:00:00.000Z" } });
    expect(first.at(-1)).toContain("notice-a");
    expect(second.join("")).not.toContain("notice-a");
    expect(foreign.join("")).not.toContain("notice-a");
    unsubscribeFirst();
    stream.publish({ workspaceId: "workspace-a", userId: 1, notification: { id: "notice-b", workspaceId: "workspace-a", type: "execution-failed", title: "Still attention", metadata: {}, createdAt: "2026-08-25T12:01:00.000Z" } });
    expect(first.join("")).not.toContain("notice-b");
  });
});
