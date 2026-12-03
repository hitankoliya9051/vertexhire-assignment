import { ExternalLink, Radio, User } from 'lucide-react';
import { useState } from 'react';
import { resolveDemoApiBaseUrl } from './demo/config';
import { DemoPlayground } from './demo/DemoPlayground';
import './demo/demo.css';
import { NotificationBell, NotificationProvider, NotificationToaster } from './sdk';

function getInitialUserId(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('userId')?.trim() || 'user-1';
}

export function App() {
  const [userId, setUserId] = useState<string>(getInitialUserId);
  const apiBaseUrl = resolveDemoApiBaseUrl();

  const openSecondTab = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('userId', userId);
    window.open(url.toString(), '_blank', 'noopener');
  };

  return (
    <NotificationProvider userId={userId} apiBaseUrl={apiBaseUrl}>
      <div className="studio-shell">
        <header className="studio-header">
          <div className="studio-header-inner">
            <div className="studio-brand">
              <span className="studio-logo" aria-hidden="true">
                <Radio size={16} strokeWidth={2.3} />
              </span>
              <span className="studio-brand-name">PulseWire</span>
              <span className="studio-env-pill">SSE · PostgreSQL</span>
            </div>

            <div className="studio-header-actions">
              <label className="studio-session-select-wrap" aria-label="Active session user">
                <User size={13} />
                <select
                  className="studio-session-select"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                >
                  <option value="user-1">user-1 (Alex)</option>
                  <option value="user-2">user-2 (Priya)</option>
                  <option value="ops-admin">ops-admin</option>
                </select>
              </label>

              <button
                type="button"
                className="studio-btn-ghost"
                onClick={openSecondTab}
                aria-label="Open 2nd Tab"
                title="Open 2nd Tab"
              >
                <ExternalLink size={13} />
                <span className="studio-btn-label">Open 2nd Tab</span>
              </button>

              <NotificationBell />
            </div>
          </div>
        </header>

        <DemoPlayground key={userId} activeUserId={userId} apiBaseUrl={apiBaseUrl} />
      </div>

      <NotificationToaster />
    </NotificationProvider>
  );
}

export default App;
