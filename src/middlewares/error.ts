import type { ErrorRequestHandler } from 'express';
import { AppError } from '../lib/app-error.js';
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error?.name === 'ZodError') {
    const details = error.issues.map((issue: { path: (string | number)[]; message: string }) => ({
      field: issue.path.length ? issue.path.join('.') : 'request',
      message: issue.message,
    }));
    return res.status(422).json({
      error: details
        .map((detail: { field: string; message: string }) => `${detail.field}: ${detail.message}`)
        .join(', '),
      details,
    });
  }
  if (error?.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Request body must contain valid JSON.' });
  const status = error instanceof AppError ? error.statusCode : 500;
  if (status >= 500) console.error(error);
  return res
    .status(status)
    .json({ error: status >= 500 ? 'Internal server error' : error.message });
};
