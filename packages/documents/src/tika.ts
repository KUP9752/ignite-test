// a long scanned PDF goes through OCR page by page
const extractTimeoutMs = 10 * 60_000;

export type Extraction = { status: 'done'; text: string } | { status: 'failed'; reason: string };

/**
 * Sends a file to Tika and gets its text back; a ZIP's entries come one after another, each under its path.
 * Tika detects the type from the bytes: the type a platform sends is often only application/octet-stream.
 */
export const extractText = async (tikaUrl: string, file: Blob): Promise<Extraction> => {
    // /tika/text is plain text; Tika 4 answers /tika with Markdown
    const response = await fetch(new URL('/tika/text', tikaUrl), {
        method: 'PUT',
        body: file,
        signal: AbortSignal.timeout(extractTimeoutMs),
    });

    // a file Tika can't read (encrypted, broken, an unknown type) won't read on a second try either
    if (response.status === 415 || response.status === 422) {
        return { status: 'failed', reason: `Tika: HTTP ${response.status}` };
    }
    if (!response.ok) throw new Error(`Tika: HTTP ${response.status} ${await response.text()}`);

    return { status: 'done', text: (await response.text()).trim() };
};
