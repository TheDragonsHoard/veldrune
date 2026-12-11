import { Alert } from '../../../components/ui';

/**
 * Shown on Deals and the Weekly ad while Kroger's keys are set but its prices
 * may not be kept (source_decisions_phase87f). Its API terms forbid what the app
 * does with them, so nothing is fetched or stored from its price API until
 * Kroger agrees in writing. Its store list, which stores nothing, still works.
 *
 * One component so the two tabs cannot tell two different stories.
 */
export function KrogerPricesPaused() {
    return (
        <Alert tone="info">
            Kroger&rsquo;s prices are paused: its API terms don&rsquo;t allow Veldrune to keep them until Kroger
            agrees in writing, so nothing is fetched or stored from its price API. Its store list still works under
            Our stores, and Open Prices and your own prices still work.
        </Alert>
    );
}
