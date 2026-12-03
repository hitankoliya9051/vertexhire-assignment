import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { DataType, newDb } from 'pg-mem';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { runMigrations } from '../../src/db/migrate.js';
import type { QueryExecutor } from '../../src/db/pool.js';
import { PostgresNotificationRepository } from '../../src/repositories/postgresNotificationRepository.js';
import type { SSEBroker } from '../../src/services/sseBroker.js';

const TEST_API_KEY = 'test-api-key-123456';

interface SSETestClient {
  events: Array<{ id?: string; event?: string; data: string }>;
  close: () => void;
  waitForEvent: (eventName: string, predicate?: (data: string) => boolean) => Promise<{
    id?: string;
    event?: string;
    data: string;
  }>;
}

function connectSSE(url: string, headers: Record<string, string> = {}): Promise<SSETestClient> {
  return new Promise((resolve, reject) => {
    const events: Array<{ id?: string; event?: string; data: string }> = [];
    const waiters: Array<() => void> = [];
    let buffer = '';

    const req = http.get(url, { headers }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Expected SSE 200, got ${res.statusCode}`));
        return;
      }

      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        buffer += chunk;
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          if (!frame.trim() || frame.startsWith(':')) continue;
          let id: string | undefined;
          let event: string | undefined;
          const dataLines: string[] = [];

          for (const line of frame.split('\n')) {
            if (line.startsWith('id:')) id = line.slice(3).trim();
            else if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }

          if (dataLines.length > 0) {
            events.push({ id, event, data: dataLines.join('\n') });
            for (const notify of waiters.splice(0)) notify();
          }
        }
      });

      const client: SSETestClient = {
        events,
        close: () => req.destroy(),
        waitForEvent: (eventName, predicate) => {
          const check = () =>
            events.find(
              (ev) => ev.event === eventName && (!predicate || predicate(ev.data)),
            );

          const existing = check();
          if (existing) return Promise.resolve(existing);

          return new Promise((resWait, rejWait) => {
            const timeout = setTimeout(() => {
              rejWait(new Error(`Timed out waiting for SSE event "${eventName}"`));
            }, 3000);

            const onData = () => {
              const found = check();
              if (found) {
                clearTimeout(timeout);
                resWait(found);
              } else {
                waiters.push(onData);
              }
            };
            waiters.push(onData);
          });
        },
      };

      resolve(client);
    });

    req.on('error', (err) => {
      // Ignore intentional destroy after test cleanup
      if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
        reject(err);
      }
    });
  });
}

async function createTestHarness() {
  const memDb = newDb();
  memDb.public.registerFunction({
    name: 'gen_random_uuid',
    returns: DataType.uuid,
    implementation: () => randomUUID(),
    impure: true,
  });

  const pgAdapter = memDb.adapters.createPg();
  const pool = new pgAdapter.Pool() as unknown as QueryExecutor;
  await runMigrations(pool);

  const repository = new PostgresNotificationRepository(pool);
  return createApp({
    repository,
    apiKey: TEST_API_KEY,
    corsOrigin: '*',
    heartbeatMs: 60_000,
  });
}

describe('Notifications API & SSE Integration (PostgreSQL + Express)', () => {
  let sseBroker: SSEBroker;
  let server: http.Server | null = null;
  let openClients: SSETestClient[] = [];

  beforeEach(() => {
    openClients = [];
  });

  afterEach(async () => {
    for (const c of openClients) c.close();
    sseBroker?.closeAll();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it('returns healthy status from GET /health with database and SSE metrics', async () => {
    const instance = await createTestHarness();
    sseBroker = instance.sseBroker;

    const res = await request(instance.app).get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'connected');
    assert.deepEqual(res.body.sse, { activeUsers: 0, activeConnections: 0 });
  });

  it('enforces API key authentication and payload validation on POST /notify', async () => {
    const instance = await createTestHarness();
    sseBroker = instance.sseBroker;

    const missingKey = await request(instance.app).post('/notify').send({
      userId: 'user-1',
      title: 'Test',
      message: 'Body',
      type: 'info',
    });
    assert.equal(missingKey.status, 401);

    const badKey = await request(instance.app)
      .post('/notify')
      .set('X-API-Key', 'wrong-key')
      .send({
        userId: 'user-1',
        title: 'Test',
        message: 'Body',
        type: 'info',
      });
    assert.equal(badKey.status, 403);

    const badBody = await request(instance.app)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-1',
        title: '',
        message: 'Body',
        type: 'unknown_type',
      });
    assert.equal(badBody.status, 400);
    assert.equal(badBody.body.error.code, 'VALIDATION_ERROR');
  });

  it('persists notifications in PostgreSQL, tracks unreadCount, and supports mark-as-read & mark-all-read', async () => {
    const instance = await createTestHarness();
    sseBroker = instance.sseBroker;

    const create1 = await request(instance.app)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-1',
        title: 'First Alert',
        message: 'Check logs',
        type: 'warning',
      });
    assert.equal(create1.status, 201);
    const id1 = create1.body.notification.id as string;

    const create2 = await request(instance.app)
      .post('/notify')
      .set('Authorization', `Bearer ${TEST_API_KEY}`)
      .send({
        userId: 'user-1',
        title: 'Second Alert',
        message: 'Deploy failed',
        type: 'error',
      });
    assert.equal(create2.status, 201);

    await request(instance.app)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-2',
        title: 'Other User',
        message: 'Isolated notification',
        type: 'info',
      });

    const list1 = await request(instance.app).get('/notifications?userId=user-1');
    assert.equal(list1.status, 200);
    assert.equal(list1.body.unreadCount, 2);
    assert.equal(list1.body.notifications.length, 2);
    assert.equal(list1.body.notifications[0].title, 'Second Alert');

    // Cross-user mark-as-read must return 404
    const crossUserRead = await request(instance.app)
      .patch(`/notifications/${id1}/read`)
      .send({ userId: 'user-2' });
    assert.equal(crossUserRead.status, 404);

    // Valid mark-as-read
    const markOne = await request(instance.app)
      .patch(`/notifications/${id1}/read`)
      .send({ userId: 'user-1' });
    assert.equal(markOne.status, 200);
    assert.equal(markOne.body.notification.isRead, true);
    assert.equal(markOne.body.unreadCount, 1);

    // Mark all read for user-1 does not touch user-2
    const markAll = await request(instance.app)
      .patch('/notifications/read-all')
      .send({ userId: 'user-1' });
    assert.equal(markAll.status, 200);
    assert.equal(markAll.body.updatedCount, 1);
    assert.equal(markAll.body.unreadCount, 0);

    const listUser2 = await request(instance.app).get('/notifications?userId=user-2');
    assert.equal(listUser2.body.unreadCount, 1);
  });

  it('broadcasts real-time SSE notifications to multiple tabs and syncs read state', async () => {
    const instance = await createTestHarness();
    sseBroker = instance.sseBroker;

    server = instance.app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const tab1 = await connectSSE(`${baseUrl}/notifications/stream?userId=user-1`);
    const tab2 = await connectSSE(`${baseUrl}/notifications/stream?userId=user-1`);
    const otherUserTab = await connectSSE(`${baseUrl}/notifications/stream?userId=user-2`);
    openClients.push(tab1, tab2, otherUserTab);

    await Promise.all([
      tab1.waitForEvent('connected'),
      tab2.waitForEvent('connected'),
      otherUserTab.waitForEvent('connected'),
    ]);

    const res = await request(baseUrl)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-1',
        title: 'Multi-Tab Broadcast',
        message: 'Both tabs should receive this instantly',
        type: 'success',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.deliveredConnections, 2);

    const [ev1, ev2] = await Promise.all([
      tab1.waitForEvent('notification'),
      tab2.waitForEvent('notification'),
    ]);

    const parsed1 = JSON.parse(ev1.data) as { id: string; title: string };
    const parsed2 = JSON.parse(ev2.data) as { id: string; title: string };
    assert.equal(parsed1.title, 'Multi-Tab Broadcast');
    assert.equal(parsed2.id, parsed1.id);
    assert.equal(
      otherUserTab.events.some((e) => e.event === 'notification'),
      false,
    );

    // Verify read-sync broadcasts across tabs
    await request(baseUrl)
      .patch(`/notifications/${parsed1.id}/read`)
      .send({ userId: 'user-1' });

    const [readSync1, readSync2] = await Promise.all([
      tab1.waitForEvent('notification:read'),
      tab2.waitForEvent('notification:read'),
    ]);
    assert.equal(JSON.parse(readSync1.data).unreadCount, 0);
    assert.equal(JSON.parse(readSync2.data).id, parsed1.id);
  });

  it('replays missed notifications when reconnecting with Last-Event-ID', async () => {
    const instance = await createTestHarness();
    sseBroker = instance.sseBroker;

    server = instance.app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const first = await request(baseUrl)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({ userId: 'user-1', title: 'Event 1', message: 'Before disconnect', type: 'info' });
    const firstSeq = first.body.notification.seq as number;

    await request(baseUrl)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({ userId: 'user-1', title: 'Event 2', message: 'While offline', type: 'info' });

    const reconnected = await connectSSE(`${baseUrl}/notifications/stream?userId=user-1`, {
      'Last-Event-ID': String(firstSeq),
    });
    openClients.push(reconnected);

    const replayed = await reconnected.waitForEvent('notification');
    assert.equal(JSON.parse(replayed.data).title, 'Event 2');
  });

  it('updates and deletes notifications in PostgreSQL and broadcasts real-time SSE sync events', async () => {
    const instance = await createTestHarness();
    sseBroker = instance.sseBroker;

    server = instance.app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const tab1 = await connectSSE(`${baseUrl}/notifications/stream?userId=user-1`);
    const tab2 = await connectSSE(`${baseUrl}/notifications/stream?userId=user-1`);
    openClients.push(tab1, tab2);

    await Promise.all([tab1.waitForEvent('connected'), tab2.waitForEvent('connected')]);

    const created = await request(baseUrl)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-1',
        title: 'Initial Title',
        message: 'Initial body',
        type: 'info',
      });
    const id1 = created.body.notification.id as string;

    const created2 = await request(baseUrl)
      .post('/notify')
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-1',
        title: 'Second Title',
        message: 'Second body',
        type: 'warning',
      });
    const id2 = created2.body.notification.id as string;

    // PATCH update requires API key
    const unauthUpdate = await request(baseUrl)
      .patch(`/notifications/${id1}`)
      .send({ userId: 'user-1', title: 'Blocked' });
    assert.equal(unauthUpdate.status, 401);

    const updated = await request(baseUrl)
      .patch(`/notifications/${id1}`)
      .set('X-API-Key', TEST_API_KEY)
      .send({
        userId: 'user-1',
        title: 'Updated Title',
        type: 'success',
      });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.notification.title, 'Updated Title');
    assert.equal(updated.body.notification.type, 'success');

    const [upd1, upd2] = await Promise.all([
      tab1.waitForEvent('notification:updated'),
      tab2.waitForEvent('notification:updated'),
    ]);
    assert.equal(JSON.parse(upd1.data).notification.title, 'Updated Title');
    assert.equal(JSON.parse(upd2.data).notification.title, 'Updated Title');

    // DELETE single notification
    const delRes = await request(baseUrl).delete(`/notifications/${id1}?userId=user-1`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.id, id1);
    assert.equal(delRes.body.unreadCount, 1);

    const [del1, del2] = await Promise.all([
      tab1.waitForEvent('notification:deleted'),
      tab2.waitForEvent('notification:deleted'),
    ]);
    assert.equal(JSON.parse(del1.data).id, id1);
    assert.equal(JSON.parse(del2.data).unreadCount, 1);

    // DELETE all remaining notifications
    const clearRes = await request(baseUrl).delete(`/notifications?userId=user-1`);
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.body.deletedCount, 1);
    assert.equal(clearRes.body.unreadCount, 0);

    const [clr1, clr2] = await Promise.all([
      tab1.waitForEvent('notification:cleared'),
      tab2.waitForEvent('notification:cleared'),
    ]);
    assert.equal(JSON.parse(clr1.data).deletedCount, 1);
    assert.equal(JSON.parse(clr2.data).unreadCount, 0);

    const afterClear = await request(baseUrl).get('/notifications?userId=user-1');
    assert.equal(afterClear.body.notifications.length, 0);
    assert.equal(afterClear.body.unreadCount, 0);
    assert.ok(id2);
  });
});
