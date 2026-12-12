/*
  How long ago the Google calendar last synced, in words.

  A silence is the fault, not the date: Veldrune syncs the calendar whenever
  anyone opens it, so three days without a sync means the connection is not
  working. The Google app's seven-day Testing expiry used to force Reconnect on
  a clock; the consent screen was published to In production on Dec 12, 2026
  (docs/google-app-verification.md), so that rule is retired and a connection
  now fails on its own or not at all.
*/
import { formatMomentDateTime } from '../../lib/dates';

/**
 * How long a silence counts as a fault rather than a quiet week. The calendar
 * syncs whenever anyone opens it, so three days with no sync means something is
 * wrong — most often a token Google already signed out.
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
    /** True once the silence is itself the fault (three days without a sync). */
    behind: boolean;
}

export function syncAge(lastSyncedAt: string | null, now: Date = new Date()): SyncAge {
    if (!lastSyncedAt) {
        // A connection that has never synced is not merely old: it has not worked yet
        return { text: 'It has not synced yet.', ago: 'never', days: null, behind: true };
    }
    const at = new Date(lastSyncedAt);
    if (Number.isNaN(at.getTime())) {
        return { text: 'It has not synced yet.', ago: 'never', days: null, behind: true };
    }
    // A device clock running behind would otherwise report a negative age.
    const days = Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY_MS));
    return {
        text: `Last synced ${formatMomentDateTime(lastSyncedAt)}.`,
        ago: days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`,
        days,
        behind: days >= BEHIND_AFTER_DAYS,
    };
}
