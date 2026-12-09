import { unique } from 'remeda';

/**
 * CPV codes as eight digits, without the check digit, as search sets compare them.
 * National notices give a division alone: "45" is "45000000".
 */
export const cpvCodes = (codes: readonly string[]) =>
    unique(
        codes
            .map(code => code.trim())
            .filter(code => /^\d{2,8}(-\d)?$/.test(code))
            .map(code => code.replace(/-\d$/, '').padEnd(8, '0')),
    );
