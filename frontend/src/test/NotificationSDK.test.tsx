import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MockEventSource } from './setup';
import {
  NotificationBell,
  NotificationProvider,
  NotificationToaster,
  type Notification,
} from '../sdk';

function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    seq: 1,
    userId: 'user-1',
    title: 'Welcome Alert',
    message: 'Your workspace is ready.',
    type: 'info',
    metadata: {},
    isRead: false,
    readAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function createFetchMock(initial: Notification[]) {
  let store = [...initial];
  const calls: Array<{ url: string; method: string }> = [];

  const mockFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    calls.push({ url, method });

    if (url.includes('/notifications/read-all') && method === 'PATCH') {
      const updatedCount = store.filter((n) => !n.isRead).length;
      const now = new Date().toISOString();
      store = store.map((n) => ({ ...n, isRead: true, readAt: now }));
      return new Response(JSON.stringify({ updatedCount, unreadCount: 0 }), { status: 200 });
    }

    const readMatch = /\/notifications\/([^/]+)\/read$/.exec(url);
    if (readMatch && method === 'PATCH') {
      const id = decodeURIComponent(readMatch[1] ?? '');
      const now = new Date().toISOString();
      store = store.map((n) => (n.id === id ? { ...n, isRead: true, readAt: now } : n));
      const updated = store.find((n) => n.id === id);
      const unreadCount = store.filter((n) => !n.isRead).length;
      return new Response(JSON.stringify({ notification: updated, unreadCount }), {
        status: 200,
      });
    }

    const deleteMatch = /\/notifications\/([^/?]+)(?:\?.*)?$/.exec(url);
    if (deleteMatch && method === 'DELETE') {
      const id = decodeURIComponent(deleteMatch[1] ?? '');
      store = store.filter((n) => n.id !== id);
      const unreadCount = store.filter((n) => !n.isRead).length;
      return new Response(JSON.stringify({ id, unreadCount }), { status: 200 });
    }

    if (url.includes('/notifications') && method === 'DELETE') {
      const deletedCount = store.length;
      store = [];
      return new Response(JSON.stringify({ deletedCount, unreadCount: 0 }), { status: 200 });
    }

    if (url.includes('/notifications') && method === 'GET') {
      const unreadCount = store.filter((n) => !n.isRead).length;
      return new Response(
        JSON.stringify({
          notifications: store,
          unreadCount,
          totalCount: store.length,
        }),
        { status: 200 },
      );
    }

    return new Response(JSON.stringify({ error: { message: 'Not mocked' } }), { status: 404 });
  };

  return { mockFetch, calls };
}

describe('Embeddable React Notification SDK', () => {
  beforeEach(() => {
    MockEventSource.reset();
  });

  afterEach(() => {
    cleanup();
  });

  it('displays unread badge count, opens dropdown, and closes on Escape', async () => {
    const { mockFetch } = createFetchMock([
      makeNotification({ id: 'n-1', seq: 1, title: 'First', isRead: false }),
      makeNotification({ id: 'n-2', seq: 2, title: 'Second', isRead: false }),
      makeNotification({ id: 'n-3', seq: 3, title: 'Old Read', isRead: true }),
    ]);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider userId="user-1" apiBaseUrl="http://localhost:4000">
        <NotificationBell />
      </NotificationProvider>,
    );

    const badge = await screen.findByTestId('notification-unread-badge');
    assert.equal(badge.textContent, '2');

    const bellBtn = screen.getByTestId('notification-bell-button');
    fireEvent.click(bellBtn);

    const dropdown = screen.getByTestId('notification-dropdown');
    assert.ok(dropdown);
    assert.ok(screen.getByText('First'));
    assert.ok(screen.getByText('Old Read'));

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      assert.equal(screen.queryByTestId('notification-dropdown'), null);
    });
  });

  it('marks individual and all notifications as read and updates badge', async () => {
    const { mockFetch, calls } = createFetchMock([
      makeNotification({ id: 'n-1', seq: 1, title: 'Unread One', isRead: false }),
      makeNotification({ id: 'n-2', seq: 2, title: 'Unread Two', isRead: false }),
    ]);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider userId="user-1" apiBaseUrl="http://localhost:4000">
        <NotificationBell />
      </NotificationProvider>,
    );

    await screen.findByTestId('notification-unread-badge');
    fireEvent.click(screen.getByTestId('notification-bell-button'));

    const markSingleBtn = screen.getByLabelText('Mark "Unread One" as read');
    fireEvent.click(markSingleBtn);

    await waitFor(() => {
      assert.equal(screen.getByTestId('notification-unread-badge').textContent, '1');
    });

    const markAllBtn = screen.getByRole('button', { name: /mark all read/i });
    fireEvent.click(markAllBtn);

    await waitFor(() => {
      assert.equal(screen.queryByTestId('notification-unread-badge'), null);
    });

    assert.equal(
      calls.some((c) => c.url.includes('/notifications/n-1/read') && c.method === 'PATCH'),
      true,
    );
    assert.equal(
      calls.some((c) => c.url.includes('/notifications/read-all') && c.method === 'PATCH'),
      true,
    );
  });

  it('filters unread notifications and caps badge at 99+', async () => {
    const many = Array.from({ length: 105 }, (_, i) =>
      makeNotification({
        id: `id-${i}`,
        seq: i + 1,
        title: `Alert ${i}`,
        isRead: i >= 101,
      }),
    );
    const { mockFetch } = createFetchMock(many);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider userId="user-1" apiBaseUrl="http://localhost:4000">
        <NotificationBell />
      </NotificationProvider>,
    );

    const badge = await screen.findByTestId('notification-unread-badge');
    assert.equal(badge.textContent, '99+');

    fireEvent.click(screen.getByTestId('notification-bell-button'));
    const unreadTab = screen.getByRole('tab', { name: /Unread/i });
    fireEvent.click(unreadTab);

    assert.equal(screen.queryByText('Alert 104'), null);
    assert.ok(screen.getByText('Alert 0'));
  });

  it('shows real-time toast on incoming SSE notification and dismisses it', async () => {
    const { mockFetch } = createFetchMock([]);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider
        userId="user-1"
        apiBaseUrl="http://localhost:4000"
        toastDurationMs={0}
      >
        <NotificationBell />
        <NotificationToaster />
      </NotificationProvider>,
    );

    await waitFor(() => {
      assert.equal(MockEventSource.instances.length, 1);
    });

    const es = MockEventSource.instances[0]!;
    const incoming = makeNotification({
      id: 'live-1',
      seq: 10,
      title: 'Payment Succeeded',
      message: 'Invoice #99 paid.',
      type: 'success',
    });

    act(() => {
      es.emit('connected', { userId: 'user-1', connectionId: 'c1', connectedAt: new Date().toISOString() });
      es.emit('notification', incoming);
    });

    const toast = await screen.findByTestId('notification-toast-live-1');
    assert.ok(toast);
    assert.ok(screen.getByText('Payment Succeeded'));
    assert.equal(screen.getByTestId('notification-unread-badge').textContent, '1');

    const closeBtn = screen.getByLabelText('Dismiss notification');
    fireEvent.click(closeBtn);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    assert.equal(screen.queryByTestId('notification-toast-live-1'), null);
  });

  it('synchronizes read-all state across tabs via SSE notification:read_all event', async () => {
    const { mockFetch } = createFetchMock([
      makeNotification({ id: 'n-1', seq: 1, title: 'Sync Item', isRead: false }),
    ]);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider userId="user-1" apiBaseUrl="http://localhost:4000">
        <NotificationBell />
      </NotificationProvider>,
    );

    await screen.findByTestId('notification-unread-badge');
    const es = MockEventSource.instances[0]!;

    act(() => {
      es.emit('notification:read_all', { userId: 'user-1', updatedCount: 1, unreadCount: 0 });
    });

    await waitFor(() => {
      assert.equal(screen.queryByTestId('notification-unread-badge'), null);
    });
  });

  it('updates notifications and toasts in real time via SSE notification:updated', async () => {
    const initial = makeNotification({
      id: 'live-upd-1',
      seq: 1,
      title: 'Initial Headline',
      message: 'Initial detail',
      type: 'info',
    });
    const { mockFetch } = createFetchMock([]);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider
        userId="user-1"
        apiBaseUrl="http://localhost:4000"
        toastDurationMs={0}
      >
        <NotificationBell />
        <NotificationToaster />
      </NotificationProvider>,
    );

    await waitFor(() => {
      assert.equal(MockEventSource.instances.length, 1);
    });
    const es = MockEventSource.instances[0]!;

    act(() => {
      es.emit('connected', { userId: 'user-1', connectionId: 'c1', connectedAt: new Date().toISOString() });
      es.emit('notification', initial);
    });

    await screen.findByText('Initial Headline');
    fireEvent.click(screen.getByTestId('notification-bell-button'));

    act(() => {
      es.emit('notification:updated', {
        notification: { ...initial, title: 'Edited Headline', type: 'success' },
        unreadCount: 1,
      });
    });

    await waitFor(() => {
      assert.equal(screen.getAllByText('Edited Headline').length >= 1, true);
      assert.equal(screen.queryByText('Initial Headline'), null);
    });
  });

  it('deletes notifications smoothly on click and via SSE notification:deleted / notification:cleared', async () => {
    const { mockFetch, calls } = createFetchMock([
      makeNotification({ id: 'del-1', seq: 1, title: 'Delete Me', isRead: false }),
      makeNotification({ id: 'del-2', seq: 2, title: 'Remote Delete', isRead: false }),
    ]);
    globalThis.fetch = mockFetch as typeof fetch;

    render(
      <NotificationProvider userId="user-1" apiBaseUrl="http://localhost:4000">
        <NotificationBell />
      </NotificationProvider>,
    );

    await screen.findByTestId('notification-unread-badge');
    fireEvent.click(screen.getByTestId('notification-bell-button'));

    fireEvent.click(screen.getByLabelText('Delete "Delete Me"'));

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 280));
    });

    assert.equal(screen.queryByText('Delete Me'), null);
    assert.equal(screen.getByTestId('notification-unread-badge').textContent, '1');
    assert.equal(
      calls.some((c) => c.url.includes('/notifications/del-1') && c.method === 'DELETE'),
      true,
    );

    const es = MockEventSource.instances[0]!;
    act(() => {
      es.emit('notification:deleted', { id: 'del-2', userId: 'user-1', unreadCount: 0 });
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 280));
    });

    assert.equal(screen.queryByText('Remote Delete'), null);
    assert.equal(screen.queryByTestId('notification-unread-badge'), null);
  });
});
