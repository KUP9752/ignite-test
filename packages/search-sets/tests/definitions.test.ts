import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { basename } from 'node:path';
import * as v from 'valibot';
import { searchSetKey } from '../src/definition';
import { parseSearchSetDefinition } from '../src/parse';

const definitionsDir = `${import.meta.dir}/../definitions`;
const files = Array.from(new Glob('*.json').scanSync(definitionsDir));

test('there are definitions to check', () => {
    expect(files).toContain('forschungszulage.json');
});

test.each(files)('%s is named by a key and parses to a definition that parses to itself', async file => {
    expect(v.is(searchSetKey, basename(file, '.json'))).toBe(true);

    const first = parseSearchSetDefinition(await Bun.file(`${definitionsDir}/${file}`).json());
    expect(first).toMatchObject({ ok: true });
    if (!first.ok) return;

    expect(parseSearchSetDefinition(first.definition)).toEqual(first);
});
