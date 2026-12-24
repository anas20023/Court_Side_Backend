import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import * as controller from './overview.controller.js';

export const overviewRouter = Router();

overviewRouter.get('/admin', requireAuth, requireRole('admin'), controller.admin);
overviewRouter.get('/provider', requireAuth, requireRole('provider'), controller.provider);
overviewRouter.get('/player', requireAuth, requireRole('player', 'user'), controller.player);
