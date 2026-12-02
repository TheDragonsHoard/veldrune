import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Input, Spinner } from '../../../components/ui';
import { getDetector } from './barcodeDetector';
import { normalizeBarcode } from './productInfo';

/** How often the camera picture is checked for a barcode. */
const SCAN_EVERY_MS = 200;

interface BarcodeScannerProps {
    /** Called once with the first barcode read, or one typed in. */
    onCode: (barcode: string) => void;
}

/**
 * The phone's back camera, reading barcodes as they come into view, with a box
 * to type the number for anyone without a camera (or a smudged barcode). The
 * camera stops as soon as this is closed.
 */
export function BarcodeScanner({ onCode }: BarcodeScannerProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const onCodeRef = useRef(onCode);
    const [status, setStatus] = useState<'starting' | 'scanning' | 'no-camera'>('starting');
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [typed, setTyped] = useState('');
    const [typedError, setTypedError] = useState<string | null>(null);

    useEffect(() => {
        onCodeRef.current = onCode;
    }, [onCode]);

    useEffect(() => {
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
            const detector = await getDetector();
            if (stopped) return;
            setStatus('scanning');

            const look = async () => {
                if (stopped) return;
                try {
                    if (video.readyState >= 2) {
                        const found = await detector.detect(video);
                        const code = found.map((f) => normalizeBarcode(f.rawValue)).find(Boolean);
                        if (code && !stopped) {
                            stopped = true;
                            navigator.vibrate?.(60);
                            onCodeRef.current(code);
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
                    ? 'The camera is blocked. Allow it for Veldrune in your browser settings, or type the barcode below.'
                    : name === 'NotFoundError' || (err instanceof Error && err.message === 'no-camera')
                      ? 'No camera was found. Type the barcode below.'
                      : "The camera couldn't start. Type the barcode below.",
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
                {status === 'scanning' ? 'Hold the barcode inside the frame.' : null}
            </p>
            {cameraError && <Alert tone="info">{cameraError}</Alert>}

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
            {typedError && <p className="field__error">{typedError}</p>}
        </div>
    );
}
