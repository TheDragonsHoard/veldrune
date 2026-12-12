/*
  How long ago the Google calendar last synced, in words.

  Veldrune's Google app is in Testing, where Google stops honouring a refresh
  token after seven days, so a connection that has not synced in a week has
  almost certainly been signed out and needs Reconnect. Short of that, an old
  date only means nobody has opened the Calendar tab, so it is stated without
  alarm. Moving the app to In production retires this rule: see
  docs/google-app-verification.md.
*/
import { formatMomentDateTime } from '../../lib/dates';

/**
 * Whether Veldrune's Google app is still in Testing.
 *
 * This is the one switch for leaving it. Set false the day the consent screen
 * is published to In production (docs/google-app-verification.md): production
 * tokens do not expire after seven days, so the expiry warning and its
 * seven-day rule go with it, and the bar only reports a connection that has
 * stopped on its own.
 *
 * Flipped Dec 12, 2026, the day the consent screen was published.
 */
export const GOOGLE_TESTING_MODE = false;

/** Testing-mode refresh tokens stop working after seven days. */
export const TESTING_RECONNECT_DAYS = 7;

/** The rule in force for this build: seven days in Testing, none in production. */
export const RECONNECT_AFTER_DAYS = GOOGLE_TESTING_MODE ? TESTING_RECONNECT_DAYS : null;

/**
 * How long a silence counts as a fault rather than a quiet week. The calendar
 * syncs whenever anyone opens it, so three days with no sync means something is
 * wrong — most often a token Google already signed out — long before Google's
 * own seven-day expiry forces it.
 */
export const BEHIND_AFTER_DAYS = 3;

const DAY_MS = 86_400_000;

export interface SyncAge {
    /** The last successful sync in words: "Last synced Dec 8, 3:45 PM." */
    text: string;
    /** The same age short enough for a list: "today", "yesterday", "9 days ago", "never". */
    ago: string;
    /** Whole days since it, or null when it has never synced. */
    days: number | null;
    /** True once Google has certainly signed the connection out. */
    stale: boolean;
    /** True once the silence is itself the fault (three days without a sync). */
    behind: boolean;
}

export function syncAge(
    lastSyncedAt: string | null,
    now: Date = new Date(),
    testing: boolean = GOOGLE_TESTING_MODE,
): SyncAge {
    if (!lastSyncedAt) {
        // A connection that has never synced is not merely old: it has not worked yet
        return { text: 'It has not synced yet.', ago: 'never', days: null, stale: false, behind: true };
    }
    const at = new Date(lastSyncedAt);
    if (Number.isNaN(at.getTime())) {
        return { text: 'It has not synced yet.', ago: 'never', days: null, stale: false, behind: true };
    }
    // A device clock running behind would otherwise report a negative age.
    const days = Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY_MS));
    return {
        text: `Last synced ${formatMomentDateTime(lastSyncedAt)}.`,
        ago: days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`,
        days,
        // Only a testing app signs a connection out on a clock; production ones
        // fail when they fail, which `behind` still reports.
        stale: testing && days >= TESTING_RECONNECT_DAYS,
        behind: days >= BEHIND_AFTER_DAYS,
    };
}
