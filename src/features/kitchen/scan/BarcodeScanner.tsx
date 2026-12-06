import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Input, Spinner } from '../../../components/ui';
import { getDetector, type ScanKind } from './barcodeDetector';
import { normalizeBarcode } from './productInfo';

/** How often the camera picture is checked for a barcode. */
const SCAN_EVERY_MS = 200;

interface BarcodeScannerProps {
    /** Called once with the first barcode read (and its format), or one typed in. */
    onCode: (barcode: string, format?: string) => void;
    /**
     * Groceries (the default) keep digits only and offer a box to type the
     * number. Rewards cards keep the code exactly as read (letters too) and
     * leave typing to the card form.
     */
    kind?: ScanKind;
}

/**
 * The phone's back camera, reading barcodes as they come into view, with a box
 * to type the number for anyone without a camera (or a smudged barcode). The
 * camera stops as soon as this is closed.
 */
export function BarcodeScanner({ onCode, kind = 'grocery' }: BarcodeScannerProps) {
    const isCard = kind === 'card';
    const videoRef = useRef<HTMLVideoElement>(null);
    const kindRef = useRef(kind);
    const onCodeRef = useRef(onCode);
    const [status, setStatus] = useState<'starting' | 'scanning' | 'no-camera'>('starting');
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [typed, setTyped] = useState('');
    const [typedError, setTypedError] = useState<string | null>(null);

    useEffect(() => {
        onCodeRef.current = onCode;
    }, [onCode]);

    useEffect(() => {
        // The kind is fixed for the scanner's life, so the camera opens once
        const scanKind = kindRef.current;
        const typeIt = scanKind === 'card' ? 'Type the number on the card instead.' : 'Type the barcode below.';
        let stopped = false;
        let stream: MediaStream | null = null;
        let timer: ReturnType<typeof setTimeout> | undefined;

        (async () => {
            if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
            stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false,
            });
            if (stopped) return;
            const video = videoRef.current;
            if (!video) return;
            video.srcObject = stream;
            await video.play();
            const detector = await getDetector(scanKind);
            if (stopped) return;
            setStatus('scanning');

            const look = async () => {
                if (stopped) return;
                try {
                    if (video.readyState >= 2) {
                        const found = await detector.detect(video);
                        const hit = found
                            .map((f) => ({ code: scanKind === 'card' ? f.rawValue.trim() || null : normalizeBarcode(f.rawValue), format: f.format }))
                            .find((f) => f.code);
                        if (hit?.code && !stopped) {
                            stopped = true;
                            navigator.vibrate?.(60);
                            onCodeRef.current(hit.code, hit.format);
                            return;
                        }
                    }
                } catch {
                    // A frame that couldn't be read; try the next one
                }
                timer = setTimeout(() => void look(), SCAN_EVERY_MS);
            };
            void look();
        })().catch((err: unknown) => {
            if (stopped) return;
            const name = err instanceof DOMException ? err.name : '';
            setStatus('no-camera');
            setCameraError(
                name === 'NotAllowedError'
                    ? `The camera is blocked. Allow it for Veldrune in your browser settings, or ${typeIt.charAt(0).toLowerCase()}${typeIt.slice(1)}`
                    : name === 'NotFoundError' || (err instanceof Error && err.message === 'no-camera')
                      ? `No camera was found. ${typeIt}`
                      : `The camera couldn't start. ${typeIt}`,
            );
        });

        return () => {
            stopped = true;
            clearTimeout(timer);
            stream?.getTracks().forEach((track) => track.stop());
        };
    }, []);

    function handleTyped(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const code = normalizeBarcode(typed);
        if (!code) {
            setTypedError('Barcodes are 6 to 14 digits, usually printed under the bars.');
            return;
        }
        onCode(code);
    }

    return (
        <div className="scanner">
            {status !== 'no-camera' && (
                <div className="scanner__view">
                    {/* playsInline and muted let iPhones show the camera in the page */}
                    <video ref={videoRef} className="scanner__video" playsInline muted aria-label="Camera view for scanning a barcode" />
                    <div className="scanner__frame" aria-hidden="true" />
                    {status === 'starting' && (
                        <div className="scanner__starting">
                            <Spinner />
                            <span>Starting the camera…</span>
                        </div>
                    )}
                </div>
            )}
            <p className="muted scanner__hint" aria-live="polite">
                {status === 'scanning' ? (isCard ? "Hold the card's barcode inside the frame." : 'Hold the barcode inside the frame.') : null}
            </p>
            {cameraError && <Alert tone="info">{cameraError}</Alert>}

            {!isCard && (
                <form className="scanner__typed" onSubmit={handleTyped}>
                    <label className="budget-field" htmlFor="typedBarcode">
                        <span className="field__label">Or type the barcode</span>
                        <Input
                            id="typedBarcode"
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="0 12345 67890 5"
                            value={typed}
                            onChange={(e) => {
                                setTyped(e.target.value);
                                setTypedError(null);
                            }}
                        />
                    </label>
                    <Button type="submit" variant="secondary">
                        Look up
                    </Button>
                </form>
            )}
            {typedError && <p className="field__error">{typedError}</p>}
        </div>
    );
}
