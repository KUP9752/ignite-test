import { expect, test } from 'bun:test';
import * as v from 'valibot';
import { searchSetKey } from '../src/definition';
import { readDefinitionFiles } from '../src/files';
import { parseSearchSetDefinition } from '../src/parse';

const files = await readDefinitionFiles();

test('there are definitions to check', () => {
    expect(files.map(file => file.key)).toContain('forschungszulage');
});

test.each(files)('$key is named by a key and parses to a definition that parses to itself', ({ key, input }) => {
    expect(v.is(searchSetKey, key)).toBe(true);

    const first = parseSearchSetDefinition(input);
    expect(first).toMatchObject({ ok: true });
    if (!first.ok) return;

    expect(parseSearchSetDefinition(first.definition)).toEqual(first);
});
