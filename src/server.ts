import { app } from './app.js';
import { env } from './config/env.js';
app.listen(env.PORT, () => console.log(`CourtSide API listening on port ${env.PORT}`));
