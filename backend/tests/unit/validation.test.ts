import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createNotificationSchema,
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from '../../src/validation/notificationSchemas.js';

describe('Notification validation schemas', () => {
  it('accepts and trims a valid POST /notify payload', () => {
    const parsed = createNotificationSchema.parse({
      userId: '  user-123  ',
      title: '  Build Passed  ',
      message: '  All checks green.  ',
      type: 'success',
      metadata: { buildId: 42 },
    });

    assert.equal(parsed.userId, 'user-123');
    assert.equal(parsed.title, 'Build Passed');
    assert.equal(parsed.message, 'All checks green.');
    assert.equal(parsed.type, 'success');
    assert.deepEqual(parsed.metadata, { buildId: 42 });
  });

  it('rejects unsupported notification types', () => {
    const result = createNotificationSchema.safeParse({
      userId: 'user-1',
      title: 'Hello',
      message: 'World',
      type: 'critical',
    });

    assert.equal(result.success, false);
  });

  it('rejects blank title or message after trimming', () => {
    const result = createNotificationSchema.safeParse({
      userId: 'user-1',
      title: '   ',
      message: 'Valid message',
      type: 'info',
    });

    assert.equal(result.success, false);
  });

  it('coerces and validates list query pagination parameters', () => {
    const parsed = listNotificationsQuerySchema.parse({
      userId: 'user-99',
      limit: '20',
      offset: '5',
      unreadOnly: 'true',
    });

    assert.equal(parsed.userId, 'user-99');
    assert.equal(parsed.limit, 20);
    assert.equal(parsed.offset, 5);
    assert.equal(parsed.unreadOnly, true);
  });

  it('validates notification UUID route parameter', () => {
    assert.equal(
      notificationIdParamsSchema.safeParse({ id: 'not-a-uuid' }).success,
      false,
    );
    assert.equal(
      notificationIdParamsSchema.safeParse({
        id: '550e8400-e29b-41d4-a716-446655440000',
      }).success,
      true,
    );
  });
});
