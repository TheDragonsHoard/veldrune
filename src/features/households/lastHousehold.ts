const KEY = 'veldrune.lastHousehold';

export function rememberHousehold(id: string): void {
    try {
        localStorage.setItem(KEY, id);
    } catch {
        // Storage can be blocked in private windows. Falling back to the first household is fine.
    }
}

export function getRememberedHousehold(): string | null {
    try {
        return localStorage.getItem(KEY);
    } catch {
        return null;
    }
}
