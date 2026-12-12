import { Link } from 'react-router-dom';
import { Stat } from '../../components/ui';
import { formatCents, totalsFor } from '../../lib/money';
import { useShopping } from './useShopping';

export function ShoppingTile({ householdId }: { householdId: string }) {
    // Same cached data as the Shopping page, so ticking items off there updates this
    const { items, loading, error } = useShopping(householdId);
    const open = items.filter((i) => !i.checked_at).length;
    const totals = totalsFor(items);
    // "About $53.47" when any item has a price, counting coupons that are still good
    const cost = totals.subtotal > 0 ? `${totals.estimated ? 'about ' : ''}${formatCents(Math.max(0, totals.subtotal - totals.savings))}` : null;

    return (
        <section className="dash-block" aria-labelledby="overview-shopping">
            <div className="dash-head">
                <h3 id="overview-shopping" className="dash-head__title">
                    Shopping
                </h3>
                <Link to={`/h/${householdId}/shopping`} className="link dash-head__more">
                    Open the list
                </Link>
            </div>
            {error ? (
                <p className="empty-line">The shopping list couldn't be loaded.</p>
            ) : loading ? (
                <p className="empty-line">Loading…</p>
            ) : open === 0 ? (
                <p className="empty-line">Nothing to get right now.</p>
            ) : (
                <Stat
                    label="To buy"
                    value={`${open} ${open === 1 ? 'item' : 'items'}`}
                    hint={cost ? `${cost} after coupons` : 'Add prices as you shop'}
                />
            )}
        </section>
    );
}
