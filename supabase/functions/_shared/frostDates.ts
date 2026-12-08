/*
  Frost dates estimated from a USDA hardiness zone (garden_phase39, Dec 3,
  2026). Lifted out of gardenGuide.ts on Dec 7, 2026
  (one_location_phase74) so the Manage tab's location form can estimate them
  without loading the whole crop guide, while gardenGuide.ts re-exports them
  so every existing import keeps working.

  These are averages for a zone, not a forecast. Local conditions win.
*/

/** Average last spring and first fall frost (MM-DD). */
export interface FrostDates {
    /** MM-DD */
    lastSpring: string;
    /** MM-DD */
    firstFall: string;
}

/** Average frost dates for whole zones; a/b shift them a few days. */
const ZONE_FROST: Record<number, { last: string; first: string } | null> = {
    3: { last: '05-20', first: '09-15' },
    4: { last: '05-10', first: '09-25' },
    5: { last: '04-30', first: '10-10' },
    6: { last: '04-20', first: '10-20' },
    7: { last: '04-08', first: '10-30' },
    8: { last: '03-25', first: '11-10' },
    9: { last: '02-25', first: '12-05' },
    10: { last: '01-30', first: '12-20' },
    // Zone 11 and up rarely frost at all
    11: null,
    12: null,
    13: null,
};

/** A month and day moved by a number of days, still MM-DD (any year will do). */
function shiftMonthDay(md: string, days: number): string {
    const date = new Date(Date.UTC(2001, Number(md.slice(0, 2)) - 1, Number(md.slice(3, 5))));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(5, 10);
}

/**
 * Typical frost dates for a USDA zone like "7a". "a" is the colder half, so its
 * spring frost is later and its fall frost earlier. Null for frost-free zones
 * or a zone that can't be read.
 */
export function estimateFrostDates(zone: string): FrostDates | null {
    const m = /^(\d{1,2})([ab])?$/i.exec(zone.trim());
    if (!m) return null;
    const base = ZONE_FROST[Number(m[1])];
    if (!base) return null;
    const half = m[2]?.toLowerCase();
    const shift = half === 'a' ? 5 : half === 'b' ? -5 : 0;
    return { lastSpring: shiftMonthDay(base.last, shift), firstFall: shiftMonthDay(base.first, -shift) };
}
