const cell = (value: unknown) => {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",;\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Rows as CSV with a header line, the columns in the given order; a BOM so Excel reads it as UTF-8. */
export const csv = <K extends string>(columns: readonly K[], rows: readonly Partial<Record<K, unknown>>[]) =>
    `﻿${[columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\r\n')}\r\n`;
