import { describe, expect, test } from 'bun:test';
import { manifestHash } from '../src/manifest';

const files = [
    { path: 'address/A-1.pdf', version: 'A-1.pdf 06.12.2026 174,4 KB' },
    { path: 'misc/D-1.pdf', version: 'D-1.pdf 06.12.2026 35,5 KB' },
];

describe('manifestHash', () => {
    test('ignores the order files are listed in', () => {
        expect(manifestHash(files.toReversed())).toBe(manifestHash(files));
    });

    test('changes when a file is added, removed or shows a new version', () => {
        const hash = manifestHash(files);

        expect(manifestHash([...files, { path: 'misc/D-2.pdf' }])).not.toBe(hash);
        expect(manifestHash(files.slice(1))).not.toBe(hash);
        expect(manifestHash([files[0]!, { path: 'misc/D-1.pdf', version: 'D-1.pdf 09.12.2026 36,0 KB' }])).not.toBe(hash);
    });
});
