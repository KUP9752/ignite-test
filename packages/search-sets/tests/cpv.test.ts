import { describe, expect, test } from 'bun:test';
import { cpvPrefix, normalizeCpvCode } from '../src/cpv';

describe('normalizeCpvCode', () => {
    test.each([
        ['73000000-2', '73000000'],
        ['73000000', '73000000'],
        ['733', '73300000'],
    ])('%s is %s', (code, normalized) => {
        expect(normalizeCpvCode(code)).toBe(normalized);
    });
});

describe('cpvPrefix', () => {
    test.each([
        ['73000000', '73'],
        ['73300000', '733'],
        ['45212000', '45212'],
        ['03000000', '03'],
        ['30000000', '30'],
        ['73000000-2', '73'],
    ])('%s covers the codes starting %s', (code, prefix) => {
        expect(cpvPrefix(code)).toBe(prefix);
    });
});
