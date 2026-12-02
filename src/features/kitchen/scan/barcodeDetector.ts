/**
 * A barcode reader for the camera. Android's Chrome has one built in; iPhones'
 * Safari doesn't, so there the open-source zxing engine (barcode-detector, with
 * zxing-wasm) does the same job. Its engine file is served from Veldrune itself
 * rather than a public CDN, so scanning works offline and depends on nobody else.
 * Both are only downloaded the first time someone scans.
 */

import { CARD_FORMATS } from '../../shopping/rewards/rewardsCards';

/**
 * What a scan looks for. Groceries: UPC (US), EAN (most of the world), and Code
 * 128 on some store items. Rewards cards: those plus Code 39, Codabar, QR codes
 * and the other formats loyalty cards and store apps use.
 */
export type ScanKind = 'grocery' | 'card';
const FORMATS: Record<ScanKind, string[]> = {
    grocery: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
    card: CARD_FORMATS,
};

export interface DetectedCode {
    rawValue: string;
    /** As BarcodeDetector names it: ean_13, code_128, qr_code, ... */
    format?: string;
}

export interface Detector {
    detect(source: HTMLVideoElement): Promise<DetectedCode[]>;
}

interface NativeDetectorClass {
    new (options: { formats: string[] }): Detector;
    getSupportedFormats(): Promise<string[]>;
}

const detectors: Partial<Record<ScanKind, Promise<Detector>>> = {};

async function create(kind: ScanKind): Promise<Detector> {
    const formats = FORMATS[kind];
    const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
    if (Native) {
        const supported = await Native.getSupportedFormats().catch(() => [] as string[]);
        const needed = kind === 'card' ? ['code_128', 'qr_code'] : ['ean_13', 'upc_a'];
        if (needed.every((f) => supported.includes(f))) {
            return new Native({ formats: formats.filter((f) => supported.includes(f)) });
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
    return new BarcodeDetector({ formats: formats as never });
}

/** The reader for each kind of scan, made once and reused. */
export function getDetector(kind: ScanKind = 'grocery'): Promise<Detector> {
    detectors[kind] ??= create(kind).catch((err: unknown) => {
        delete detectors[kind];
        throw err;
    });
    return detectors[kind];
}
