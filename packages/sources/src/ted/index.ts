import { search } from './gen/sdk.gen';
import type { PublicExpertSearchRequestV1 } from './gen/types.gen';

export { tedApiHost } from './hey-api';
export type { ExpertSearchResponse, NoticeResponse, PublicExpertSearchRequestV1 } from './gen/types.gen';

// query fields on ted
export type TedField = PublicExpertSearchRequestV1['fields'][number];

// export the ted operations I'll use
export const tedClient = {
    notices: {
        search,
    },
};
