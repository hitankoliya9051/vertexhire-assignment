import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { NotificationApiClient } from './apiClient';
import type {
  ConnectionStatus,
  Notification,
  NotificationProviderProps,
  SSENotificationClearedEvent,
  SSENotificationDeletedEvent,
  SSENotificationReadAllEvent,
  SSENotificationReadEvent,
  SSENotificationUpdatedEvent,
  StreamEventLog,
  ToastItem,
} from './types';

export interface NotificationContextValue {
  userId: string;
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;
  error: string | null;
  connectionStatus: ConnectionStatus;
  toasts: ToastItem[];
  removingIds: ReadonlySet<string>;
  updatedIds: ReadonlySet<string>;
  toastDurationMs: number;
  ringKey: number;
  eventLogs: StreamEventLog[];
  apiClient: NotificationApiClient;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  dismissToast: (toastId: string) => void;
  pauseToastTimer: (toastId: string) => void;
  resumeToastTimer: (toastId: string) => void;
  refresh: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const DEFAULT_API_BASE_URL =
  (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '/api';

const EXIT_ANIMATION_MS = 220;
const UPDATE_HIGHLIGHT_MS = 750;

export function NotificationProvider({
  userId,
  apiBaseUrl = DEFAULT_API_BASE_URL,
  toastDurationMs = 5000,
  maxToasts = 4,
  maxNotifications = 50,
  children,
}: NotificationProviderProps) {
  const apiClient = useMemo(() => new NotificationApiClient(apiBaseUrl), [apiBaseUrl]);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [removingIds, setRemovingIds] = useState<Set<string>>(() => new Set());
  const [updatedIds, setUpdatedIds] = useState<Set<string>>(() => new Set());
  const [ringKey, setRingKey] = useState<number>(0);
  const [eventLogs, setEventLogs] = useState<StreamEventLog[]>([]);

  const lastSeqRef = useRef<number>(0);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const uiTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const scheduleUiTimer = useCallback((fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      uiTimersRef.current.delete(timer);
      fn();
    }, ms);
    uiTimersRef.current.add(timer);
  }, []);

  const appendLog = useCallback((event: string, summary: string) => {
    setEventLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        event,
        timestamp: new Date().toISOString(),
        summary,
      },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const clearToastTimer = useCallback((toastId: string) => {
    const timer = toastTimersRef.current.get(toastId);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(toastId);
    }
  }, []);

  const dismissToast = useCallback(
    (toastId: string) => {
      clearToastTimer(toastId);
      setToasts((prev) =>
        prev.map((toast) =>
          toast.toastId === toastId ? { ...toast, exiting: true } : toast,
        ),
      );
      scheduleUiTimer(() => {
        setToasts((prev) => prev.filter((toast) => toast.toastId !== toastId));
      }, EXIT_ANIMATION_MS);
    },
    [clearToastTimer, scheduleUiTimer],
  );

  const dismissToastsForNotification = useCallback(
    (notificationId: string) => {
      setToasts((prev) => {
        let changed = false;
        const next = prev.map((toast) => {
          if (toast.notification.id === notificationId && !toast.exiting) {
            clearToastTimer(toast.toastId);
            changed = true;
            return { ...toast, exiting: true };
          }
          return toast;
        });
        return changed ? next : prev;
      });
      scheduleUiTimer(() => {
        setToasts((prev) =>
          prev.filter((toast) => toast.notification.id !== notificationId),
        );
      }, EXIT_ANIMATION_MS);
    },
    [clearToastTimer, scheduleUiTimer],
  );

  const dismissAllToasts = useCallback(() => {
    for (const timer of toastTimersRef.current.values()) {
      clearTimeout(timer);
    }
    toastTimersRef.current.clear();
    setToasts((prev) =>
      prev.length === 0 ? prev : prev.map((toast) => ({ ...toast, exiting: true })),
    );
    scheduleUiTimer(() => {
      setToasts([]);
    }, EXIT_ANIMATION_MS);
  }, [scheduleUiTimer]);

  const scheduleToastDismiss = useCallback(
    (toastId: string, duration = toastDurationMs) => {
      if (duration <= 0) return;
      clearToastTimer(toastId);
      const timer = setTimeout(() => {
        dismissToast(toastId);
      }, duration);
      toastTimersRef.current.set(toastId, timer);
    },
    [clearToastTimer, dismissToast, toastDurationMs],
  );

  const pauseToastTimer = useCallback(
    (toastId: string) => {
      clearToastTimer(toastId);
    },
    [clearToastTimer],
  );

  const resumeToastTimer = useCallback(
    (toastId: string) => {
      scheduleToastDismiss(toastId, Math.max(1500, toastDurationMs / 2));
    },
    [scheduleToastDismiss, toastDurationMs],
  );

  const enqueueToast = useCallback(
    (notification: Notification) => {
      const toastId = `toast-${notification.id}-${Date.now()}`;
      setToasts((prev) => {
        const next: ToastItem[] = [
          { toastId, notification, exiting: false },
          ...prev,
        ];
        return next.slice(0, maxToasts);
      });
      scheduleToastDismiss(toastId);
    },
    [maxToasts, scheduleToastDismiss],
  );

  const flashUpdatedId = useCallback(
    (id: string) => {
      setUpdatedIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      scheduleUiTimer(() => {
        setUpdatedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, UPDATE_HIGHLIGHT_MS);
    },
    [scheduleUiTimer],
  );

  const animateRemoveId = useCallback(
    (id: string) => {
      if (!seenIdsRef.current.has(id)) return;
      seenIdsRef.current.delete(id);
      dismissToastsForNotification(id);

      setRemovingIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });

      scheduleUiTimer(() => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
        setRemovingIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, EXIT_ANIMATION_MS);
    },
    [dismissToastsForNotification, scheduleUiTimer],
  );

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiClient.listNotifications(userId, maxNotifications, 0);
      for (const item of data.notifications) {
        seenIdsRef.current.add(item.id);
      }
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
      const maxSeq = data.notifications.reduce((acc, item) => Math.max(acc, item.seq), 0);
      if (maxSeq > lastSeqRef.current) {
        lastSeqRef.current = maxSeq;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load notifications';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, maxNotifications, userId]);

  useEffect(() => {
    lastSeqRef.current = 0;
    seenIdsRef.current.clear();
    setNotifications([]);
    setUnreadCount(0);
    setToasts([]);
    setRemovingIds(new Set());
    setUpdatedIds(new Set());
    setEventLogs([]);
    for (const timer of toastTimersRef.current.values()) {
      clearTimeout(timer);
    }
    toastTimersRef.current.clear();

    void refresh();
  }, [refresh]);

  useEffect(() => {
    setConnectionStatus('connecting');
    const streamUrl = apiClient.getStreamUrl(userId);
    const eventSource = new EventSource(streamUrl);

    const handleConnected = (event: MessageEvent<string>) => {
      setConnectionStatus('connected');
      try {
        const payload = JSON.parse(event.data) as { connectionId?: string };
        appendLog('connected', `Stream ready (${payload.connectionId?.slice(0, 8) ?? 'ok'})`);
      } catch {
        appendLog('connected', 'Stream ready');
      }
    };

    const handleNotification = (event: MessageEvent<string>) => {
      try {
        const incoming = JSON.parse(event.data) as Notification;
        if (incoming.seq > lastSeqRef.current) {
          lastSeqRef.current = incoming.seq;
        }

        const isNewItem = !seenIdsRef.current.has(incoming.id);
        if (isNewItem) {
          seenIdsRef.current.add(incoming.id);
          setNotifications((prev) =>
            prev.some((existing) => existing.id === incoming.id)
              ? prev
              : [incoming, ...prev].slice(0, maxNotifications),
          );
          if (!incoming.isRead) {
            setUnreadCount((count) => count + 1);
          }
        }

        setRingKey((k) => k + 1);
        enqueueToast(incoming);
        appendLog('notification', `[${incoming.type}] ${incoming.title}`);
      } catch {
        // Ignore malformed payloads safely
      }
    };

    const handleUpdated = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as SSENotificationUpdatedEvent;
        const updated = payload.notification;

        setNotifications((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
        setToasts((prev) =>
          prev.map((toast) =>
            toast.notification.id === updated.id
              ? { ...toast, notification: updated }
              : toast,
          ),
        );
        setUnreadCount(payload.unreadCount);
        flashUpdatedId(updated.id);
        appendLog('notification:updated', `[${updated.type}] ${updated.title}`);
      } catch {
        // Ignore malformed payloads safely
      }
    };

    const handleReadSync = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as SSENotificationReadEvent;
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === payload.id
              ? { ...item, isRead: true, readAt: payload.readAt }
              : item,
          ),
        );
        setUnreadCount(payload.unreadCount);
        flashUpdatedId(payload.id);
        appendLog('notification:read', `Marked ${payload.id.slice(0, 8)} read`);
      } catch {
        // Ignore malformed payloads safely
      }
    };

    const handleReadAllSync = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as SSENotificationReadAllEvent;
        const now = new Date().toISOString();
        setNotifications((prev) =>
          prev.map((item) =>
            item.isRead ? item : { ...item, isRead: true, readAt: now },
          ),
        );
        setUnreadCount(payload.unreadCount);
        appendLog('notification:read_all', `Marked ${payload.updatedCount} notifications read`);
      } catch {
        // Ignore malformed payloads safely
      }
    };

    const handleDeletedSync = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as SSENotificationDeletedEvent;
        setUnreadCount(payload.unreadCount);
        animateRemoveId(payload.id);
        appendLog('notification:deleted', `Removed ${payload.id.slice(0, 8)}`);
      } catch {
        // Ignore malformed payloads safely
      }
    };

    const handleClearedSync = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as SSENotificationClearedEvent;
        setUnreadCount(payload.unreadCount);
        dismissAllToasts();

        const currentIds = Array.from(seenIdsRef.current);
        if (currentIds.length > 0) {
          seenIdsRef.current.clear();
          setRemovingIds(new Set(currentIds));
          scheduleUiTimer(() => {
            setNotifications([]);
            setRemovingIds(new Set());
          }, EXIT_ANIMATION_MS);
        } else {
          setNotifications([]);
        }
        appendLog('notification:cleared', `Cleared ${payload.deletedCount} notification(s)`);
      } catch {
        // Ignore malformed payloads safely
      }
    };

    eventSource.addEventListener('connected', handleConnected as EventListener);
    eventSource.addEventListener('notification', handleNotification as EventListener);
    eventSource.addEventListener('notification:updated', handleUpdated as EventListener);
    eventSource.addEventListener('notification:read', handleReadSync as EventListener);
    eventSource.addEventListener('notification:read_all', handleReadAllSync as EventListener);
    eventSource.addEventListener('notification:deleted', handleDeletedSync as EventListener);
    eventSource.addEventListener('notification:cleared', handleClearedSync as EventListener);

    eventSource.onopen = () => {
      setConnectionStatus('connected');
    };

    eventSource.onerror = () => {
      setConnectionStatus(
        eventSource.readyState === EventSource.CLOSED ? 'disconnected' : 'reconnecting',
      );
      appendLog('stream:error', 'Connection interrupted, retrying...');
    };

    const closeOnUnload = () => {
      eventSource.close();
    };
    window.addEventListener('beforeunload', closeOnUnload);
    window.addEventListener('pagehide', closeOnUnload);

    return () => {
      window.removeEventListener('beforeunload', closeOnUnload);
      window.removeEventListener('pagehide', closeOnUnload);
      eventSource.removeEventListener('connected', handleConnected as EventListener);
      eventSource.removeEventListener('notification', handleNotification as EventListener);
      eventSource.removeEventListener('notification:updated', handleUpdated as EventListener);
      eventSource.removeEventListener('notification:read', handleReadSync as EventListener);
      eventSource.removeEventListener('notification:read_all', handleReadAllSync as EventListener);
      eventSource.removeEventListener('notification:deleted', handleDeletedSync as EventListener);
      eventSource.removeEventListener('notification:cleared', handleClearedSync as EventListener);
      eventSource.close();
      setConnectionStatus('disconnected');
    };
  }, [
    animateRemoveId,
    apiClient,
    appendLog,
    dismissAllToasts,
    enqueueToast,
    flashUpdatedId,
    maxNotifications,
    scheduleUiTimer,
    userId,
  ]);

  useEffect(() => {
    const toastTimers = toastTimersRef.current;
    const uiTimers = uiTimersRef.current;
    return () => {
      for (const timer of toastTimers.values()) {
        clearTimeout(timer);
      }
      toastTimers.clear();
      for (const timer of uiTimers) {
        clearTimeout(timer);
      }
      uiTimers.clear();
    };
  }, []);

  const markAsRead = useCallback(
    async (id: string) => {
      const target = notifications.find((item) => item.id === id);
      if (!target || target.isRead) return;

      const optimisticReadAt = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, isRead: true, readAt: optimisticReadAt } : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));

      try {
        const res = await apiClient.markAsRead(id, userId);
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? res.notification : item)),
        );
        setUnreadCount(res.unreadCount);
      } catch (err) {
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? target : item)),
        );
        setUnreadCount((count) => count + 1);
        setError(err instanceof Error ? err.message : 'Failed to mark notification as read');
      }
    },
    [apiClient, notifications, userId],
  );

  const markAllAsRead = useCallback(async () => {
    if (unreadCount === 0) return;
    const previousNotifications = notifications;
    const previousUnread = unreadCount;
    const now = new Date().toISOString();

    setNotifications((prev) =>
      prev.map((item) => (item.isRead ? item : { ...item, isRead: true, readAt: now })),
    );
    setUnreadCount(0);

    try {
      const res = await apiClient.markAllAsRead(userId);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
      setError(err instanceof Error ? err.message : 'Failed to mark all as read');
    }
  }, [apiClient, notifications, unreadCount, userId]);

  const deleteNotification = useCallback(
    async (id: string) => {
      const target = notifications.find((item) => item.id === id);
      if (!target) return;

      const previousUnread = unreadCount;
      if (!target.isRead) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      animateRemoveId(id);

      try {
        const res = await apiClient.deleteNotification(id, userId);
        setUnreadCount(res.unreadCount);
      } catch (err) {
        // Restore on API error
        seenIdsRef.current.add(id);
        setRemovingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        setNotifications((prev) =>
          prev.some((item) => item.id === id)
            ? prev
            : [target, ...prev].sort((a, b) => b.seq - a.seq),
        );
        setUnreadCount(previousUnread);
        setError(err instanceof Error ? err.message : 'Failed to delete notification');
      }
    },
    [animateRemoveId, apiClient, notifications, unreadCount, userId],
  );

  const clearAll = useCallback(async () => {
    if (notifications.length === 0) return;
    const previousNotifications = notifications;
    const previousUnread = unreadCount;

    const currentIds = notifications.map((n) => n.id);
    seenIdsRef.current.clear();
    dismissAllToasts();
    setUnreadCount(0);
    setRemovingIds(new Set(currentIds));
    scheduleUiTimer(() => {
      setNotifications([]);
      setRemovingIds(new Set());
    }, EXIT_ANIMATION_MS);

    try {
      const res = await apiClient.clearAllNotifications(userId);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      seenIdsRef.current = new Set(previousNotifications.map((n) => n.id));
      setRemovingIds(new Set());
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
      setError(err instanceof Error ? err.message : 'Failed to clear notifications');
    }
  }, [apiClient, dismissAllToasts, notifications, scheduleUiTimer, unreadCount, userId]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      userId,
      notifications,
      unreadCount,
      isLoading,
      error,
      connectionStatus,
      toasts,
      removingIds,
      updatedIds,
      toastDurationMs,
      ringKey,
      eventLogs,
      apiClient,
      markAsRead,
      markAllAsRead,
      deleteNotification,
      clearAll,
      dismissToast,
      pauseToastTimer,
      resumeToastTimer,
      refresh,
    }),
    [
      apiClient,
      clearAll,
      connectionStatus,
      deleteNotification,
      dismissToast,
      error,
      eventLogs,
      isLoading,
      markAllAsRead,
      markAsRead,
      notifications,
      pauseToastTimer,
      refresh,
      removingIds,
      resumeToastTimer,
      ringKey,
      toastDurationMs,
      toasts,
      unreadCount,
      updatedIds,
      userId,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a <NotificationProvider>');
  }
  return ctx;
}
