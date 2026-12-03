import {
  Check,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  NotificationApiError,
  useNotifications,
  type NotificationType,
} from '../sdk';
import { resolvePublicApiUrl } from './config';

interface DemoPlaygroundProps {
  activeUserId: string;
  apiBaseUrl: string;
}

interface PresetScenario {
  label: string;
  title: string;
  message: string;
  type: NotificationType;
}

type InspectorTab = 'stream' | 'curl' | 'embed';

const PRESETS: readonly PresetScenario[] = [
  {
    label: 'Payment cleared',
    title: 'Invoice #4821 Paid',
    message: 'Subscription renewal of $49.00 settled via Stripe.',
    type: 'success',
  },
  {
    label: 'Digest ready',
    title: 'Weekly Analytics Ready',
    message: 'Your Q4 conversion summary is available to review.',
    type: 'info',
  },
  {
    label: 'Rate limit',
    title: 'API Quota at 85%',
    message: 'Approaching monthly webhook throughput threshold.',
    type: 'warning',
  },
  {
    label: 'Deploy failed',
    title: 'Production Rollout Failed',
    message: 'Healthcheck timed out on worker us-east-1b after 30s.',
    type: 'error',
  },
];

const NOTIFICATION_TYPES: readonly NotificationType[] = ['info', 'success', 'warning', 'error'];

const DEFAULT_DEMO_API_KEY =
  (import.meta.env?.VITE_DEMO_API_KEY as string | undefined) ??
  'dev-secret-api-key-change-in-production';

function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function DemoPlayground({ activeUserId, apiBaseUrl }: DemoPlaygroundProps) {
  const {
    unreadCount,
    notifications,
    connectionStatus,
    eventLogs,
    apiClient,
    refresh,
  } = useNotifications();

  const [targetUserId, setTargetUserId] = useState(activeUserId);
  const [title, setTitle] = useState('Deployment Complete');
  const [message, setMessage] = useState(
    'Release v2.4.0 rolled out to production with zero downtime.',
  );
  const [type, setType] = useState<NotificationType>('success');
  const [apiKey, setApiKey] = useState(DEFAULT_DEMO_API_KEY);
  const [showApiKey, setShowApiKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('stream');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const applyPreset = (preset: PresetScenario) => {
    setTitle(preset.title);
    setMessage(preset.message);
    setType(preset.type);
    setFeedback(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const result = await apiClient.triggerNotification(
        {
          userId: targetUserId.trim(),
          title: title.trim(),
          message: message.trim(),
          type,
        },
        apiKey,
      );
      setFeedback({
        kind: 'ok',
        text: `Delivered "${result.notification.title}" to ${result.deliveredConnections} active tab(s).`,
      });
    } catch (err) {
      if (err instanceof NotificationApiError) {
        setFeedback({
          kind: 'err',
          text: `${err.status} ${err.code ?? 'ERROR'} - ${err.message}`,
        });
      } else {
        setFeedback({ kind: 'err', text: 'Failed to reach notification service.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const publicApiUrl = resolvePublicApiUrl(apiBaseUrl);

  const curlSnippet = `curl -X POST ${publicApiUrl}/notify \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${apiKey || '<API_KEY>'}" \\
  -d '${JSON.stringify({ userId: targetUserId, title, message, type })}'`;

  const embedSnippet = `import { NotificationWidget } from './sdk';

export function AppHeader() {
  return (
    <header>
      <NotificationWidget
        userId="${activeUserId}"
        apiBaseUrl="${publicApiUrl}"
      />
    </header>
  );
}`;

  const copyToClipboard = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable in insecure context
    }
  };

  return (
    <main className="studio-main">
      {/* Left Column: Trigger Notification */}
      <section className="studio-col">
        <div className="studio-panel">
          <div className="studio-panel-header">
            <div>
              <h2 className="studio-panel-title">Trigger Notification</h2>
              <p className="studio-panel-subtitle">
                Send a real-time notification via authenticated REST API
              </p>
            </div>
            <span className="studio-endpoint-tag">POST /notify</span>
          </div>

          <div className="studio-panel-body">
            <div className="studio-presets" aria-label="Quick presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="studio-preset-chip"
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="studio-form">
              <div className="studio-field">
                <span className="studio-label">Notification Type</span>
                <div className="studio-type-grid" role="group" aria-label="Notification type">
                  {NOTIFICATION_TYPES.map((itemType) => (
                    <button
                      key={itemType}
                      type="button"
                      className={`studio-type-pill ${
                        type === itemType ? 'studio-type-pill--active' : ''
                      }`}
                      onClick={() => setType(itemType)}
                    >
                      <span className={`studio-dot studio-dot--${itemType}`} />
                      <span>{itemType}</span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="studio-field">
                <div className="studio-label-row">
                  <span className="studio-label">Target User ID</span>
                  {targetUserId !== activeUserId && (
                    <button
                      type="button"
                      className="studio-link-btn"
                      onClick={() => setTargetUserId(activeUserId)}
                    >
                      Use {activeUserId}
                    </button>
                  )}
                </div>
                <input
                  className="studio-input"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  placeholder="user-1"
                  required
                />
              </label>

              <label className="studio-field">
                <span className="studio-label">Title</span>
                <input
                  className="studio-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Notification title"
                  required
                />
              </label>

              <label className="studio-field">
                <span className="studio-label">Message</span>
                <textarea
                  className="studio-textarea"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Notification message..."
                  required
                />
              </label>

              <div className="studio-field">
                <label htmlFor="api-key-input" className="studio-label">
                  API Key (X-API-Key)
                </label>
                <div className="studio-input-group">
                  <input
                    id="api-key-input"
                    className="studio-input"
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="studio-input-icon-btn"
                    aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                    onClick={() => setShowApiKey((prev) => !prev)}
                  >
                    {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="studio-submit-btn" disabled={submitting}>
                <Send size={14} />
                <span>{submitting ? 'Sending...' : 'Send Notification'}</span>
              </button>
            </form>

            {feedback && (
              <div
                className={`studio-alert ${
                  feedback.kind === 'ok' ? 'studio-alert--ok' : 'studio-alert--err'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Right Column: Live Stream Status & Integration */}
      <section className="studio-col">
        <div className="studio-stats-grid">
          <div className="studio-stat-card">
            <div className="studio-stat-label">SSE Stream</div>
            <div className="studio-stat-value">
              <span className={`studio-pulse-dot studio-pulse-dot--${connectionStatus}`} />
              <span>{connectionStatus}</span>
            </div>
          </div>

          <div className="studio-stat-card">
            <div className="studio-stat-label">Unread</div>
            <div className="studio-stat-value">{unreadCount}</div>
          </div>

          <div className="studio-stat-card">
            <div className="studio-stat-label">Notifications</div>
            <div className="studio-stat-value">{notifications.length}</div>
          </div>
        </div>

        <div className="studio-panel">
          <div className="studio-tabbar">
            <div className="studio-tabgroup" role="tablist" aria-label="Inspector views">
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'stream'}
                className={`studio-tab ${inspectorTab === 'stream' ? 'studio-tab--active' : ''}`}
                onClick={() => setInspectorTab('stream')}
              >
                Live Stream ({eventLogs.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'curl'}
                className={`studio-tab ${inspectorTab === 'curl' ? 'studio-tab--active' : ''}`}
                onClick={() => setInspectorTab('curl')}
              >
                cURL
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'embed'}
                className={`studio-tab ${inspectorTab === 'embed' ? 'studio-tab--active' : ''}`}
                onClick={() => setInspectorTab('embed')}
              >
                Embed SDK
              </button>
            </div>

            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => void refresh()}
            >
              <RefreshCw size={13} />
              <span>Sync</span>
            </button>
          </div>

          {inspectorTab === 'stream' && (
            <div className="studio-log-list">
              {eventLogs.length === 0 ? (
                <div className="studio-log-empty">
                  Listening on <code>/notifications/stream?userId={activeUserId}</code>...
                </div>
              ) : (
                eventLogs.map((entry) => (
                  <div key={entry.id} className="studio-log-row">
                    <span className="studio-log-badge">{entry.event}</span>
                    <span className="studio-log-summary">{entry.summary}</span>
                    <span className="studio-log-time">{formatClockTime(entry.timestamp)}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {inspectorTab === 'curl' && (
            <div className="studio-code-wrap">
              <div className="studio-code-bar">
                <span className="mono">POST /notify</span>
                <button
                  type="button"
                  className="studio-copy-btn"
                  onClick={() => void copyToClipboard('curl', curlSnippet)}
                >
                  {copiedKey === 'curl' ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedKey === 'curl' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="studio-pre">
                <code>{curlSnippet}</code>
              </pre>
            </div>
          )}

          {inspectorTab === 'embed' && (
            <div className="studio-code-wrap">
              <div className="studio-code-bar">
                <span className="mono">AppHeader.tsx</span>
                <button
                  type="button"
                  className="studio-copy-btn"
                  onClick={() => void copyToClipboard('embed', embedSnippet)}
                >
                  {copiedKey === 'embed' ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedKey === 'embed' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="studio-pre">
                <code>{embedSnippet}</code>
              </pre>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
