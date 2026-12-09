import { sendJob, workQueue } from '../boss';
import { assignCompanies } from './assign';

/** Works the company queue, and matches now whatever was read before the worker started. */
export const startCompanyJobs = async () => {
    await workQueue('companies.assign', {}, assignCompanies);
    await sendJob('companies.assign', {}, { singletonKey: 'companies' });
};
