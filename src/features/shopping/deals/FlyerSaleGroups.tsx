import { useState } from 'react';
import { Button, RowList } from '../../../components/ui';
import { FlyerRow } from './FlyersSection';
import { flyerDates } from './flyerText';
import type { FlyerGroup } from './flyerGroups';

/** Sale rows shown per store at first, and how many more each Show more adds. */
export const FLYER_PAGE = 12;

interface Props {
    householdId: string;
    groups: FlyerGroup[];
    /** The heading's id, since each tab has its own copy of this section. */
    id: string;
    /** Rows shown for each store before Show more. */
    pageSize?: number;
    /**
     * Rows per store, when the page owns the paging: the Weekly ad tab steps
     * this and Kroger's list together, so there is one Show more and one count.
     */
    shown?: number;
}

/**
 * The sale items this week's flyers carry, in one block per store.
 *
 * The Weekly ad tab lists them beside Kroger's own ad and the Deals tab lists
 * them beside the watched deals, both from the same grouping
 * (groupFlyerSales), so the two tabs can't show different flyers. The store's
 * flyer dates sit in its heading, and Add to list files the item under that
 * store.
 */
export function FlyerSaleGroups({ householdId, groups, id, pageSize = FLYER_PAGE, shown: controlled }: Props) {
    const [step, setStep] = useState(1);
    const shown = controlled ?? step * pageSize;
    /** Paged here, or stepped by the page that lists this beside its own rows. */
    const paged = controlled === undefined;
    if (groups.length === 0) return null;

    const itemCount = groups.reduce((count, group) => count + group.items.length, 0);

    return (
        <section className="section" aria-labelledby={id}>
            <div className="section-head">
                <h2 className="section-head__title" id={id}>
                    On sale in this week's flyers
                </h2>
                <span className="section-head__figure">
                    {groups.length} {groups.length === 1 ? 'store' : 'stores'}
                    {paged && ` · ${itemCount} items`}
                </span>
            </div>
            <p className="section__note">
                Each store's own flyer, brought in by Flipp. Prices are the flyer's and can change; the store has the
                last word.
            </p>
            {groups.map((group) => (
                <div key={group.store.id} className="deal-place">
                    <h3 className="deal-place__title">
                        {group.store.name}
                        {flyerDates(group.flyer) && <span className="deal-place__branch">{flyerDates(group.flyer)}</span>}
                    </h3>
                    <RowList label={`On sale at ${group.store.name}`}>
                        {group.items.slice(0, shown).map((item) => (
                            <FlyerRow
                                key={item.itemId}
                                householdId={householdId}
                                item={item}
                                merchant={group.flyer.merchant}
                                store={group.store}
                            />
                        ))}
                    </RowList>
                    {paged && group.items.length > shown && (
                        <p className="section__note">
                            Showing {shown} of {group.items.length}
                        </p>
                    )}
                </div>
            ))}
            {paged && groups.some((group) => group.items.length > shown) && (
                <div className="section__actions">
                    <Button variant="secondary" onClick={() => setStep((count) => count + 1)}>
                        Show more
                    </Button>
                </div>
            )}
        </section>
    );
}
