/**
 * Receipt readers: turn a photo into text for parseReceipt.ts.
 *
 * 'device' is free: Tesseract (tesseract.js) runs on the phone, with its worker,
 * engine and English data served from Veldrune's /ocr/ (see vite.config.ts).
 * The photo never leaves the phone.
 *
 * An AI reader can be added later without touching the rest (owner decision:
 * paid services wait until the app makes money). It would be an Edge Function,
 * say read-receipt, that sends the photo to a vision model using a secret such as
 * ANTHROPIC_API_KEY and returns the same text or a ParsedReceipt; it joins
 * READERS below, chosen when the function reports it's set up.
 */

export interface ReceiptReader {
    id: 'device' | 'ai';
    label: string;
    /** Reads the photo. onProgress gets 0 to 1 while it works; what names it in the stages. */
    read(photo: File, onProgress: (share: number, stage: string) => void, what?: string): Promise<string>;
}

/** Photos this wide or more are scaled down first: faster, and no less accurate. */
const MAX_WIDTH = 1800;

/**
 * Grey, high-contrast and not too large: free text recognition reads receipts
 * far better this way than from a raw phone photo.
 */
async function prepare(photo: File): Promise<HTMLCanvasElement> {
    const bitmap = await createImageBitmap(photo);
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error("This browser can't prepare the photo.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = image.data;
    for (let i = 0; i < px.length; i += 4) {
        const grey = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        // Stretch contrast around the middle: faint thermal print gets darker, paper whiter
        const v = Math.max(0, Math.min(255, (grey - 128) * 1.6 + 140));
        px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
}

const deviceReader: ReceiptReader = {
    id: 'device',
    label: 'On this phone (free)',
    async read(photo, onProgress, what = 'the receipt') {
        onProgress(0, 'Preparing the photo');
        const canvas = await prepare(photo);
        const { createWorker } = await import('tesseract.js');
        const origin = window.location.origin;
        const worker = await createWorker('eng', 1, {
            workerPath: `${origin}/ocr/worker.min.js`,
            corePath: `${origin}/ocr`,
            langPath: `${origin}/ocr`,
            logger: (m: { status: string; progress: number }) => {
                if (m.status === 'recognizing text') onProgress(0.2 + m.progress * 0.8, `Reading ${what}`);
                else if (m.status.startsWith('loading')) onProgress(Math.min(0.2, m.progress * 0.2), 'Getting the reader ready');
            },
        });
        try {
            const { data } = await worker.recognize(canvas);
            onProgress(1, 'Done');
            return data.text;
        } finally {
            await worker.terminate();
        }
    },
};

/** The readers this app can use, best first. Only the free one for now. */
export const READERS: ReceiptReader[] = [deviceReader];
