import { db } from '@ignite/db';
import { startBoss, stopBoss } from './boss';
import { startCompanyJobs } from './companies';
import { startDocumentJobs } from './documents';
import { startEvaluationJobs } from './evaluations';
import { startNoticeJobs } from './notices';
import { startTenderJobs } from './tenders';

await startBoss();
await startNoticeJobs();
await startDocumentJobs();
await startTenderJobs();
await startCompanyJobs();
await startEvaluationJobs();
console.info('[worker] started');

const shutdown = async (signal: NodeJS.Signals) => {
    console.info(`[worker] ${signal}: stopping`);
    await stopBoss().catch(error => console.error('[worker] stop failed', error));
    // pg-boss leaves the client it was handed open
    await db.$client.close();
    process.exit(0);
};

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
