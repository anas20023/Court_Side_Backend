import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import * as service from './dashboard.service.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/stats', async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
    const data = await service.getStats(req.user.id);
    return res.json(data);
});
