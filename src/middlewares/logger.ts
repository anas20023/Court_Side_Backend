import type { RequestHandler } from 'express';

export const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = performance.now();

  res.on('finish', () => {
    const duration = Math.round(performance.now() - startedAt);
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.originalUrl;
    const user = req.user ? ` user=${req.user.id} role=${req.user.role}` : '';
    const size = res.getHeader('content-length');

    console.info(
      `[api] ${req.method} ${route} ${res.statusCode} ${duration}ms${size ? ` ${size}b` : ''}${user}`,
    );
  });

  next();
};
