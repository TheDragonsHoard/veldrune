import { matchPath } from 'react-router-dom';
import { supabase } from './supabase';

/*
  The screen counter (stage3b_admin_gaps). When a signed-in person opens a
  screen, record_screen_view() adds one to that screen's count for the day. Only
  the route's pattern is sent ("/h/:id/kitchen/:item"), never a household id, a
  record id, a slug, a query string or anything about who opened it; the
  database strips ids and numbers again and stores just the screen, the day and
  the count.

  Production only, never the admin pages, and not the same screen twice in a row.
*/

/** The screens worth counting, as route patterns. A path that matches none of them is not sent. */
const SCREENS = [
    '/app',
    '/messages',
    '/messages/:item',
    '/h/:id',
    '/h/:id/calendar',
    '/h/:id/calendar/forecast',
    '/h/:id/shopping',
    '/h/:id/lists',
    '/h/:id/kitchen',
    '/h/:id/kitchen/find',
    '/h/:id/kitchen/now',
    '/h/:id/kitchen/:item',
    '/h/:id/pantry',
    '/h/:id/chores',
    '/h/:id/pets',
    '/h/:id/budget',
    '/h/:id/trends',
    '/h/:id/manage',
    '/h/:id/health',
    '/h/:id/emergency',
    '/h/:id/meals',
    '/h/:id/garden',
    '/h/:id/garden/houseplants/:item',
    '/h/:id/garden/species/:item',
    '/h/:id/garden/:item',
    '/h/:id/plants',
    '/h/:id/plants/library/:item',
    '/h/:id/plants/:item',
    '/h/:id/meds',
    '/new-household',
    '/account',
    '/account/reports',
];

/** The pattern a path belongs to, or null for a path that isn't counted. */
export function screenName(pathname: string): string | null {
    for (const pattern of SCREENS) {
        if (matchPath({ path: pattern, end: true }, pathname)) return pattern;
    }
    return null;
}

let lastScreen: string | null = null;
let sentThisLoad = 0;
const MAX_A_LOAD = 200;

/**
 * Whether opening `screen` now counts: not straight after the same screen (a
 * re-render or a query-string change), and at most 200 a page load.
 */
export function shouldCount(screen: string | null, last: string | null, sent: number): boolean {
    return screen !== null && screen !== last && sent < MAX_A_LOAD;
}

/** Counts one opening of the screen at `pathname`. */
export function recordScreenView(pathname: string): void {
    if (!import.meta.env.PROD) return;
    const screen = screenName(pathname);
    if (!shouldCount(screen, lastScreen, sentThisLoad)) return;
    lastScreen = screen;
    sentThisLoad += 1;
    // Untyped until the generated types include stage3b_admin_gaps
    const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>;
    // A count that fails to arrive is not worth bothering anyone about
    void Promise.resolve(rpc.call(supabase, 'record_screen_view', { p_screen: screen })).catch(() => undefined);
}
