export const NOTIFICATION_TYPES = ['info', 'success', 'warning', 'error'] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface Notification {
  id: string;
  seq: number;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface CreateNotificationInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  metadata?: Record<string, unknown>;
}

export interface UpdateNotificationInput {
  title?: string;
  message?: string;
  type?: NotificationType;
  metadata?: Record<string, unknown>;
}

export interface ListNotificationsResult {
  notifications: Notification[];
  unreadCount: number;
  totalCount: number;
}

export interface MarkAllReadResult {
  updatedCount: number;
  unreadCount: number;
}

export interface DeleteNotificationResult {
  id: string;
  unreadCount: number;
}

export interface ClearNotificationsResult {
  deletedCount: number;
  unreadCount: number;
}

export type SSEEventName =
  | 'connected'
  | 'notification'
  | 'notification:updated'
  | 'notification:read'
  | 'notification:read_all'
  | 'notification:deleted'
  | 'notification:cleared';

export interface SSEConnectedPayload {
  userId: string;
  connectionId: string;
  connectedAt: string;
}

export interface SSENotificationUpdatedPayload {
  notification: Notification;
  unreadCount: number;
}

export interface SSENotificationReadPayload {
  id: string;
  userId: string;
  readAt: string;
  unreadCount: number;
}

export interface SSENotificationReadAllPayload {
  userId: string;
  updatedCount: number;
  unreadCount: number;
}

export interface SSENotificationDeletedPayload {
  id: string;
  userId: string;
  unreadCount: number;
}

export interface SSENotificationClearedPayload {
  userId: string;
  deletedCount: number;
  unreadCount: number;
}
