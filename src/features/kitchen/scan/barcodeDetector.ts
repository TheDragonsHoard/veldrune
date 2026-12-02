/**
 * A barcode reader for the camera. Android's Chrome has one built in; iPhones'
 * Safari doesn't, so there the open-source zxing engine (barcode-detector, with
 * zxing-wasm) does the same job. Its engine file is served from Veldrune itself
 * rather than a public CDN, so scanning works offline and depends on nobody else.
 * Both are only downloaded the first time someone scans.
 */

/** Grocery barcodes: UPC (US), EAN (most of the world), and Code 128 on some store items. */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] as const;

export interface DetectedCode {
    rawValue: string;
}

export interface Detector {
    detect(source: HTMLVideoElement): Promise<DetectedCode[]>;
}

interface NativeDetectorClass {
    new (options: { formats: string[] }): Detector;
    getSupportedFormats(): Promise<string[]>;
}

let detector: Promise<Detector> | null = null;

async function create(): Promise<Detector> {
    const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
    if (Native) {
        const supported = await Native.getSupportedFormats().catch(() => [] as string[]);
        if (supported.includes('ean_13') && supported.includes('upc_a')) {
            return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) });
        }
    }

    const [{ BarcodeDetector, prepareZXingModule }, wasm] = await Promise.all([
        import('barcode-detector/ponyfill'),
        import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);
    prepareZXingModule({
        overrides: {
            locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path),
        },
        fireImmediately: true,
    });
    return new BarcodeDetector({ formats: [...FORMATS] });
}

/** The reader, made once and reused. */
export function getDetector(): Promise<Detector> {
    detector ??= create().catch((err: unknown) => {
        detector = null;
        throw err;
    });
    return detector;
}
