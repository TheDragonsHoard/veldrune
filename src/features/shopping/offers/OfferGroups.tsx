import { Button, Row, RowList } from '../../../components/ui';
import { cn } from '../../../lib/cn';
import { revealRow } from '../../../lib/listReveal';
import { groupByStore, offerDates, offerPrice, sourceLabel, type Offer } from './offerMath';

/**
 * The household's current deals, one block per store. Presentational: the panel
 * owns the list, the add and the remove, so this file has no state of its own.
 */
export function OfferGroups({
    groups,
    today,
    target,
    onList,
    onListNames,
    busyOffer,
    onAdd,
    onRemove,
    canRemove,
}: {
    groups: ReturnType<typeof groupByStore>;
    today: string;
    /** An offer a link asked to bring into view (?offer=). */
    target: string | null;
    onList: Set<string>;
    onListNames: Set<string>;
    busyOffer: string | null;
    onAdd: (offer: Offer) => void;
    onRemove: (offer: Offer) => void;
    canRemove: (offer: Offer) => boolean;
}) {
    return (
        <>
            {groups.map((group) => (
                <section key={group.key} className="section offer-group" aria-label={group.label}>
                    <div className="section-head section-head--sub">
                        <h3 className="section-head__title">{group.label}</h3>
                        <span className="section-head__figure">
                            {group.offers.length} {group.offers.length === 1 ? 'deal' : 'deals'}
                        </span>
                    </div>
                    <RowList label={`Deals at ${group.label}`}>
                        {group.offers.map((offer) => {
                            const listed = onList.has(offer.id) || onListNames.has(offer.product_name.trim().toLowerCase());
                            return (
                                <Row
                                    key={offer.id}
                                    ref={revealRow}
                                    className={cn('offer-row', target === offer.id && 'offer-row--target')}
                                    title={<span id={`offer-${offer.id}`}>{offer.product_name}</span>}
                                    meta={`${offerDates(offer, today)} · ${sourceLabel(offer.source)}`}
                                    figure={<span className="figure">{offerPrice(offer)}</span>}
                                    actions={
                                        <>
                                            <Button
                                                size="sm"
                                                variant={listed ? 'ghost' : 'secondary'}
                                                disabled={listed}
                                                loading={busyOffer === offer.id}
                                                onClick={() => onAdd(offer)}
                                                aria-label={
                                                    listed
                                                        ? `On the list: ${offer.product_name}`
                                                        : `Add to list: ${offer.product_name}`
                                                }
                                            >
                                                {listed ? 'On the list' : 'Add to list'}
                                            </Button>
                                            {canRemove(offer) && (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() => onRemove(offer)}
                                                    aria-label={`Remove the deal on ${offer.product_name}`}
                                                >
                                                    Remove
                                                </Button>
                                            )}
                                        </>
                                    }
                                />
                            );
                        })}
                    </RowList>
                </section>
            ))}
        </>
    );
}
