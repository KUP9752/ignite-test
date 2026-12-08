import type { PublicExpertSearchRequestV1 } from './gen/types.gen';

export { tedApiHost } from './hey-api';
export type { ExpertSearchResponse, NoticeResponse, PublicExpertSearchRequestV1 } from './gen/types.gen';
export { tedClient } from './client';
export { tedAdapter } from './adapter';

// query fields on ted
export type TedField = PublicExpertSearchRequestV1['fields'][number];
