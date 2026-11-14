import { createApp } from './app.js';
import { loadConfig } from './config.js';

process.env.TZ = 'UTC';
const config = loadConfig();
const app = await createApp(config);
await app.listen(config.port, config.host);
