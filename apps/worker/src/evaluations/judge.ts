import Anthropic from '@anthropic-ai/sdk';
import type { Passage, SearchSetDefinition } from '@ignite/search-sets';
import { unique } from 'remeda';
import * as v from 'valibot';

type Judge = SearchSetDefinition['judge'];

export type JudgedAnswer = { questionId: string; answer: boolean; reason: string; passageIds: string[]; quote: string };

export type Verdict =
    | { ok: true; answers: JudgedAnswer[] }
    // the answer can't be used: asking again with the same passages would most likely give the same
    | { ok: false; error: string };

/** No judge can run: no credentials, or ones the API turns down. The run carries on without the judge. */
export class JudgeUnavailable extends Error {}

/** The API is busy or out of reach after the SDK's own retries; the tender is judged on a later run. */
export class JudgeBusy extends Error {}

const describeSource = ({ source }: Passage) =>
    source.kind === 'notice' ? `notice ${source.field}` : `document ${source.path}`;

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const system = (judge: Judge) => `You review German public procurement notices and their tender documents for a sales team.

${judge.instructions}

You get the tender's passages, each with an id, and questions about the contract they describe. Answer every question with yes or no. Answer yes only when the passages support it; when they say too little to tell, answer no. For each answer give the ids of the passages that best support it, at most three, and none when no passage bears on the question. Quote the one sentence from those passages that shows it best, copied word for word in its own language, or leave the quote empty when you cite none. Give the reason in one short English sentence.`;

const prompt = (judge: Judge, passages: readonly Passage[]) => {
    const tender = passages
        .map(passage => `<passage id="${passage.id}" source="${escapeXml(describeSource(passage))}">\n${escapeXml(passage.text)}\n</passage>`)
        .join('\n');
    const questions = judge.questions.map(({ id, question }) => `<question id="${id}">${escapeXml(question)}</question>`).join('\n');
    return `<tender>\n${tender}\n</tender>\n\n<questions>\n${questions}\n</questions>`;
};

// passage ids are checked here rather than listed in the schema: a schema per tender would be compiled anew for each request
const outputSchema = (judge: Judge) => ({
    type: 'object',
    properties: {
        answers: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    question: { type: 'string', enum: judge.questions.map(question => question.id) },
                    answer: { type: 'boolean' },
                    passages: { type: 'array', items: { type: 'string' } },
                    quote: { type: 'string' },
                    reason: { type: 'string' },
                },
                required: ['question', 'answer', 'passages', 'quote', 'reason'],
                additionalProperties: false,
            },
        },
    },
    required: ['answers'],
    additionalProperties: false,
});

const output = v.object({
    answers: v.array(v.object({ question: v.string(), answer: v.boolean(), passages: v.array(v.string()), quote: v.optional(v.string(), ''), reason: v.string() })),
});

/** Reads the judge's JSON into one answer per question, keeping only passage ids it was given. */
export const readVerdict = (judge: Judge, passages: readonly Passage[], json: string): Verdict => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(json);
    } catch {
        return { ok: false, error: 'The judge did not answer in JSON' };
    }
    const result = v.safeParse(output, parsed);
    if (!result.success) return { ok: false, error: `The judge's answer has the wrong shape: ${result.issues[0].message}` };

    const known = new Set(passages.map(passage => passage.id));
    const byQuestion = new Map(result.output.answers.map(answer => [answer.question, answer]));
    const missing = judge.questions.filter(question => !byQuestion.has(question.id)).map(question => question.id);
    if (missing.length > 0) return { ok: false, error: `The judge left out: ${missing.join(', ')}` };

    return {
        ok: true,
        answers: judge.questions.map(({ id }) => {
            const answer = byQuestion.get(id)!;
            return { questionId: id, answer: answer.answer, reason: answer.reason.trim(), passageIds: unique(answer.passages.filter(passageId => known.has(passageId))).slice(0, 3), quote: answer.quote.trim() };
        }),
    };
};

export type JudgeClient = { ask: (judge: Judge, passages: readonly Passage[]) => Promise<Verdict> };

/** A judge that asks Claude, with the credentials the SDK finds: ANTHROPIC_API_KEY or an `ant auth login` profile. */
export const claudeJudge = (client = new Anthropic()): JudgeClient => ({
    ask: async (judge, passages) => {
        let response: Anthropic.Message;
        try {
            response = await client.messages.create({
                model: judge.model,
                max_tokens: 8_000,
                system: system(judge),
                messages: [{ role: 'user', content: prompt(judge, passages) }],
                output_config: { effort: 'medium', format: { type: 'json_schema', schema: outputSchema(judge) } },
            });
        } catch (error) {
            if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError || error instanceof Anthropic.CredentialsError) {
                throw new JudgeUnavailable(error.message);
            }
            if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError || error instanceof Anthropic.APIConnectionError) {
                throw new JudgeBusy(error.message);
            }
            if (error instanceof Anthropic.APIError) return { ok: false, error: `${error.status ?? ''} ${error.message}`.trim() };
            throw error;
        }

        if (response.stop_reason === 'refusal') return { ok: false, error: `The judge declined: ${response.stop_details?.explanation ?? 'no reason given'}` };
        if (response.stop_reason === 'max_tokens') return { ok: false, error: 'The judge ran out of tokens' };

        const text = response.content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('');
        return readVerdict(judge, passages, text);
    },
});

/** The judge to use, or null when it is switched off with EVALUATION_JUDGE=off. */
export const configuredJudge = (): JudgeClient | null => (process.env.EVALUATION_JUDGE === 'off' ? null : claudeJudge());
