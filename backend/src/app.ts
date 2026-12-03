import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { createApiKeyAuth } from './middleware/apiKeyAuth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import type { NotificationRepository } from './repositories/notificationRepository.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createNotificationRouter } from './routes/notificationRoutes.js';
import { createNotifyRouter } from './routes/notifyRoutes.js';
import { NotificationService } from './services/notificationService.js';
import { SSEBroker } from './services/sseBroker.js';

export interface CreateAppDependencies {
  repository: NotificationRepository;
  sseBroker?: SSEBroker;
  apiKey: string;
  corsOrigin: string;
  heartbeatMs?: number;
  maxConnectionsPerUser?: number;
}

export interface AppInstance {
  app: Express;
  sseBroker: SSEBroker;
  notificationService: NotificationService;
}

export function createApp(deps: CreateAppDependencies): AppInstance {
  const app = express();

  const sseBroker =
    deps.sseBroker ??
    new SSEBroker({
      heartbeatMs: deps.heartbeatMs,
      maxConnectionsPerUser: deps.maxConnectionsPerUser,
    });

  const notificationService = new NotificationService(deps.repository, sseBroker);
  const apiKeyAuth = createApiKeyAuth(deps.apiKey);

  const allowedOrigins = deps.corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    helmet({
      // Allow cross-origin EventSource connections when frontend & backend are on different origins
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: allowedOrigins.includes('*') ? true : allowedOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'Last-Event-ID', 'X-Request-Id'],
    }),
  );
  app.use(requestContext);
  app.use(express.json({ limit: '64kb' }));

  app.use(createHealthRouter(deps.repository, sseBroker));
  app.use(createNotifyRouter(notificationService, apiKeyAuth));
  app.use(createNotificationRouter(notificationService, sseBroker, apiKeyAuth));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, sseBroker, notificationService };
}
