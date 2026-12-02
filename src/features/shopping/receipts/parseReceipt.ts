/**
 * Turns a receipt's text into store, date, items, coupons, tax and total.
 *
 * The text can come from any reader: free recognition on the phone today, or an
 * AI reader later (see readers.ts). Receipts vary a lot, so this aims to get most
 * of it right and leaves the rest for the person to fix before saving. No network
 * or database here, so it's tested on its own (parseReceipt.test.ts).
 */

export interface ReceiptItem {
    name: string;
    /** As printed: "2 @ 1.99" or "1.32 lb @ 0.59/lb". */
    quantity: string | null;
    priceCents: number;
    /** Coupons and discounts printed under the item. */
    couponCents: number;
}

export interface ParsedReceipt {
    storeName: string | null;
    /** YYYY-MM-DD */
    date: string | null;
    items: ReceiptItem[];
    subtotalCents: number | null;
    taxCents: number | null;
    totalCents: number | null;
}

// A price at the end of a line: "3.49", "$3.49", "3,49", "-1.00", "1.00-", then maybe tax flags ("F", "T", "N", "TX")
const PRICE_AT_END = /(-)?\s?\$?\s?(\d{1,5}[.,]\d{2})\s?(-)?\s*(?:[A-Z]{1,2}|\*)?\s*$/;

const TOTAL = /\b(TOTAL|AMOUNT DUE|BALANCE DUE|TOTAL DUE|GRAND TOTAL)\b/i;
const SUBTOTAL = /\bSUB\s*-?\s*TOTAL\b/i;
const TAX = /\b(TAX|HST|GST|VAT)\b/i;
const DISCOUNT = /\b(COUPON|DISCOUNT|SAVINGS|PROMO|MFR|INSTANT SAVINGS|MEMBER SAVINGS|OFF|DEAL|REWARD)\b|^\/\d+/i;
// Lines about paying, not buying
const PAYMENT = /\b(CHANGE|CASH|TENDER|TEND|VISA|MASTERCARD|MASTER CARD|AMEX|DISCOVER|DEBIT|CREDIT|EBT|PAYMENT|PAID|AUTH|APPROVED|APPROVAL|REF\b|ACCOUNT|ACCT|CARD|BALANCE|POINTS|YOU SAVED|TOTAL SAVINGS|ITEMS SOLD|# ITEMS|NUMBER OF ITEMS|TRANS|INVOICE|RECEIPT|CASHIER|REGISTER)\b/i;
const QUANTITY_LINE = /^(\d+(?:[.,]\d+)?)\s*(lb|lbs|kg|oz|ea)?\s*[@xX]\s*\$?(\d+[.,]\d{2})\s*(\/\s*(lb|kg|ea))?/i;

function toCents(text: string): number {
    return Math.round(Number(text.replace(',', '.')) * 100);
}

function hasLetters(text: string, count = 2): boolean {
    return (text.match(/[A-Za-z]/g) ?? []).length >= count;
}

/**
 * "037000 MILK 2% GAL" -> "MILK 2% GAL", "E 1234567 KS OLIVE OIL" -> "KS OLIVE OIL":
 * drop item codes, a lone tax letter in front, and leftover symbols.
 */
function cleanName(text: string): string {
    return text
        .replace(/\b\d{5,}\b/g, ' ') // item codes, wherever they're printed
        .replace(/^\s*[A-Z]\s+(?=[A-Z0-9])/, '') // a tax flag before the name (Costco's "E")
        .replace(/[*#]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
}

function pad(n: number): string {
    return String(n).padStart(2, '0');
}

/** The first plausible date: 12/01/2026, 12/1/26, 2026-12-01, 12-01-26. Never in the future. */
export function findDate(lines: string[], today: Date): string | null {
    for (const line of lines) {
        const iso = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
        const us = line.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
        let y: number, m: number, d: number;
        if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
        else if (us) [m, d, y] = [Number(us[1]), Number(us[2]), Number(us[3].length === 2 ? `20${us[3]}` : us[3])];
        else continue;
        const date = new Date(y, m - 1, d);
        if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) continue;
        if (date.getTime() > today.getTime() + 86_400_000) continue;
        return `${y}-${pad(m)}-${pad(d)}`;
    }
    return null;
}

/**
 * The store: one of the household's stores named near the top, else the first
 * line near the top that reads like a name.
 */
export function findStore(lines: string[], knownStores: string[]): string | null {
    const top = lines.slice(0, 6);
    const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const store of knownStores) {
        const key = squash(store);
        if (key.length >= 3 && top.some((line) => squash(line).includes(key))) return store;
    }
    const named = top.find((line) => hasLetters(line, 3) && !/\d{3,}/.test(line) && !PRICE_AT_END.test(line));
    return named ? named.replace(/\s+/g, ' ').trim().slice(0, 60) : null;
}

export function parseReceipt(text: string, options: { knownStores?: string[]; today?: Date } = {}): ParsedReceipt {
    const lines = text
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

    const result: ParsedReceipt = {
        storeName: findStore(lines, options.knownStores ?? []),
        date: findDate(lines, options.today ?? new Date()),
        items: [],
        subtotalCents: null,
        taxCents: null,
        totalCents: null,
    };

    for (const line of lines) {
        const quantity = line.match(QUANTITY_LINE);
        const price = line.match(PRICE_AT_END);

        // "2 @ 1.99" or "1.32 lb @ 0.59 /lb" on its own line describes the item above
        if (quantity && (!price || !hasLetters(line.replace(QUANTITY_LINE, ''), 3))) {
            const last = result.items.at(-1);
            if (last && !last.quantity) last.quantity = quantity[0].replace(/\s+/g, ' ').trim();
            continue;
        }
        if (!price) continue;

        const cents = toCents(price[2]);
        const negative = Boolean(price[1] || price[3]);
        const label = line.slice(0, price.index).trim();

        if (SUBTOTAL.test(label)) {
            result.subtotalCents = cents;
            continue;
        }
        if (TAX.test(label) && !hasLetters(label.replace(TAX, ''), 4)) {
            result.taxCents = (result.taxCents ?? 0) + cents;
            continue;
        }
        if (TOTAL.test(label) && !PAYMENT.test(label.replace(TOTAL, ''))) {
            // The first total wins; later ones are usually tenders or savings summaries
            result.totalCents ??= cents;
            continue;
        }
        if (PAYMENT.test(label)) continue;

        if (negative || DISCOUNT.test(label)) {
            const last = result.items.at(-1);
            if (last) last.couponCents += cents;
            continue;
        }

        const name = cleanName(label);
        if (!hasLetters(name)) continue;
        // Anything after the total is about paying, not buying
        if (result.totalCents !== null) continue;
        result.items.push({ name, quantity: null, priceCents: cents, couponCents: 0 });
    }

    return result;
}

/** What the items come to after coupons, plus tax: compared with the printed total. */
export function itemsTotal(receipt: Pick<ParsedReceipt, 'items' | 'taxCents'>): number {
    return receipt.items.reduce((sum, i) => sum + i.priceCents - i.couponCents, 0) + (receipt.taxCents ?? 0);
}
