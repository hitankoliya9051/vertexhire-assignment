import { X } from 'lucide-react';
import { useNotifications } from './NotificationContext';
import { NotificationTypeIcon } from './NotificationTypeIcon';

export function NotificationToaster() {
  const {
    toasts,
    toastDurationMs,
    dismissToast,
    pauseToastTimer,
    resumeToastTimer,
  } = useNotifications();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="pw-toaster"
      aria-live="polite"
      aria-label="Incoming notifications"
      data-testid="notification-toaster"
    >
      {toasts.map((toast) => (
        <div
          key={toast.toastId}
          role="status"
          className={`pw-toast pw-toast--${toast.notification.type} ${
            toast.exiting ? 'pw-toast--exiting' : ''
          }`}
          data-testid={`notification-toast-${toast.notification.id}`}
          onMouseEnter={() => pauseToastTimer(toast.toastId)}
          onMouseLeave={() => resumeToastTimer(toast.toastId)}
        >
          <NotificationTypeIcon type={toast.notification.type} size={18} />

          <div className="pw-toast-content">
            <p className="pw-toast-title">{toast.notification.title}</p>
            <p className="pw-toast-message">{toast.notification.message}</p>
          </div>

          <button
            type="button"
            className="pw-toast-close"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.toastId)}
          >
            <X size={15} />
          </button>

          {toastDurationMs > 0 && (
            <div
              className="pw-toast-progress"
              style={{ animationDuration: `${toastDurationMs}ms` }}
            />
          )}
        </div>
      ))}
    </div>
  );
}
