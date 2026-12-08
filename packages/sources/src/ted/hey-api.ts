import type { CreateClientConfig } from './gen/client.gen';

// allow override for a mock version on tests
export const tedApiHost = process.env['TED_API_HOST'] ?? 'https://api.ted.europa.eu';

export const createClientConfig: CreateClientConfig = config => ({
    ...config,
    baseUrl: tedApiHost,
});
