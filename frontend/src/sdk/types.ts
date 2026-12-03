export type NotificationType = 'info' | 'success' | 'warning' | 'error';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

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

export interface ListNotificationsResponse {
  notifications: Notification[];
  unreadCount: number;
  totalCount: number;
}

export interface MarkReadResponse {
  notification: Notification;
  unreadCount: number;
}

export interface MarkAllReadResponse {
  updatedCount: number;
  unreadCount: number;
}

export interface UpdateNotificationResponse {
  notification: Notification;
  unreadCount: number;
}

export interface DeleteNotificationResponse {
  id: string;
  unreadCount: number;
}

export interface ClearNotificationsResponse {
  deletedCount: number;
  unreadCount: number;
}

export interface SSENotificationUpdatedEvent {
  notification: Notification;
  unreadCount: number;
}

export interface SSENotificationReadEvent {
  id: string;
  userId: string;
  readAt: string;
  unreadCount: number;
}

export interface SSENotificationReadAllEvent {
  userId: string;
  updatedCount: number;
  unreadCount: number;
}

export interface SSENotificationDeletedEvent {
  id: string;
  userId: string;
  unreadCount: number;
}

export interface SSENotificationClearedEvent {
  userId: string;
  deletedCount: number;
  unreadCount: number;
}

export interface ToastItem {
  toastId: string;
  notification: Notification;
  exiting: boolean;
}

export interface StreamEventLog {
  id: string;
  event: string;
  timestamp: string;
  summary: string;
}

export interface NotificationProviderProps {
  userId: string;
  apiBaseUrl?: string;
  toastDurationMs?: number;
  maxToasts?: number;
  maxNotifications?: number;
  children: React.ReactNode;
}
