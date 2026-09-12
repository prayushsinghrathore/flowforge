import type { Response } from "express";
import type { NotificationStreamEvent } from "./types";

export interface NotificationStreamPublisher {
  publish(event: NotificationStreamEvent): void;
}

type StreamClient = Readonly<{ workspaceId: string; userId: number; response: Response }>;

function key(workspaceId: string, userId: number) { return `${workspaceId}:${userId}`; }

export class NotificationStream implements NotificationStreamPublisher {
  private readonly clients = new Map<string, Set<StreamClient>>();

  subscribe(workspaceId: string, userId: number, response: Response) {
    const client: StreamClient = { workspaceId, userId, response };
    const clientKey = key(workspaceId, userId);
    const connected = this.clients.get(clientKey) ?? new Set<StreamClient>();
    connected.add(client);
    this.clients.set(clientKey, connected);
    response.write(`event: ready\ndata: {"workspaceId":"${workspaceId}"}\n\n`);
    return () => {
      const current = this.clients.get(clientKey);
      current?.delete(client);
      if (!current?.size) this.clients.delete(clientKey);
    };
  }

  publish(event: NotificationStreamEvent) {
    const clients = this.clients.get(key(event.workspaceId, event.userId));
    if (!clients?.size) return;
    const payload = `event: notification\ndata: ${JSON.stringify(event.notification)}\n\n`;
    clients.forEach(client => client.response.write(payload));
  }
}

export const notificationStream = new NotificationStream();
