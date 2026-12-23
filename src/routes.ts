import { Router } from 'express';
import { courtRouter } from './modules/court/court.routes.js';
import { userRouter } from './modules/user/user.routes.js';
import { overviewRouter } from './modules/overview/overview.routes.js';
export const router = Router();
router.use('/courts', courtRouter);
router.use('/users', userRouter);
router.use('/overview', overviewRouter);
router.use('/', (req, res) => {
  res.send({
    message: 'Server is running',
  });
});
