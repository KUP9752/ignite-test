import { Hono } from 'hono'

const app = new Hono().basePath('/api')
    .get('/health', c => c.json({ ok: true }))

export type AppType = typeof app;

export default {
    port: Number(process.env.PORT ?? 5000),
    fetch: app.fetch 
};
