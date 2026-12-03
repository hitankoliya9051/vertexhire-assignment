import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../src/domain/errors.js';
import { createApiKeyAuth } from '../../src/middleware/apiKeyAuth.js';

function createMockRequest(headers: Record<string, string>): Request {
  const normalized = new Map<string, string>();
  for (const [k, v] of Object.entries(headers)) {
    normalized.set(k.toLowerCase(), v);
  }
  return {
    header: (name: string) => normalized.get(name.toLowerCase()),
  } as unknown as Request;
}

function runMiddleware(
  middleware: ReturnType<typeof createApiKeyAuth>,
  headers: Record<string, string>,
): unknown {
  let capturedError: unknown = null;
  let calledNextCleanly = false;
  const next: NextFunction = (err?: unknown) => {
    if (err !== undefined) {
      capturedError = err;
    } else {
      calledNextCleanly = true;
    }
  };

  middleware(createMockRequest(headers), {} as Response, next);
  return calledNextCleanly ? 'NEXT' : capturedError;
}

describe('createApiKeyAuth middleware', () => {
  const middleware = createApiKeyAuth('super-secret-key-123');

  it('returns UnauthorizedError (401) when no API key is provided', () => {
    const result = runMiddleware(middleware, {});
    assert.ok(result instanceof UnauthorizedError);
    assert.equal(result.statusCode, 401);
  });

  it('returns ForbiddenError (403) when X-API-Key does not match', () => {
    const result = runMiddleware(middleware, { 'x-api-key': 'wrong-key' });
    assert.ok(result instanceof ForbiddenError);
    assert.equal(result.statusCode, 403);
  });

  it('allows requests with matching X-API-Key header', () => {
    const result = runMiddleware(middleware, { 'x-api-key': 'super-secret-key-123' });
    assert.equal(result, 'NEXT');
  });

  it('allows requests with matching Authorization Bearer token', () => {
    const result = runMiddleware(middleware, {
      authorization: 'Bearer super-secret-key-123',
    });
    assert.equal(result, 'NEXT');
  });
});
