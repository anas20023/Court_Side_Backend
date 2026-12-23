import type { RequestHandler } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/app-error.js';
const jwks = createRemoteJWKSet(new URL(env.AUTH_JWKS_URL));
export type AuthUser = {
  id: string;
  role: 'user' | 'player' | 'provider' | 'admin';
  email: string;
  name: string;
};
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const value = req.header('authorization');
    if (!value?.startsWith('Bearer ')) throw new AppError(401, 'Authentication required');
    const { payload } = await jwtVerify(value.slice(7), jwks, { algorithms: ['EdDSA', 'RS256'] });
    if (!payload.sub) throw new AppError(401, 'Invalid token');
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, email: true, name: true, banned: true },
    });
    if (!user || user.banned) throw new AppError(401, 'Invalid token');
    req.user = user as AuthUser;
    next();
  } catch (error) {
    next(error instanceof AppError ? error : new AppError(401, 'Invalid token'));
  }
};
export const requireRole =
  (...roles: AuthUser['role'][]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role))
      return next(new AppError(403, 'Insufficient permissions'));
    next();
  };
