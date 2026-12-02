import { useEffect, useState } from 'react';
import { Spinner } from '../../../components/ui';
import { cn } from '../../../lib/cn';
import { scalableSvg, type CardCode } from './rewardsCards';

type Writer = (value: string, format: string) => Promise<string | null>;

let writer: Promise<Writer> | null = null;

/**
 * The open-source zxing barcode writer, downloaded the first time a card is
 * shown. Its engine file is served from Veldrune, not a CDN, so cards still
 * show at the checkout with no signal once it's been loaded.
 */
function getWriter(): Promise<Writer> {
    writer ??= (async () => {
        const [{ writeBarcode, prepareZXingModule }, wasm] = await Promise.all([
            import('zxing-wasm/writer'),
            import('zxing-wasm/writer/zxing_writer.wasm?url'),
        ]);
        prepareZXingModule({
            overrides: {
                locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path),
            },
            fireImmediately: true,
        });
        return async (value: string, format: string) => {
            const result = await writeBarcode(value, { format: format as never });
            return result.error ? null : result.svg;
        };
    })().catch((err: unknown) => {
        writer = null;
        throw err;
    });
    return writer;
}

/** Draws a code, falling back to Code 128 when the value doesn't suit the format. */
async function draw(code: CardCode): Promise<string | null> {
    const write = await getWriter();
    const svg = (await write(code.value, code.format)) ?? (code.format !== 'Code128' ? await write(code.value, 'Code128') : null);
    return svg ? scalableSvg(svg) : null;
}

interface CardBarcodeProps {
    code: CardCode;
    /** Large, for the cashier's scanner; otherwise a small preview. */
    large?: boolean;
}

/**
 * A card's barcode, drawn as a picture (black on white, as scanners need, in
 * dark mode too). Shown as an image so the drawing can never run as page code.
 */
export function CardBarcode({ code, large = false }: CardBarcodeProps) {
    const key = `${code.format}:${code.value}`;
    const [drawn, setDrawn] = useState<{ key: string; url: string | null; failed: boolean } | null>(null);

    useEffect(() => {
        let cancelled = false;
        let url: string | null = null;
        draw(code).then(
            (svg) => {
                if (cancelled) return;
                url = svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : null;
                setDrawn({ key, url, failed: !svg });
            },
            () => {
                if (!cancelled) setDrawn({ key, url: null, failed: true });
            },
        );
        return () => {
            cancelled = true;
            if (url) URL.revokeObjectURL(url);
        };
        // The key covers the code's value and format
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const current = drawn?.key === key ? drawn : null;
    const classes = cn('card-barcode', large && 'card-barcode--large', code.square && 'card-barcode--square');

    if (!current) {
        return (
            <div className={classes} role="status">
                <Spinner />
                <span className="sr-only">Drawing the barcode…</span>
            </div>
        );
    }
    if (current.failed || !current.url) {
        return (
            <div className={cn(classes, 'card-barcode--failed')}>
                <span className="muted">The barcode couldn't be drawn. Read the number to the cashier.</span>
            </div>
        );
    }
    return (
        <div className={classes}>
            <img src={current.url} alt={`Barcode for ${code.value}`} className="card-barcode__image" />
        </div>
    );
}
