import type { ErrorRequestHandler } from 'express';
import { AppError } from '../lib/app-error.js';
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error?.name === 'ZodError')
    return res.status(422).json({ error: 'Invalid request', details: error.issues });
  const status = error instanceof AppError ? error.statusCode : 500;
  if (status >= 500) console.error(error);
  return res
    .status(status)
    .json({ error: status >= 500 ? 'Internal server error' : error.message });
};
