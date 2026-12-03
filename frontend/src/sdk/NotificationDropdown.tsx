import { BellOff, Check, CheckCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNotifications } from './NotificationContext';
import { NotificationTypeIcon } from './NotificationTypeIcon';
import { formatRelativeTime } from './utils';

type FilterTab = 'all' | 'unread';

export function NotificationDropdown() {
  const {
    notifications,
    unreadCount,
    isLoading,
    connectionStatus,
    removingIds,
    updatedIds,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAll,
  } = useNotifications();

  const [filter, setFilter] = useState<FilterTab>('all');

  const visibleNotifications =
    filter === 'unread'
      ? notifications.filter((item) => !item.isRead)
      : notifications;

  return (
    <section
      className="pw-dropdown"
      role="dialog"
      aria-label="Notifications"
      data-testid="notification-dropdown"
    >
      <header className="pw-dropdown-header">
        <div className="pw-dropdown-title-group">
          <h2 className="pw-dropdown-title">Notifications</h2>
          <span className="pw-dropdown-count">{unreadCount} unread</span>
        </div>

        <div className="pw-header-actions">
          <button
            type="button"
            className="pw-mark-all-btn"
            onClick={() => void markAllAsRead()}
            disabled={unreadCount === 0}
          >
            <CheckCheck size={14} />
            <span>Mark all read</span>
          </button>

          {notifications.length > 0 && (
            <button
              type="button"
              className="pw-clear-all-btn"
              onClick={() => void clearAll()}
              aria-label="Clear all notifications"
            >
              Clear
            </button>
          )}
        </div>
      </header>

      <div className="pw-tabs" role="tablist" aria-label="Notification filter">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={`pw-tab ${filter === 'all' ? 'pw-tab--active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'unread'}
          className={`pw-tab ${filter === 'unread' ? 'pw-tab--active' : ''}`}
          onClick={() => setFilter('unread')}
        >
          Unread ({unreadCount})
        </button>
      </div>

      <div className="pw-list">
        {isLoading && notifications.length === 0 ? (
          <div className="pw-empty">Loading notifications...</div>
        ) : visibleNotifications.length === 0 ? (
          <div className="pw-empty">
            <div className="pw-empty-icon">
              <BellOff size={20} />
            </div>
            <div>
              {filter === 'unread'
                ? "You're all caught up! No unread notifications."
                : 'No notifications yet.'}
            </div>
          </div>
        ) : (
          visibleNotifications.map((item) => {
            const isRemoving = removingIds.has(item.id);
            const isUpdated = updatedIds.has(item.id);
            return (
              <article
                key={item.id}
                className={[
                  'pw-item',
                  item.isRead ? '' : 'pw-item--unread',
                  isRemoving ? 'pw-item--exiting' : '',
                  isUpdated ? 'pw-item--updated' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-testid={`notification-item-${item.id}`}
              >
                <NotificationTypeIcon type={item.type} />

                <div className="pw-item-body">
                  <div className="pw-item-top">
                    <h3 className="pw-item-title">{item.title}</h3>
                    <time className="pw-item-time" dateTime={item.createdAt}>
                      {formatRelativeTime(item.createdAt)}
                    </time>
                  </div>
                  <p className="pw-item-message">{item.message}</p>
                </div>

                <div className="pw-item-actions">
                  {!item.isRead && (
                    <button
                      type="button"
                      className="pw-read-btn"
                      title="Mark as read"
                      aria-label={`Mark "${item.title}" as read`}
                      onClick={() => void markAsRead(item.id)}
                    >
                      <Check size={14} strokeWidth={2.5} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="pw-delete-btn"
                    title="Delete notification"
                    aria-label={`Delete "${item.title}"`}
                    onClick={() => void deleteNotification(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      <footer className="pw-dropdown-footer">
        <span>Real-time stream: {connectionStatus}</span>
        <span>SSE · Multi-tab sync</span>
      </footer>
    </section>
  );
}
