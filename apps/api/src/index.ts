import { Hono } from 'hono'
import { companies } from './companies';
import { searchSets, seedSearchSets } from './searchSets';
import { tenders } from './tenders';

await seedSearchSets();

const app = new Hono().basePath('/api')
    .get('/health', c => c.json({ ok: true }))
    .route('/search-sets', searchSets)
    .route('/tenders', tenders)
    .route('/companies', companies)

export type AppType = typeof app;

export default {
    port: Number(process.env.PORT ?? 5000),
    fetch: app.fetch
};
