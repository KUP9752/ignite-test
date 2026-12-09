import { db, sql } from '@ignite/db';
import { groupBy, isEmpty } from 'remeda';

export type NewMatch = { tenderId: string; searchSetKey: string };

// a backfill matches thousands at once: the message names the first few of each set
const listed = 20;

const appUrl = () => process.env.APP_URL ?? 'http://localhost:5173';

/**
 * Tells of tenders that matched a set since the last run: in the log, and as { text } to
 * ALERT_WEBHOOK_URL when it is set, which Slack, Mattermost and Teams incoming webhooks take.
 */
export const sendAlerts = async (matches: readonly NewMatch[], setNames: ReadonlyMap<string, string>) => {
    if (isEmpty(matches)) return;

    const titles = new Map(((await db.execute(sql`
        select tn."tenderId", (array_agg(tn."notice"->>'title' order by r."publishedOn" desc) filter (where tn."notice" ? 'title'))[1] "title"
        from "tenderNotice" tn join "rawNotice" r on r."id" = tn."rawNoticeId"
        where tn."tenderId" in (${sql.join(matches.map(match => sql`${match.tenderId}::uuid`), sql`, `)})
        group by tn."tenderId"
    `)) as unknown as { tenderId: string; title: string | null }[]).map(row => [row.tenderId, row.title]));

    const sections = Object.entries(groupBy(matches, match => match.searchSetKey)).map(([setKey, setMatches]) => {
        const lines = setMatches.slice(0, listed).map(({ tenderId }) => `• ${titles.get(tenderId) ?? 'Untitled tender'}: ${appUrl()}/#/tenders/${tenderId}`);
        const more = setMatches.length > listed ? [`and ${setMatches.length - listed} more: ${appUrl()}/#/results?set=${setKey}`] : [];
        return [`${setMatches.length} new ${setMatches.length === 1 ? 'match' : 'matches'} for ${setNames.get(setKey) ?? setKey}`, ...lines, ...more].join('\n');
    });
    const text = sections.join('\n\n');
    console.info(`[evaluations.alert]\n${text}`);

    const webhook = process.env.ALERT_WEBHOOK_URL;
    if (!webhook) return;
    try {
        const response = await fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        if (!response.ok) console.warn(`[evaluations.alert] webhook answered ${response.status}`);
    } catch (error) {
        // an alert that can't be sent is not worth failing the run that found the matches
        console.warn(`[evaluations.alert] webhook failed: ${error instanceof Error ? error.message : error}`);
    }
};
