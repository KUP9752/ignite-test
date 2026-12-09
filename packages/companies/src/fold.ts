/** Lower case and plain ASCII letters, as German is written without umlauts: "Müller" is "mueller". */
export const fold = (text: string) =>
    text
        .normalize('NFC')
        .toLowerCase()
        .replaceAll('ä', 'ae')
        .replaceAll('ö', 'oe')
        .replaceAll('ü', 'ue')
        .replaceAll('ß', 'ss')
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '');
