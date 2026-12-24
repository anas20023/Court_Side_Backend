import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import * as controller from './user.controller.js';

export const userRouter = Router();

userRouter.post('/provider-applications', requireAuth, controller.submitApplication);
userRouter.get('/provider-applications/me', requireAuth, controller.getMyApplication);
userRouter.get(
  '/provider-applications',
  requireAuth,
  requireRole('admin'),
  controller.listApplications,
);
userRouter.patch(
  '/provider-applications/:id',
  requireAuth,
  requireRole('admin'),
  controller.reviewApplication,
);
