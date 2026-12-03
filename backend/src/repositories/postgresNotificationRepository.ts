import type { QueryExecutor } from '../db/pool.js';
import type {
  ClearNotificationsResult,
  CreateNotificationInput,
  DeleteNotificationResult,
  ListNotificationsResult,
  MarkAllReadResult,
  Notification,
  NotificationType,
  UpdateNotificationInput,
} from '../domain/notification.js';
import type {
  ListNotificationsOptions,
  MarkReadResult,
  NotificationRepository,
  UpdateNotificationResult,
} from './notificationRepository.js';

interface NotificationRow {
  id: string;
  seq: string | number;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  metadata: Record<string, unknown> | null;
  is_read: boolean;
  read_at: Date | string | null;
  created_at: Date | string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    seq: Number(row.seq),
    userId: row.user_id,
    title: row.title,
    message: row.message,
    type: row.type,
    metadata: row.metadata ?? {},
    isRead: Boolean(row.is_read),
    readAt: row.read_at ? toIsoString(row.read_at) : null,
    createdAt: toIsoString(row.created_at),
  };
}

export class PostgresNotificationRepository implements NotificationRepository {
  constructor(private readonly db: QueryExecutor) {}

  async create(input: CreateNotificationInput): Promise<Notification> {
    const metadataJson = JSON.stringify(input.metadata ?? {});
    const result = await this.db.query<NotificationRow>(
      `INSERT INTO notifications (user_id, title, message, type, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, seq, user_id, title, message, type, metadata, is_read, read_at, created_at`,
      [input.userId, input.title, input.message, input.type, metadataJson],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to insert notification: no row returned');
    }
    return mapRow(row);
  }

  async update(
    id: string,
    userId: string,
    input: UpdateNotificationInput,
  ): Promise<UpdateNotificationResult | null> {
    const setClauses: string[] = [];
    const params: unknown[] = [];

    if (input.title !== undefined) {
      params.push(input.title);
      setClauses.push(`title = $${params.length}`);
    }
    if (input.message !== undefined) {
      params.push(input.message);
      setClauses.push(`message = $${params.length}`);
    }
    if (input.type !== undefined) {
      params.push(input.type);
      setClauses.push(`type = $${params.length}`);
    }
    if (input.metadata !== undefined) {
      params.push(JSON.stringify(input.metadata));
      setClauses.push(`metadata = $${params.length}::jsonb`);
    }

    if (setClauses.length === 0) {
      return null;
    }

    params.push(id, userId);
    const idParam = `$${params.length - 1}`;
    const userParam = `$${params.length}`;

    const updated = await this.db.query<NotificationRow>(
      `UPDATE notifications
       SET ${setClauses.join(', ')}
       WHERE id = ${idParam} AND user_id = ${userParam}
       RETURNING id, seq, user_id, title, message, type, metadata, is_read, read_at, created_at`,
      params,
    );

    const row = updated.rows[0];
    if (!row) {
      return null;
    }

    const unreadCount = await this.getUnreadCount(userId);
    return {
      notification: mapRow(row),
      unreadCount,
    };
  }

  async listByUser(options: ListNotificationsOptions): Promise<ListNotificationsResult> {
    const { userId, limit, offset, unreadOnly = false } = options;

    const filterClause = unreadOnly ? 'AND is_read = FALSE' : '';

    const [itemsResult, unreadCount, totalResult] = await Promise.all([
      this.db.query<NotificationRow>(
        `SELECT id, seq, user_id, title, message, type, metadata, is_read, read_at, created_at
         FROM notifications
         WHERE user_id = $1 ${filterClause}
         ORDER BY seq DESC
         LIMIT $2 OFFSET $3`,
        [userId, limit, offset],
      ),
      this.getUnreadCount(userId),
      this.db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM notifications
         WHERE user_id = $1 ${filterClause}`,
        [userId],
      ),
    ]);

    return {
      notifications: itemsResult.rows.map(mapRow),
      unreadCount,
      totalCount: Number(totalResult.rows[0]?.count ?? 0),
    };
  }

  async listSinceSeq(userId: string, afterSeq: number, limit = 50): Promise<Notification[]> {
    const result = await this.db.query<NotificationRow>(
      `SELECT id, seq, user_id, title, message, type, metadata, is_read, read_at, created_at
       FROM notifications
       WHERE user_id = $1 AND seq > $2
       ORDER BY seq ASC
       LIMIT $3`,
      [userId, afterSeq, limit],
    );

    return result.rows.map(mapRow);
  }

  async getUnreadCount(userId: string): Promise<number> {
    const result = await this.db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM notifications
       WHERE user_id = $1 AND is_read = FALSE`,
      [userId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async markAsRead(id: string, userId: string): Promise<MarkReadResult | null> {
    const updated = await this.db.query<NotificationRow>(
      `UPDATE notifications
       SET is_read = TRUE,
           read_at = COALESCE(read_at, NOW())
       WHERE id = $1 AND user_id = $2
       RETURNING id, seq, user_id, title, message, type, metadata, is_read, read_at, created_at`,
      [id, userId],
    );

    const row = updated.rows[0];
    if (!row) {
      return null;
    }

    const unreadCount = await this.getUnreadCount(userId);
    return {
      notification: mapRow(row),
      unreadCount,
    };
  }

  async markAllAsRead(userId: string): Promise<MarkAllReadResult> {
    const updated = await this.db.query<{ id: string }>(
      `UPDATE notifications
       SET is_read = TRUE,
           read_at = NOW()
       WHERE user_id = $1 AND is_read = FALSE
       RETURNING id`,
      [userId],
    );

    return {
      updatedCount: updated.rowCount ?? updated.rows.length,
      unreadCount: 0,
    };
  }

  async deleteById(id: string, userId: string): Promise<DeleteNotificationResult | null> {
    const deleted = await this.db.query<{ id: string }>(
      `DELETE FROM notifications
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, userId],
    );

    if (!deleted.rows[0]) {
      return null;
    }

    const unreadCount = await this.getUnreadCount(userId);
    return {
      id,
      unreadCount,
    };
  }

  async deleteAllByUser(userId: string): Promise<ClearNotificationsResult> {
    const deleted = await this.db.query<{ id: string }>(
      `DELETE FROM notifications
       WHERE user_id = $1
       RETURNING id`,
      [userId],
    );

    return {
      deletedCount: deleted.rowCount ?? deleted.rows.length,
      unreadCount: 0,
    };
  }

  async ping(): Promise<boolean> {
    await this.db.query('SELECT 1');
    return true;
  }
}
