import { Hono } from 'hono'
import { searchSets, seedSearchSets } from './searchSets';

await seedSearchSets();

const app = new Hono().basePath('/api')
    .get('/health', c => c.json({ ok: true }))
    .route('/search-sets', searchSets)

export type AppType = typeof app;

export default {
    port: Number(process.env.PORT ?? 5000),
    fetch: app.fetch
};
