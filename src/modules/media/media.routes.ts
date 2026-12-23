import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { getImageKitAuth } from '../../lib/imagekit.js';
export const mediaRouter = Router();
mediaRouter.get('/imagekit-auth', requireAuth, requireRole('provider', 'admin'), (_req, res) =>
  res.json(getImageKitAuth()),
);
