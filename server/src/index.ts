import { createApp, ensureInitialized } from './app.js';
import { env } from './config/env.js';

async function start() {
  await ensureInitialized();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`Roots & Branches server listening on http://localhost:${env.port}`);
  });
}

void start();
