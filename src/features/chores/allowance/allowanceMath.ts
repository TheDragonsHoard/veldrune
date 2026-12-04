/*
  Allowance rules with no database import (allowance.test.ts). Points are whole
  numbers; with the allowance shown as money, one point is one cent.
*/

/** "$2.50" when money is on, otherwise "250 points" (or "1 point"). Negative shows a minus. */
export function formatPoints(points: number, moneyOn: boolean): string {
    const sign = points < 0 ? '−' : '';
    const abs = Math.abs(points);
    if (moneyOn) return `${sign}$${(abs / 100).toFixed(2)}`;
    return `${sign}${abs.toLocaleString('en-US')} ${abs === 1 ? 'point' : 'points'}`;
}

/** With a plus for earnings: "+$0.75", "+75 points", "−$5.00". */
export function formatChange(points: number, moneyOn: boolean): string {
    return points > 0 ? `+${formatPoints(points, moneyOn)}` : formatPoints(points, moneyOn);
}

/**
 * What someone typed into an amount box, as points: dollars ("2.50", "$3") when money
 * is on, whole points otherwise. Null when it isn't a usable amount.
 */
export function parseAmount(text: string, moneyOn: boolean): number | null {
    const clean = text.replace(/[$,\s]/g, '');
    if (!clean) return null;
    if (moneyOn) {
        if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(clean)) return null;
        return Math.round(Number(clean) * 100);
    }
    if (!/^\d+$/.test(clean)) return null;
    return Number(clean);
}

/** An amount box's starting text for a value in points. */
export function amountText(points: number, moneyOn: boolean): string {
    if (!points) return '';
    return moneyOn ? (points / 100).toFixed(2) : String(points);
}

/** What's left to ask for rewards with: the balance less what pending requests hold. */
export function available(balance: number, pending: number): number {
    return Math.max(balance - pending, 0);
}
