/**
 * Rewards card maths with no database import, so tests can load it: what a
 * card's barcode encodes and in which format, and the short lines shown on it.
 */

export interface CardLike {
    owner_id: string;
    program_name: string;
    member_number: string | null;
    barcode_value: string | null;
    barcode_format: string | null;
    points: number | null;
    points_label: string | null;
    expires_on: string | null;
    shared: boolean;
}

/**
 * Scanner format names (as BarcodeDetector reports them) to the barcode
 * writer's names. Anything else is drawn as Code 128, which stores' scanners
 * read and which holds letters as well as digits.
 */
const WRITER_FORMATS: Record<string, string> = {
    code_128: 'Code128',
    code_39: 'Code39',
    code_93: 'Code93',
    codabar: 'Codabar',
    itf: 'ITF',
    ean_13: 'EAN13',
    ean_8: 'EAN8',
    upc_a: 'UPCA',
    upc_e: 'UPCE',
    qr_code: 'QRCode',
    pdf417: 'PDF417',
    data_matrix: 'DataMatrix',
    aztec: 'Aztec',
};

/** Square codes (QR and the like), drawn smaller and centred rather than wide. */
const SQUARE = new Set(['qr_code', 'data_matrix', 'aztec']);

/** The formats the card scanner looks for: every common loyalty-card barcode. */
export const CARD_FORMATS = Object.keys(WRITER_FORMATS);

export interface CardCode {
    /** What the barcode holds. */
    value: string;
    /** The writer's format name. */
    format: string;
    square: boolean;
}

/**
 * What to draw for a card: the scanned barcode as it was read, or else the
 * member number without spaces or dashes, as Code 128. Null when there's nothing.
 */
export function cardCode(card: Pick<CardLike, 'member_number' | 'barcode_value' | 'barcode_format'>): CardCode | null {
    const scanned = card.barcode_value?.trim();
    if (scanned) {
        const known = card.barcode_format ? WRITER_FORMATS[card.barcode_format] : undefined;
        return {
            value: scanned,
            format: known ?? 'Code128',
            square: !!known && SQUARE.has(card.barcode_format!),
        };
    }
    const typed = card.member_number?.replace(/[\s-]+/g, '');
    return typed ? { value: typed, format: 'Code128', square: false } : null;
}

/** "1,250 points", "$4.50 in rewards" style: the number and its label. */
export function pointsText(card: Pick<CardLike, 'points' | 'points_label'>): string | null {
    if (card.points == null) return null;
    const value = Number(card.points);
    // Whole numbers as they are (1,250 points); anything else as money-style 4.50
    const decimals = Number.isInteger(value) ? 0 : 2;
    const amount = value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const label = card.points_label?.trim() || 'points';
    return `${amount} ${label}`;
}

/** Days from today (yyyy-mm-dd, local) to the card's expiry date; negative once past. */
export function daysUntil(dateText: string, today: string): number {
    const [y1, m1, d1] = today.split('-').map(Number);
    const [y2, m2, d2] = dateText.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** "Expired", "Expires today", "Expires in 5 days", or the date when further off. */
export function expiryText(expiresOn: string | null, today: string): { text: string; soon: boolean } | null {
    if (!expiresOn) return null;
    const days = daysUntil(expiresOn, today);
    if (days < 0) return { text: 'Expired', soon: true };
    if (days === 0) return { text: 'Expires today', soon: true };
    if (days <= 30) return { text: `Expires in ${days} day${days === 1 ? '' : 's'}`, soon: true };
    const [y, m, d] = expiresOn.split('-').map(Number);
    const date = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return { text: `Good until ${date}`, soon: false };
}

/** Your own cards first, then ones shared with you, each by program name. */
export function sortCards<T extends Pick<CardLike, 'owner_id' | 'program_name'>>(cards: T[], me: string | null): T[] {
    return [...cards].sort((a, b) => {
        const mineA = a.owner_id === me ? 0 : 1;
        const mineB = b.owner_id === me ? 0 : 1;
        return mineA - mineB || a.program_name.localeCompare(b.program_name, undefined, { sensitivity: 'base' });
    });
}

/**
 * A drawn barcode as a picture that scales: the writer gives a fixed-size SVG,
 * so it gains a viewBox, and crisp edges so bars stay sharp when enlarged.
 */
export function scalableSvg(svg: string): string {
    return svg.replace(/<svg width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/, (match, w: string, h: string) =>
        `${match} viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" preserveAspectRatio="xMidYMid meet"`,
    );
}
