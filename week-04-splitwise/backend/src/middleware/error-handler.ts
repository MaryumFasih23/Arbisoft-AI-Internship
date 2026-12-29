import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { AppError, conflict, notFound } from '../lib/errors';
import { logger } from '../lib/logger';

export const notFoundHandler: RequestHandler = () => {
  throw notFound();
};

function fromZodError(error: ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path.join('.') || 'body';
    fields[field] ??= issue.message;
  }
  return new AppError(400, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fields);
}

// Body parser errors carry an HTTP status and are safe to report by type.
function fromBodyParserError(error: Error) {
  if (!('type' in error)) return undefined;
  if (error.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.');
  }
  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  }
  return undefined;
}

// Covers races that pass the service checks and are stopped by a database constraint.
function fromPrismaError(error: Prisma.PrismaClientKnownRequestError) {
  if (error.code === 'P2002') return conflict('ALREADY_EXISTS', 'This record already exists.');
  if (error.code === 'P2025') return notFound();
  // The transaction waited too long for a connection or a lock, and nothing was saved.
  if (error.code === 'P2028') {
    return new AppError(503, 'BUSY', 'The server is busy. Please try again in a moment.');
  }
  return undefined;
}

function toAppError(error: unknown) {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) return fromZodError(error);
  if (error instanceof Prisma.PrismaClientKnownRequestError) return fromPrismaError(error);
  if (error instanceof Error) return fromBodyParserError(error);
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const appError = toAppError(error);
  if (!appError) logger.error({ err: error, requestId: req.id }, 'Unhandled request error');

  const { status, code, message, fields } =
    appError ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  res.status(status).json({ error: { code, message, fields } });
};
