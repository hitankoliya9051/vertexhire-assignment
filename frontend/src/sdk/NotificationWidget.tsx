import './styles.css';
import { NotificationBell, type NotificationBellProps } from './NotificationBell';
import { NotificationProvider } from './NotificationContext';
import { NotificationToaster } from './NotificationToaster';
import type { NotificationProviderProps } from './types';

export interface NotificationWidgetProps
  extends Omit<NotificationProviderProps, 'children'>,
    NotificationBellProps {
  showToaster?: boolean;
}

/**
 * Drop-in, self-contained widget for embedding into any non-provider React host.
 */
export function NotificationWidget({
  showToaster = true,
  className,
  ...providerProps
}: NotificationWidgetProps) {
  return (
    <NotificationProvider {...providerProps}>
      <NotificationBell className={className} />
      {showToaster && <NotificationToaster />}
    </NotificationProvider>
  );
}
