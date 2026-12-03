import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { NotificationType } from './types';

interface NotificationTypeIconProps {
  type: NotificationType;
  size?: number;
}

const ICON_MAP: Record<NotificationType, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
};

export function NotificationTypeIcon({ type, size = 16 }: NotificationTypeIconProps) {
  const Icon = ICON_MAP[type];
  return (
    <span className={`pw-type-icon pw-type-icon--${type}`} aria-hidden="true">
      <Icon size={size} strokeWidth={2.2} />
    </span>
  );
}
