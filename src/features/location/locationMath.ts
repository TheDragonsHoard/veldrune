/*
  The household's location rules (one_location_phase74, Dec 7, 2026), with no
  database import so the tests load them (location.test.ts): what a ZIP code
  is, which radii are offered, and what the distance note says.
*/

/** The radii offered as buttons; any whole number from 1 to 100 is allowed. */
export const RADIUS_CHOICES = [5, 10, 25, 50] as const;

export const DEFAULT_RADIUS_MILES = 25;
export const MIN_RADIUS_MILES = 1;
export const MAX_RADIUS_MILES = 100;

/** A US ZIP code: exactly five digits. */
export function isValidZip(value: string): boolean {
    return /^\d{5}$/.test(value.trim());
}

/** What's wrong with the ZIP, or null when it's fine. */
export function zipProblem(value: string): string | null {
    if (!value.trim()) return 'Enter the ZIP code to look up.';
    return isValidZip(value) ? null : 'A ZIP code is 5 digits, like 37203.';
}

/** What's wrong with the radius, or null when it's fine. */
export function radiusProblem(value: number | null): string | null {
    if (value === null || Number.isNaN(value)) return 'Choose how far to look for stores.';
    if (!Number.isInteger(value)) return 'Choose a whole number of miles.';
    if (value < MIN_RADIUS_MILES || value > MAX_RADIUS_MILES) {
        return `Choose between ${MIN_RADIUS_MILES} and ${MAX_RADIUS_MILES} miles.`;
    }
    return null;
}

/** A radius as it reads in a sentence: "25 miles", "1 mile". */
export function radiusText(value: number): string {
    return `${value} ${value === 1 ? 'mile' : 'miles'}`;
}

/**
 * The distance note. It is deliberately plain: a ZIP's point is its centre,
 * not the household's door, so a store "3.2 mi" away may be a little more or
 * less in the car.
 */
export const DISTANCE_NOTE = "Distances are measured in a straight line from the ZIP code's centre, so they're approximate.";
