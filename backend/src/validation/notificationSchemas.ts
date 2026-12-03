import { z } from 'zod';
import { NOTIFICATION_TYPES } from '../domain/notification.js';

const userIdField = z
  .string({ required_error: 'userId is required' })
  .trim()
  .min(1, 'userId cannot be empty')
  .max(128, 'userId cannot exceed 128 characters');

const titleField = z
  .string({ required_error: 'title is required' })
  .trim()
  .min(1, 'title cannot be empty')
  .max(200, 'title cannot exceed 200 characters');

const messageField = z
  .string({ required_error: 'message is required' })
  .trim()
  .min(1, 'message cannot be empty')
  .max(2000, 'message cannot exceed 2000 characters');

const typeField = z.enum(NOTIFICATION_TYPES, {
  errorMap: () => ({
    message: `type must be one of: ${NOTIFICATION_TYPES.join(', ')}`,
  }),
});

export const createNotificationSchema = z.object({
  userId: userIdField,
  title: titleField,
  message: messageField,
  type: typeField,
  metadata: z.record(z.unknown()).optional(),
});

export const updateNotificationSchema = z
  .object({
    userId: userIdField,
    title: titleField.optional(),
    message: messageField.optional(),
    type: typeField.optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.message !== undefined ||
      data.type !== undefined ||
      data.metadata !== undefined,
    { message: 'At least one field (title, message, type, metadata) must be provided' },
  );

export const userIdQuerySchema = z.object({
  userId: z
    .string({ required_error: 'userId query parameter is required' })
    .trim()
    .min(1, 'userId cannot be empty')
    .max(128, 'userId cannot exceed 128 characters'),
});

export const listNotificationsQuerySchema = userIdQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});

export const notificationIdParamsSchema = z.object({
  id: z.string().uuid('Notification id must be a valid UUID'),
});

export const markReadBodySchema = z.object({
  userId: userIdField,
});
