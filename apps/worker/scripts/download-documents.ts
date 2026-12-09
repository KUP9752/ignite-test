import { and, db, documentLink, eq, inArray } from '@ignite/db';
import { downloadPage, platformFetchers } from '@ignite/documents';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
    options: {
        out: { type: 'string', default: resolve(import.meta.dir, '../../../downloads') },
        platform: { type: 'string', multiple: true, default: platformFetchers.map(({ platform }) => platform) },
        limit: { type: 'string', default: '20' },
    },
});

const pages = await db
    .select({ platform: documentLink.platform, host: documentLink.host, tenderKey: documentLink.tenderKey, url: documentLink.url })
    .from(documentLink)
    .where(and(inArray(documentLink.platform, values.platform), eq(documentLink.status, 'pending')))
    .orderBy(documentLink.createdAt)
    .limit(Number(values.limit));

console.info(`[documents.download] ${pages.length} pages to ${values.out}`);

// one page at a time, to go easy on the platforms
for (const page of pages) {
    const name = `${page.platform} ${page.host} ${page.tenderKey}`;
    try {
        const result = await downloadPage(page, values.out);
        console.info(result.status === 'ok'
            ? `${name}: ${result.downloaded} downloaded (${(result.bytes / 1e6).toFixed(1)} MB), ${result.kept} kept`
            : `${name}: ${result.status}`);
    } catch (error) {
        console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
}

await db.$client.close();
