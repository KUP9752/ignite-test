import { satelliteFetcher } from './satellite';
import type { PlatformFetcher } from './types';

export * from './satellite';
export * from './types';

export const platformFetchers: readonly PlatformFetcher[] = [satelliteFetcher];

/** Undefined for a platform no fetcher reads yet, the generic one included. */
export const platformFetcher = (platform: string) =>
    platformFetchers.find(fetcher => fetcher.platform === platform);
