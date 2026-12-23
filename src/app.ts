import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

import { env } from './config/env.js';
import { router } from './routes.js';
import { errorHandler } from './middlewares/error.js';
import { requestLogger } from './middlewares/logger.js';

export const app = express();

app.use(helmet());

app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: false,
  }),
);

app.use(express.json());

app.use(
  express.urlencoded({
    extended: true,
  }),
);

app.use(requestLogger);

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
  });
});

app.use('/api/v1', router);

app.use(errorHandler);
