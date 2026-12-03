import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .default('postgresql://notify_user:notify_secret_password@localhost:5432/notifications_db'),
  API_KEY: z.string().min(8, 'API_KEY must be at least 8 characters').default('dev-secret-api-key-change-in-production'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SSE_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  MAX_CONNECTIONS_PER_USER: z.coerce.number().int().min(1).max(100).default(20),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
