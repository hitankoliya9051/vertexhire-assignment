import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import type { SSEEventName } from '../domain/notification.js';

export interface NotificationBroadcaster {
  publishToUser(
    userId: string,
    event: SSEEventName,
    payload: unknown,
    eventId?: string | number,
  ): number;
}

export interface SSEClient {
  id: string;
  userId: string;
  res: Response;
  connectedAt: string;
  heartbeatTimer: NodeJS.Timeout;
}

export interface SSEBrokerOptions {
  heartbeatMs?: number;
  maxConnectionsPerUser?: number;
}

export interface SSEStats {
  activeUsers: number;
  activeConnections: number;
}

export class SSEBroker implements NotificationBroadcaster {
  private readonly clientsByUser = new Map<string, Map<string, SSEClient>>();
  private readonly heartbeatMs: number;
  private readonly maxConnectionsPerUser: number;

  constructor(options: SSEBrokerOptions = {}) {
    this.heartbeatMs = options.heartbeatMs ?? 25_000;
    this.maxConnectionsPerUser = options.maxConnectionsPerUser ?? 20;
  }

  public registerClient(userId: string, res: Response): SSEClient {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let userClients = this.clientsByUser.get(userId);
    if (!userClients) {
      userClients = new Map<string, SSEClient>();
      this.clientsByUser.set(userId, userClients);
    }

    // Evict oldest connection if a user exceeds the per-user cap (protects against tab/socket leaks)
    if (userClients.size >= this.maxConnectionsPerUser) {
      const oldest = userClients.values().next().value;
      if (oldest) {
        this.unregisterClient(oldest);
        oldest.res.end();
      }
    }

    const clientId = randomUUID();
    const connectedAt = new Date().toISOString();

    const heartbeatTimer = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        this.unregisterClient(client);
        return;
      }
      try {
        res.write(': heartbeat\n\n');
      } catch {
        this.unregisterClient(client);
      }
    }, this.heartbeatMs);
    heartbeatTimer.unref?.();

    const client: SSEClient = {
      id: clientId,
      userId,
      res,
      connectedAt,
      heartbeatTimer,
    };

    userClients.set(clientId, client);

    this.writeEvent(client, 'connected', {
      userId,
      connectionId: clientId,
      connectedAt,
    });

    return client;
  }

  public unregisterClient(client: SSEClient): void {
    clearInterval(client.heartbeatTimer);
    const userClients = this.clientsByUser.get(client.userId);
    if (!userClients) return;

    userClients.delete(client.id);
    if (userClients.size === 0) {
      this.clientsByUser.delete(client.userId);
    }
  }

  public publishToUser(
    userId: string,
    event: SSEEventName,
    payload: unknown,
    eventId?: string | number,
  ): number {
    const userClients = this.clientsByUser.get(userId);
    if (!userClients || userClients.size === 0) {
      return 0;
    }

    let delivered = 0;
    for (const client of userClients.values()) {
      if (this.writeEvent(client, event, payload, eventId)) {
        delivered++;
      }
    }
    return delivered;
  }

  public writeEvent(
    client: SSEClient,
    event: SSEEventName,
    payload: unknown,
    eventId?: string | number,
  ): boolean {
    if (client.res.writableEnded || client.res.destroyed) {
      this.unregisterClient(client);
      return false;
    }

    const lines: string[] = [];
    if (eventId !== undefined) {
      lines.push(`id: ${eventId}`);
    }
    lines.push(`event: ${event}`);
    lines.push(`data: ${JSON.stringify(payload)}`);
    lines.push('', '');

    try {
      client.res.write(lines.join('\n'));
      return true;
    } catch {
      this.unregisterClient(client);
      return false;
    }
  }

  public getUserConnectionCount(userId: string): number {
    return this.clientsByUser.get(userId)?.size ?? 0;
  }

  public getStats(): SSEStats {
    let activeConnections = 0;
    for (const userClients of this.clientsByUser.values()) {
      activeConnections += userClients.size;
    }
    return {
      activeUsers: this.clientsByUser.size,
      activeConnections,
    };
  }

  public closeAll(): void {
    for (const userClients of this.clientsByUser.values()) {
      for (const client of userClients.values()) {
        clearInterval(client.heartbeatTimer);
        if (!client.res.writableEnded) {
          client.res.end();
        }
      }
    }
    this.clientsByUser.clear();
  }
}
