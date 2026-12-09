const named: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ' };

/**
 * A notice's text as a person reads it. Some platforms escape their text twice, so after the XML
 * or JSON is read "&quot;Hasensprung-Ost&quot;" still holds its entities; this decodes them.
 * Decoded once only: "&amp;quot;" becomes "&quot;", as a text about HTML might mean it.
 */
export const plainText = (text: string) =>
    text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
        if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
        if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
        return named[name.toLowerCase()] ?? entity;
    });
