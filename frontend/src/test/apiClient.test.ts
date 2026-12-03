import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NotificationApiClient, NotificationApiError } from '../sdk/apiClient';
import { formatRelativeTime } from '../sdk/utils';

describe('NotificationApiClient & SDK utilities', () => {
  it('builds stream URL with optional lastEventId and trims trailing slashes', () => {
    const client = new NotificationApiClient('http://localhost:4000///');
    assert.equal(
      client.getStreamUrl('user-1'),
      'http://localhost:4000/notifications/stream?userId=user-1',
    );
    assert.equal(
      client.getStreamUrl('user-1', 42),
      'http://localhost:4000/notifications/stream?userId=user-1&lastEventId=42',
    );
  });

  it('sends X-API-Key header on triggerNotification and throws NotificationApiError on failure', async () => {
    let capturedHeaders: HeadersInit | undefined;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedHeaders = init?.headers;
      return new Response(
        JSON.stringify({
          error: { code: 'FORBIDDEN', message: 'Invalid API key.' },
        }),
        { status: 403 },
      );
    }) as typeof fetch;

    const client = new NotificationApiClient('/api');
    await assert.rejects(
      () =>
        client.triggerNotification(
          { userId: 'user-1', title: 'Hi', message: 'Test', type: 'info' },
          'bad-key',
        ),
      (err: unknown) => {
        assert.ok(err instanceof NotificationApiError);
        assert.equal(err.status, 403);
        assert.equal(err.code, 'FORBIDDEN');
        assert.equal(err.message, 'Invalid API key.');
        return true;
      },
    );

    assert.equal((capturedHeaders as Record<string, string>)['X-API-Key'], 'bad-key');
  });

  it('formats relative timestamps cleanly', () => {
    const now = Date.now();
    assert.equal(formatRelativeTime(new Date(now - 3_000).toISOString()), 'Just now');
    assert.equal(formatRelativeTime(new Date(now - 45_000).toISOString()), '45s ago');
    assert.equal(formatRelativeTime(new Date(now - 5 * 60_000).toISOString()), '5m ago');
    assert.equal(formatRelativeTime(new Date(now - 3 * 3600_000).toISOString()), '3h ago');
  });
});
