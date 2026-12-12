import { useCallback, useState } from 'react';
import { Alert, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { useAsyncData } from '../../../lib/useAsyncData';
import { formatCents } from '../../../lib/money';
import type { Store } from '../shoppingApi';
import { deleteReceipt, fetchReceipts } from './receiptsApi';

const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function formatDay(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return dayFormat.format(new Date(y, m - 1, d));
}

interface ReceiptsCardProps {
    householdId: string;
    stores: Store[];
    me: string | null;
    canManage: boolean;
    nameOf: (personId: string) => string;
}

/** Recent receipts, each opening to its items. */
export function ReceiptsCard({ householdId, stores, me, canManage, nameOf }: ReceiptsCardProps) {
    const load = useCallback(() => fetchReceipts(householdId), [householdId]);
    const { data, error } = useAsyncData(['receipts', householdId], load);
    const confirm = useConfirm();
    const [actionError, setActionError] = useState<string | null>(null);
    const receipts = data ?? [];

    if (receipts.length === 0 && !error) return null;

    async function handleDelete(id: string) {
        if (!(await confirm('Remove this receipt? Its items come out of spending and the budget.'))) return;
        setActionError(null);
        try {
            await deleteReceipt(householdId, id);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    }

    return (
        <section className="section" aria-labelledby="receipts-title">
            <div className="section-head">
                <h2 className="section-head__title" id="receipts-title">
                    Receipts
                </h2>
                <span className="section-head__figure">{receipts.length} saved</span>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <ul className="list-reset spend-trips">
                {receipts.map((r) => {
                    const store = stores.find((s) => s.id === r.store_id)?.name ?? r.store_name ?? 'A store';
                    return (
                        <li key={r.id}>
                            <details className="spend-trip">
                                <summary>
                                    <span className="spend-trip__title">
                                        {formatDay(r.purchased_on)} · {store}
                                    </span>
                                    <span className="spend-trip__total">
                                        {r.receipt_items.length} item{r.receipt_items.length === 1 ? '' : 's'} · {formatCents(r.total_cents)}
                                    </span>
                                </summary>
                                <ul className="list-reset spend-trip__items">
                                    {r.receipt_items.map((item, index) => (
                                        <li key={`${item.name}-${index}`}>
                                            <span>{item.name}</span>
                                            <span className="spend-table__num">
                                                {formatCents(item.price_cents - item.coupon_cents)}
                                                {item.coupon_cents > 0 && <span className="muted"> (saved {formatCents(item.coupon_cents)})</span>}
                                            </span>
                                        </li>
                                    ))}
                                    {r.tax_cents > 0 && (
                                        <li>
                                            <span>Tax</span>
                                            <span className="spend-table__num">{formatCents(r.tax_cents)}</span>
                                        </li>
                                    )}
                                </ul>
                                <p className="muted receipt-meta">
                                    {r.paid_by ? `Paid by ${r.paid_by === me ? 'you' : nameOf(r.paid_by)}` : 'Payer not recorded'} ·{' '}
                                    {r.source === 'manual' ? 'typed in' : r.source === 'ai' ? 'read by AI' : 'read on a phone'}
                                    {(r.created_by === me || canManage) && (
                                        <>
                                            {' · '}
                                            <button type="button" className="text-button" onClick={() => void handleDelete(r.id)}>
                                                Remove<span className="sr-only"> this receipt</span>
                                            </button>
                                        </>
                                    )}
                                </p>
                            </details>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
