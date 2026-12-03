import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { Response } from 'express';
import { SSEBroker } from '../../src/services/sseBroker.js';

interface MockResponse {
  res: Response;
  chunks: string[];
  headers: Record<string, string>;
  ended: boolean;
}

function createMockSSEResponse(): MockResponse {
  const chunks: string[] = [];
  const headers: Record<string, string> = {};
  const mock: MockResponse = {
    chunks,
    headers,
    ended: false,
    res: null as unknown as Response,
  };

  mock.res = {
    writableEnded: false,
    destroyed: false,
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    flushHeaders() {},
    write(chunk: string) {
      chunks.push(chunk);
      return true;
    },
    end() {
      mock.ended = true;
      (mock.res as unknown as { writableEnded: boolean }).writableEnded = true;
    },
  } as unknown as Response;

  return mock;
}

describe('SSEBroker', () => {
  let broker: SSEBroker;

  afterEach(() => {
    broker?.closeAll();
  });

  it('registers multiple tabs per user and broadcasts only to that user', () => {
    broker = new SSEBroker({ heartbeatMs: 60_000 });
    const tab1 = createMockSSEResponse();
    const tab2 = createMockSSEResponse();
    const otherUserTab = createMockSSEResponse();

    broker.registerClient('user-a', tab1.res);
    broker.registerClient('user-a', tab2.res);
    broker.registerClient('user-b', otherUserTab.res);

    assert.equal(tab1.headers['content-type'], 'text/event-stream; charset=utf-8');
    assert.equal(tab1.headers['x-accel-buffering'], 'no');

    const delivered = broker.publishToUser(
      'user-a',
      'notification',
      { id: 'n1', title: 'Hello' },
      7,
    );

    assert.equal(delivered, 2);
    assert.equal(tab1.chunks.some((c) => c.includes('id: 7') && c.includes('"n1"')), true);
    assert.equal(tab2.chunks.some((c) => c.includes('id: 7') && c.includes('"n1"')), true);
    assert.equal(otherUserTab.chunks.some((c) => c.includes('"n1"')), false);

    assert.deepEqual(broker.getStats(), { activeUsers: 2, activeConnections: 3 });
  });

  it('evicts the oldest connection when maxConnectionsPerUser is exceeded', () => {
    broker = new SSEBroker({ heartbeatMs: 60_000, maxConnectionsPerUser: 2 });
    const c1 = createMockSSEResponse();
    const c2 = createMockSSEResponse();
    const c3 = createMockSSEResponse();

    broker.registerClient('user-a', c1.res);
    broker.registerClient('user-a', c2.res);
    broker.registerClient('user-a', c3.res);

    assert.equal(c1.ended, true);
    assert.equal(c2.ended, false);
    assert.equal(c3.ended, false);
    assert.equal(broker.getUserConnectionCount('user-a'), 2);
  });

  it('cleans up client tracking on unregisterClient', () => {
    broker = new SSEBroker({ heartbeatMs: 60_000 });
    const c1 = createMockSSEResponse();
    const client = broker.registerClient('user-x', c1.res);

    assert.equal(broker.getUserConnectionCount('user-x'), 1);
    broker.unregisterClient(client);
    assert.equal(broker.getUserConnectionCount('user-x'), 0);
    assert.deepEqual(broker.getStats(), { activeUsers: 0, activeConnections: 0 });
  });
});
