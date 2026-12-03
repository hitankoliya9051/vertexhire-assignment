import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../domain/errors.js';

function constantTimeEquals(provided: string, expected: string): boolean {
  // Hashing both inputs ensures equal-length buffers so timingSafeEqual never leaks length
  const providedHash = createHash('sha256').update(provided).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

function extractApiKey(req: Request): string | null {
  const xApiKey = req.header('x-api-key');
  if (xApiKey && xApiKey.trim().length > 0) {
    return xApiKey.trim();
  }

  const authHeader = req.header('authorization');
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  return null;
}

export function createApiKeyAuth(expectedApiKey: string) {
  return function apiKeyAuth(req: Request, _res: Response, next: NextFunction): void {
    const provided = extractApiKey(req);
    if (!provided) {
      next(new UnauthorizedError('Missing API key. Provide X-API-Key or Authorization: Bearer <key>.'));
      return;
    }

    if (!constantTimeEquals(provided, expectedApiKey)) {
      next(new ForbiddenError('Invalid API key.'));
      return;
    }

    next();
  };
}
