import { NotFoundError } from '../domain/errors.js';
import type {
  ClearNotificationsResult,
  CreateNotificationInput,
  DeleteNotificationResult,
  ListNotificationsResult,
  MarkAllReadResult,
  Notification,
  UpdateNotificationInput,
} from '../domain/notification.js';
import type {
  ListNotificationsOptions,
  MarkReadResult,
  NotificationRepository,
  UpdateNotificationResult,
} from '../repositories/notificationRepository.js';
import type { NotificationBroadcaster } from './sseBroker.js';

export interface CreateAndDispatchResult {
  notification: Notification;
  deliveredConnections: number;
}

export class NotificationService {
  constructor(
    private readonly repository: NotificationRepository,
    private readonly broadcaster: NotificationBroadcaster,
  ) {}

  public async createAndDispatch(
    input: CreateNotificationInput,
  ): Promise<CreateAndDispatchResult> {
    const notification = await this.repository.create(input);
    const deliveredConnections = this.broadcaster.publishToUser(
      notification.userId,
      'notification',
      notification,
      notification.seq,
    );

    return {
      notification,
      deliveredConnections,
    };
  }

  public async updateNotification(
    id: string,
    userId: string,
    input: UpdateNotificationInput,
  ): Promise<UpdateNotificationResult> {
    const result = await this.repository.update(id, userId, input);
    if (!result) {
      throw new NotFoundError(`Notification "${id}" not found for user "${userId}"`);
    }

    this.broadcaster.publishToUser(userId, 'notification:updated', result);
    return result;
  }

  public async listForUser(
    options: ListNotificationsOptions,
  ): Promise<ListNotificationsResult> {
    return this.repository.listByUser(options);
  }

  public async getMissedSince(
    userId: string,
    afterSeq: number,
  ): Promise<Notification[]> {
    if (!Number.isFinite(afterSeq) || afterSeq < 0) {
      return [];
    }
    return this.repository.listSinceSeq(userId, afterSeq);
  }

  public async markAsRead(id: string, userId: string): Promise<MarkReadResult> {
    const result = await this.repository.markAsRead(id, userId);
    if (!result) {
      throw new NotFoundError(`Notification "${id}" not found for user "${userId}"`);
    }

    this.broadcaster.publishToUser(userId, 'notification:read', {
      id: result.notification.id,
      userId,
      readAt: result.notification.readAt ?? new Date().toISOString(),
      unreadCount: result.unreadCount,
    });

    return result;
  }

  public async markAllAsRead(userId: string): Promise<MarkAllReadResult> {
    const result = await this.repository.markAllAsRead(userId);

    this.broadcaster.publishToUser(userId, 'notification:read_all', {
      userId,
      updatedCount: result.updatedCount,
      unreadCount: result.unreadCount,
    });

    return result;
  }

  public async deleteNotification(
    id: string,
    userId: string,
  ): Promise<DeleteNotificationResult> {
    const result = await this.repository.deleteById(id, userId);
    if (!result) {
      throw new NotFoundError(`Notification "${id}" not found for user "${userId}"`);
    }

    this.broadcaster.publishToUser(userId, 'notification:deleted', {
      id: result.id,
      userId,
      unreadCount: result.unreadCount,
    });

    return result;
  }

  public async clearAll(userId: string): Promise<ClearNotificationsResult> {
    const result = await this.repository.deleteAllByUser(userId);

    this.broadcaster.publishToUser(userId, 'notification:cleared', {
      userId,
      deletedCount: result.deletedCount,
      unreadCount: result.unreadCount,
    });

    return result;
  }
}
