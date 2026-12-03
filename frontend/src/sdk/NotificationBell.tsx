import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNotifications } from './NotificationContext';
import { NotificationDropdown } from './NotificationDropdown';

export interface NotificationBellProps {
  className?: string;
}

export function NotificationBell({ className }: NotificationBellProps) {
  const { unreadCount, connectionStatus, ringKey } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className={`pw-root ${className ?? ''}`}>
      <button
        type="button"
        className="pw-bell-btn"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        data-testid="notification-bell-button"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <Bell
          key={ringKey}
          size={20}
          className={ringKey > 0 ? 'pw-bell-icon-ring' : undefined}
        />

        {unreadCount > 0 && (
          <span className="pw-badge" data-testid="notification-unread-badge">
            {badgeLabel}
          </span>
        )}

        <span
          className={`pw-status-dot pw-status-dot--${connectionStatus}`}
          title={`Stream status: ${connectionStatus}`}
          aria-hidden="true"
        />
      </button>

      {isOpen && <NotificationDropdown />}
    </div>
  );
}
