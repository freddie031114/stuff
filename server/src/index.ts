import Fastify from 'fastify';
import { APP_NAME } from '@town/shared';

const port = Number(process.env.PORT ?? 8787);
const app = Fastify({ logger: false });
app.get('/api/health', async () => ({ ok: true, app: APP_NAME }));
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
console.log(`[server] ${APP_NAME} listening on :${port}`);
