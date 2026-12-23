import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import * as c from './court.controller.js';
export const courtRouter = Router();
courtRouter.get('/', c.list);
courtRouter.get('/:id', c.get);
courtRouter.post('/', requireAuth, requireRole('provider', 'admin'), c.create);
courtRouter.patch('/:id', requireAuth, requireRole('provider', 'admin'), c.update);
courtRouter.delete('/:id', requireAuth, requireRole('provider', 'admin'), c.remove);
