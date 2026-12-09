import { supabase } from './supabase';

/*
  Veldrune's own error log (error_log_phase45). When something breaks in the
  browser, a short report goes to report_app_error(): the message, the stack,
  the page's path with ids replaced, the release and the browser's name. No
  person, household, email or query string is sent, and the database strips
  ids, emails and long numbers again. The owner reads the log with
  `npm run errors`.

  Production only, at most 10 reports a page load, each distinct error once.
*/

export type ErrorKind = 'error' | 'rejection' | 'render';

declare const __APP_RELEASE__: string;
const release = typeof __APP_RELEASE__ === 'string' ? __APP_RELEASE__ : 'local';

const sent = new Set<string>();
let reports = 0;

/** "Chrome 140", "Safari 18", "Firefox 133": the browser's name and major version only. */
function browserName(): string {
    const ua = navigator.userAgent;
    const found =
        /(Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome)\/(\d+)/.exec(ua) ?? /Version\/(\d+).*(Safari)/.exec(ua);
    if (!found) return 'Other';
    if (found[2] === 'Safari') return `Safari ${found[1]}`;
    const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', FxiOS: 'Firefox', CriOS: 'Chrome' };
    return `${names[found[1]] ?? found[1]} ${found[2]}`;
}

/** Drops query strings and fragments from any URL in the text, keeping line and column numbers. */
function withoutQueries(text: string): string {
    return text.replace(/[?#][^\s):'"]*/g, '');
}

/** The current page with ids and long numbers replaced: /h/:id/kitchen/:id */
function pagePattern(): string {
    return window.location.pathname
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
        .replace(/\d{5,}/g, ':n');
}

function describe(reason: unknown): { message: string; stack?: string } {
    if (reason instanceof Error) return { message: `${reason.name}: ${reason.message}`, stack: reason.stack };
    if (typeof reason === 'string') return { message: reason };
    if (reason && typeof reason === 'object' && 'message' in reason) {
        return { message: String((reason as { message: unknown }).message) };
    }
    return { message: 'Unknown error' };
}

/** Errors that aren't Veldrune's to fix: the network, extensions, and the browser's own noise. */
function isNoise(message: string, stack?: string): boolean {
    return (
        /ResizeObserver loop|Failed to fetch$|NetworkError|Load failed$|The operation was aborted|AbortError/i.test(
            message,
        ) ||
        // A deploy between a tab loading and its later chunks being fetched leaves
        // the old hashed file gone (motionFeatures, and the pages AnimatedOutlet
        // preloads). A reload fixes it, and the route loader already says
        // "Veldrune was updated", so this is the same stale client, not a bug.
        /dynamically imported module|Importing a module script failed/i.test(message) ||
        /(chrome|moz|safari(-web)?)-extension:\/\//.test(stack ?? '')
    );
}

export function reportError(kind: ErrorKind, reason: unknown, extra?: string): void {
    if (!import.meta.env.PROD || reports >= 10) return;
    const { message, stack } = describe(reason);
    if (isNoise(message, stack)) return;
    const key = `${kind}|${message}`;
    if (sent.has(key)) return;
    sent.add(key);
    reports += 1;
    const fullStack = [stack, extra].filter(Boolean).join('\n--\n');
    void supabase
        .rpc('report_app_error', {
            kind_input: kind,
            message_input: withoutQueries(message).slice(0, 500),
            stack_input: fullStack ? withoutQueries(fullStack).slice(0, 4000) : undefined,
            page_input: pagePattern(),
            release_input: release,
            browser_input: browserName(),
        })
        .then(
            () => undefined,
            () => undefined,
        );
}

/** Listens for errors nothing else caught. Called once from main.tsx. */
export function startErrorReporting(): void {
    if (!import.meta.env.PROD) return;
    window.addEventListener('error', (event) => {
        // Failed script or image loads arrive here without an error object
        if (event.error || event.message) reportError('error', event.error ?? event.message);
    });
    window.addEventListener('unhandledrejection', (event) => reportError('rejection', event.reason));
}
