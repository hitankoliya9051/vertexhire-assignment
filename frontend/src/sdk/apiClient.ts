import type {
  ClearNotificationsResponse,
  DeleteNotificationResponse,
  ListNotificationsResponse,
  MarkAllReadResponse,
  MarkReadResponse,
  Notification,
  NotificationType,
  UpdateNotificationResponse,
} from './types';

export interface TriggerNotificationPayload {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  metadata?: Record<string, unknown>;
}

export interface UpdateNotificationPayload {
  userId: string;
  title?: string;
  message?: string;
  type?: NotificationType;
  metadata?: Record<string, unknown>;
}

export interface TriggerNotificationResponse {
  notification: Notification;
  deliveredConnections: number;
}

export class NotificationApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'NotificationApiError';
    this.status = status;
    this.code = code;
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!response.ok) {
    const errObj = data.error as { message?: string; code?: string } | undefined;
    throw new NotificationApiError(
      response.status,
      errObj?.message ?? `Request failed with status ${response.status}`,
      errObj?.code,
    );
  }

  return data as T;
}

export class NotificationApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
  }

  public getStreamUrl(userId: string, lastEventId?: number): string {
    const params = new URLSearchParams({ userId });
    if (lastEventId !== undefined && lastEventId > 0) {
      params.set('lastEventId', String(lastEventId));
    }
    return `${this.baseUrl}/notifications/stream?${params.toString()}`;
  }

  public async listNotifications(
    userId: string,
    limit = 30,
    offset = 0,
  ): Promise<ListNotificationsResponse> {
    const params = new URLSearchParams({
      userId,
      limit: String(limit),
      offset: String(offset),
    });

    const response = await fetch(`${this.baseUrl}/notifications?${params.toString()}`);
    return parseJsonResponse<ListNotificationsResponse>(response);
  }

  public async markAsRead(id: string, userId: string): Promise<MarkReadResponse> {
    const response = await fetch(`${this.baseUrl}/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return parseJsonResponse<MarkReadResponse>(response);
  }

  public async markAllAsRead(userId: string): Promise<MarkAllReadResponse> {
    const response = await fetch(`${this.baseUrl}/notifications/read-all`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return parseJsonResponse<MarkAllReadResponse>(response);
  }

  public async triggerNotification(
    payload: TriggerNotificationPayload,
    apiKey: string,
  ): Promise<TriggerNotificationResponse> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey.trim().length > 0) {
      headers['X-API-Key'] = apiKey.trim();
    }

    const response = await fetch(`${this.baseUrl}/notify`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    return parseJsonResponse<TriggerNotificationResponse>(response);
  }

  public async updateNotification(
    id: string,
    payload: UpdateNotificationPayload,
    apiKey: string,
  ): Promise<UpdateNotificationResponse> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey.trim().length > 0) {
      headers['X-API-Key'] = apiKey.trim();
    }

    const response = await fetch(`${this.baseUrl}/notifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    return parseJsonResponse<UpdateNotificationResponse>(response);
  }

  public async deleteNotification(id: string, userId: string): Promise<DeleteNotificationResponse> {
    const params = new URLSearchParams({ userId });
    const response = await fetch(
      `${this.baseUrl}/notifications/${encodeURIComponent(id)}?${params.toString()}`,
      { method: 'DELETE' },
    );
    return parseJsonResponse<DeleteNotificationResponse>(response);
  }

  public async clearAllNotifications(userId: string): Promise<ClearNotificationsResponse> {
    const params = new URLSearchParams({ userId });
    const response = await fetch(`${this.baseUrl}/notifications?${params.toString()}`, {
      method: 'DELETE',
    });
    return parseJsonResponse<ClearNotificationsResponse>(response);
  }
}
