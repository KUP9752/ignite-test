// a third of German notices give 0, 1 or a negative value to keep the real one to themselves
/** The amount a notice gives, or undefined when it gives none or a stand-in. */
export const knownAmount = (raw: unknown): number | undefined => {
    const parsed = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 1 ? parsed : undefined;
};
