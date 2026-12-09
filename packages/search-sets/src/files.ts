import { Glob } from 'bun';
import { basename } from 'node:path';

const definitionsDir = `${import.meta.dir}/../definitions`;

export const readDefinitionFiles = () =>
    Promise.all(
        Array.from(new Glob('*.json').scanSync(definitionsDir), async file => ({
            key: basename(file, '.json'),
            input: (await Bun.file(`${definitionsDir}/${file}`).json()) as unknown,
        })),
    );
