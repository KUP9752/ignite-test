import { isNullish } from 'remeda';
import type { SourceAdapter } from './adapter';
import { oeffentlichevergabeAdapter } from './oeffentlichevergabe';
import { tedAdapter } from './ted';

/** Every source the register loads notices from. */
export const sourceAdapters: readonly SourceAdapter[] = [tedAdapter, oeffentlichevergabeAdapter];

export const sourceAdapter = (source: string): SourceAdapter => {
    const adapter = sourceAdapters.find(candidate => candidate.source === source);
    if (isNullish(adapter)) throw new Error(`No source adapter named '${source}'`);
    return adapter;
};
