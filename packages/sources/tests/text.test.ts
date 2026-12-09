import { expect, test } from 'bun:test';
import { plainText } from '../src/text';

// seen on the Bekanntmachungsservice and TED: titles escaped twice by the platform that sent them
test('entities a platform escaped twice are decoded once', () => {
    expect(plainText('Machbarkeitsstudie für den Standort &quot;Hasensprung-Ost&quot;')).toBe('Machbarkeitsstudie für den Standort "Hasensprung-Ost"');
    expect(plainText('Planung &amp; Bau, Los&#160;1, &#x2013; Rest')).toBe('Planung & Bau, Los 1, – Rest');
    expect(plainText('&amp;quot; stays escaped once')).toBe('&quot; stays escaped once');
});

test('text that only looks like an entity is left as it is', () => {
    expect(plainText('Müller & Söhne; F&E-Leistungen &unbekannt;')).toBe('Müller & Söhne; F&E-Leistungen &unbekannt;');
});
