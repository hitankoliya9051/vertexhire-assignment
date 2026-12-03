import type {
  ClearNotificationsResult,
  CreateNotificationInput,
  DeleteNotificationResult,
  ListNotificationsResult,
  MarkAllReadResult,
  Notification,
  UpdateNotificationInput,
} from '../domain/notification.js';

export interface ListNotificationsOptions {
  userId: string;
  limit: number;
  offset: number;
  unreadOnly?: boolean;
}

export interface MarkReadResult {
  notification: Notification;
  unreadCount: number;
}

export interface UpdateNotificationResult {
  notification: Notification;
  unreadCount: number;
}

export interface NotificationRepository {
  create(input: CreateNotificationInput): Promise<Notification>;
  update(
    id: string,
    userId: string,
    input: UpdateNotificationInput,
  ): Promise<UpdateNotificationResult | null>;
  listByUser(options: ListNotificationsOptions): Promise<ListNotificationsResult>;
  listSinceSeq(userId: string, afterSeq: number, limit?: number): Promise<Notification[]>;
  getUnreadCount(userId: string): Promise<number>;
  markAsRead(id: string, userId: string): Promise<MarkReadResult | null>;
  markAllAsRead(userId: string): Promise<MarkAllReadResult>;
  deleteById(id: string, userId: string): Promise<DeleteNotificationResult | null>;
  deleteAllByUser(userId: string): Promise<ClearNotificationsResult>;
  ping(): Promise<boolean>;
}
