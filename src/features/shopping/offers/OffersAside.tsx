import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Spinner } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatCents } from '../../../lib/money';
import { tickItem } from '../offlineShopping';
import { addShoppingItem } from '../shoppingApi';
import { dueSoon, dueText } from './offerMath';

/** The list beside the offers: tick and add only (owner decision 8). */
export function CompactList({
    householdId,
    items,
    checked,
    loading,
    onChanged,
}: {
    householdId: string;
    items: { id: string; name: string; price: number | null }[];
    /** What has been ticked, kept so a tick can be taken back, as on the list itself. */
    checked: { id: string; name: string; price: number | null }[];
    loading: boolean;
    onChanged: () => Promise<void>;
}) {
    const [name, setName] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [showChecked, setShowChecked] = useState(false);

    async function handleAdd(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;
        setError(null);
        try {
            await addShoppingItem({ householdId, name: trimmed, quantity: null, notes: null, storeId: null });
            setName('');
            if (navigator.onLine) await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    async function tick(id: string, done: boolean) {
        setError(null);
        try {
            await tickItem(householdId, id, done);
            if (navigator.onLine) await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <section className="offers-list" aria-labelledby="offers-list-title">
            <h3 className="section-head__title" id="offers-list-title">
                Your list
            </h3>
            {error && <Alert tone="error">{error}</Alert>}
            <form className="offers-list__add" onSubmit={handleAdd}>
                <FormField label="Add to the list" htmlFor="offersListAdd">
                    <Input id="offersListAdd" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                </FormField>
                <Button type="submit" size="sm" variant="secondary">
                    Add
                </Button>
            </form>
            {loading && items.length === 0 ? (
                <Spinner />
            ) : items.length === 0 ? (
                <p className="empty-line">The list is empty.</p>
            ) : (
                <ul className="list-reset offers-list__items">
                    {items.map((item) => (
                        <li key={item.id}>
                            <input
                                id={`offers-tick-${item.id}`}
                                type="checkbox"
                                checked={false}
                                onChange={() => void tick(item.id, true)}
                            />
                            <label htmlFor={`offers-tick-${item.id}`}>{item.name}</label>
                            {item.price !== null && <span className="figure">{formatCents(item.price)}</span>}
                        </li>
                    ))}
                </ul>
            )}
            {/*
                A tick takes the row away, so it needs taking back the way the
                shopping list offers it: reveal the ticked rows, untick one, and
                it returns. Nothing here asks the household to confirm.
            */}
            {checked.length > 0 && (
                <div className="offers-list__checked">
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded={showChecked}
                        aria-controls="offers-list-checked"
                        onClick={() => setShowChecked(!showChecked)}
                    >
                        {showChecked ? 'Hide checked' : `Show checked (${checked.length})`}
                    </Button>
                    {showChecked && (
                        <ul className="list-reset offers-list__items offers-list__items--done" id="offers-list-checked">
                            {checked.map((item) => (
                                <li key={item.id}>
                                    <input
                                        id={`offers-untick-${item.id}`}
                                        type="checkbox"
                                        checked
                                        onChange={() => void tick(item.id, false)}
                                    />
                                    <label htmlFor={`offers-untick-${item.id}`}>{item.name}</label>
                                    {item.price !== null && <span className="figure">{formatCents(item.price)}</span>}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
}

/** What the household usually buys about now, from its own purchases. */
export function DueSoon({
    trends,
    today,
    onList,
    onAdd,
}: {
    trends: ReturnType<typeof dueSoon>;
    today: string;
    onList: Set<string>;
    onAdd: (name: string) => Promise<void>;
}) {
    return (
        <section className="offers-due" aria-labelledby="offers-due-title">
            <h3 className="section-head__title" id="offers-due-title">
                Usually bought about now
            </h3>
            {trends.length === 0 ? (
                <p className="empty-line">
                    Nothing due. Items show here once they've been bought a few times, with how often you buy them.
                </p>
            ) : (
                <ul className="list-reset offers-due__items">
                    {trends.map((trend) => (
                        <li key={trend.item_key}>
                            <span>
                                <strong>{trend.item_name}</strong>
                                <span className="muted">
                                    {' '}
                                    · {dueText(trend.next_likely, today)} · about every {Math.round(trend.average_gap_days)} days
                                </span>
                            </span>
                            {onList.has(trend.item_name.trim().toLowerCase()) ? (
                                <span className="muted">On the list</span>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Add ${trend.item_name} to the list`}
                                    onClick={() => void onAdd(trend.item_name)}
                                >
                                    Add
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
