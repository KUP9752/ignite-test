/** A CPV code as its eight digits, without the check digit: "73000000-2" and "73" are both "73000000". */
export const normalizeCpvCode = (code: string) => code.replace(/-\d$/, '').padEnd(8, '0');

// SEE: a trailing 0 means "no further level" in CPV, so a code stands for itself and every code under it
/** What every code under a CPV code starts with: "73300000" is "733", "03000000" is "03". */
export const cpvPrefix = (code: string) => normalizeCpvCode(code).replace(/0+$/, '').padEnd(2, '0');
