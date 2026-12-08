import { defineConfig } from '@hey-api/openapi-ts';

/** The parts of a spec schema the patches below read and rewrite. */
type SchemaNode = {
    type?: unknown;
    enum?: unknown[];
    example?: unknown;
    items?: unknown;
    properties?: Record<string, SchemaNode>;
    additionalProperties?: unknown;
};

// full spec under: https://api.ted.europa.eu/swagger-ui/index.html
export default defineConfig({
    input: 'https://api.ted.europa.eu/api-v3.yaml',
    output: 'src/ted/gen',
    parser: {
        filters: {
            operations: {
                include: [
                    'POST /v3/notices/search',
                ],
            },
        },
        patch: {
            schemas: {
                // the api expects the fields as string, but works only on array of strings passed in
                // make into an array of known field names 
                PublicExpertSearchRequestV1: spec => {
                    const fields = (spec as SchemaNode).properties?.['fields'];
                    if (!fields?.enum) return;
                    fields.items = { type: 'string', enum: fields.enum };
                    delete fields.enum;
                    delete fields.example;
                },
                // api keys multilingual fields, language by code, so rewiring as a map of { [language: string]: ... }
                NoticeResponse: spec => {
                    for (const field of Object.values((spec as SchemaNode).properties ?? {})) {
                        const lang = field.properties?.['lang'];
                        if (!lang || Object.keys(field.properties ?? {}).length !== 1) continue;
                        field.additionalProperties = lang;
                        delete field.properties;
                    }
                },
            },
        },
    },
    plugins: [
        {
            name: '@hey-api/client-fetch',
            runtimeConfigPath: './src/ted/hey-api.ts',
        },
        '@hey-api/typescript',
        '@hey-api/sdk',
    ],
});
