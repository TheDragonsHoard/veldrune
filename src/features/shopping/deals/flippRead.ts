/**
 * The Flipp flyer readers, shared with the flipp-flyers edge function.
 *
 * The rules live in supabase/functions/_shared/flippRead.ts, so the function
 * that fetches flyers and the tab that shows them can't drift apart (the same
 * arrangement as nutritionMath.ts and gardenGuide.ts). This file only re-exports.
 */
export {
    GROCERY_CATEGORY,
    flyersFrom,
    groceryFlyers,
    itemsFrom,
    priceCents,
    type FlippFlyer,
    type FlippItem,
} from '../../../../supabase/functions/_shared/flippRead.ts';
