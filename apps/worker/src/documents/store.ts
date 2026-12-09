import { resolve } from 'node:path';

// docker-compose sets DOCUMENTS_DIR and TIKA_URL; a local run keeps the store in the repo's data/ folder
export const documentsDir = process.env['DOCUMENTS_DIR'] ?? resolve(import.meta.dir, '../../../../data/documents');

export const tikaUrl = process.env['TIKA_URL'] ?? 'http://localhost:9998';
