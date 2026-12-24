import { startEmailWorker } from './lib/mailer.js';
import { app } from './app.js';
import { env } from './config/env.js';
app.listen(env.PORT, () => {
  startEmailWorker();
  console.log(`CourtSide API listening on port ${env.PORT}`);
});
