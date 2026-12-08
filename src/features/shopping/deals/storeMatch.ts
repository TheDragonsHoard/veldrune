/**
 * The flyer-merchant matcher, shared with find-deals.
 *
 * The rules live in supabase/functions/_shared/storeMatch.ts, so the function
 * that keeps flyer deals to the stores a household follows and the tab that
 * shows them can't drift apart (the same arrangement as flippRead.ts). This
 * file only re-exports.
 */
export {
    followsMerchant,
    storeForMerchant,
    storeKey,
    type NamedStore,
} from '../../../../supabase/functions/_shared/storeMatch.ts';
