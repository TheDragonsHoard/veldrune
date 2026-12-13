import { useState, type FormEvent } from 'react';
import { Alert, Button, Caps, FormField, Input, Row, RowList, Select, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import type { HouseholdMember } from '../members/memberApi';
import { centsToInput, formatCents, parseDollars } from '../../lib/money';
import { deleteBill, saveBill, setBillShare, type BudgetBill } from './budgetApi';
import { BILL_CATEGORIES, categoryLabel, describeSchedule, splitEvenly, type BillCategory, type Frequency } from './budgetMath';
import { useBudgetSetup } from './useBudget';
import { localDay } from '../../lib/dates';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

interface BillsViewProps {
    householdId: string;
    me: string | null;
    isHost: boolean;
    members: HouseholdMember[];
    nameOf: (personId: string) => string;
}

/** The household's bills and one-off expenses, with each person's standing share. */
export function BillsView({ householdId, me, isHost, members, nameOf }: BillsViewProps) {
    const { data, loading, error } = useBudgetSetup(householdId);
    const confirm = useConfirm();
    const [editing, setEditing] = useState<BudgetBill | 'new' | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const bills = data?.bills ?? [];

    async function handleDelete(bill: BudgetBill) {
        if (!(await confirm(`Delete ${bill.name}? Months already paid toward stay in the budget and balances.`))) return;
        setActionError(null);
        try {
            await deleteBill(householdId, bill.id);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    }

    if (loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    return (
        <Stack gap="lg">
            {error && <Alert tone="error">{error}</Alert>}
            {actionError && <Alert tone="error">{actionError}</Alert>}

            {isHost && editing === null && (
                <div className="section__actions">
                    <Button onClick={() => setEditing('new')}>Add a bill or expense</Button>
                </div>
            )}

            {isHost && editing !== null && (
                <BillForm
                    key={editing === 'new' ? 'new' : editing.id}
                    householdId={householdId}
                    bill={editing === 'new' ? null : editing}
                    members={members}
                    me={me}
                    onDone={() => setEditing(null)}
                />
            )}

            {bills.length === 0 ? (
                <p className="empty-line">
                    {isHost
                        ? 'No bills yet. Add rent, utilities, subscriptions and the like, and set who pays what.'
                        : 'No bills yet. The Host sets them up.'}
                </p>
            ) : (
                bills.map((bill) => (
                    <section
                        key={bill.id}
                        className={cn('section', 'budget-bill', !bill.active && 'budget-bill--paused')}
                    >
                        <div className="section-head">
                            <h2 className="section-head__title">{bill.name}</h2>
                            <span className="section-head__figure">{formatCents(bill.amount_cents)}</span>
                        </div>
                        <p className="section__note">
                            {categoryLabel(bill.category)} · {describeSchedule(bill)}
                            {!bill.active && (
                                <>
                                    {' '}·{' '}
                                    <Caps as="span" className="pill">
                                        Paused
                                    </Caps>
                                </>
                            )}
                        </p>
                        {bill.notes && <p className="section__note">{bill.notes}</p>}
                        <BillShares householdId={householdId} bill={bill} me={me} isHost={isHost} nameOf={nameOf} />
                        {isHost && (
                            <div className="section__actions">
                                <Button size="sm" variant="secondary" onClick={() => setEditing(bill)}>
                                    Edit
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => void handleDelete(bill)}>
                                    Delete
                                </Button>
                            </div>
                        )}
                    </section>
                ))
            )}
        </Stack>
    );
}

/** Each person's standing share; members can change their own here. */
function BillShares({
    householdId,
    bill,
    me,
    isHost,
    nameOf,
}: {
    householdId: string;
    bill: BudgetBill;
    me: string | null;
    isHost: boolean;
    nameOf: (personId: string) => string;
}) {
    const [editingMine, setEditingMine] = useState(false);
    const mine = bill.shares.find((s) => s.person_id === me);
    const total = bill.shares.reduce((sum, s) => sum + s.share_cents, 0);

    return (
        <>
            {bill.shares.length > 0 ? (
                <RowList label={`Shares of ${bill.name}`}>
                    {bill.shares.map((s) => (
                        <Row
                            key={s.person_id}
                            title={s.person_id === me ? 'You' : nameOf(s.person_id)}
                            figure={formatCents(s.share_cents)}
                        />
                    ))}
                </RowList>
            ) : (
                <p className="empty-line">Nobody's share is set yet.</p>
            )}
            {isHost && total !== bill.amount_cents && bill.shares.length > 0 && (
                <p className="budget-charge__gap">
                    Shares come to {formatCents(Math.abs(total - bill.amount_cents))}{' '}
                    {total < bill.amount_cents ? 'less' : 'more'} than the bill.
                </p>
            )}
            {!isHost && me && !editingMine && (
                <div className="section__actions">
                    <button type="button" className="text-button" onClick={() => setEditingMine(true)}>
                        {mine ? 'Change your share' : 'Chip in toward this'}
                    </button>
                </div>
            )}
            {editingMine && me && (
                <MyBillShare
                    householdId={householdId}
                    bill={bill}
                    me={me}
                    current={mine?.share_cents ?? 0}
                    onDone={() => setEditingMine(false)}
                />
            )}
        </>
    );
}

function MyBillShare({
    householdId,
    bill,
    me,
    current,
    onDone,
}: {
    householdId: string;
    bill: BudgetBill;
    me: string;
    current: number;
    onDone: () => void;
}) {
    const [text, setText] = useState(centsToInput(current));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fieldId = `my-share-${bill.id}`;

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const cents = parseDollars(text) ?? 0;
        if (Number.isNaN(cents)) {
            setError('Enter an amount like 600.00.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await setBillShare(householdId, bill.id, me, cents);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form className="budget-editor" onSubmit={handleSubmit}>
            {error && <Alert tone="error">{error}</Alert>}
            <label className="budget-field" htmlFor={fieldId}>
                <span className="field__label">Your share each time</span>
                <Input id={fieldId} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <p className="muted budget-editor__hint">Applies from the next month that hasn't started yet. This month's share is on the Month tab.</p>
            <div className="row">
                <Button type="submit" size="sm" loading={busy}>
                    Save
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}

interface BillFormProps {
    householdId: string;
    bill: BudgetBill | null;
    members: HouseholdMember[];
    me: string | null;
    onDone: () => void;
}

/** The Host's form for a bill or expense: what it is, when it's due, and who pays what. */
function BillForm({ householdId, bill, members, me, onDone }: BillFormProps) {
    const [name, setName] = useState(bill?.name ?? '');
    // The checks a person can fix here, said under the field they are about
    const [nameError, setNameError] = useState<string | null>(null);
    const [amountError, setAmountError] = useState<string | null>(null);
    const [category, setCategory] = useState<BillCategory>(bill?.category ?? 'housing');
    const [amount, setAmount] = useState(bill ? centsToInput(bill.amount_cents) : '');
    const [frequency, setFrequency] = useState<Frequency>(bill?.frequency ?? 'monthly');
    const [dueDay, setDueDay] = useState(String(bill?.due_day ?? 1));
    const [dueMonth, setDueMonth] = useState(String(bill?.due_month ?? new Date().getMonth() + 1));
    const [dueOn, setDueOn] = useState(bill?.due_on ?? localDay());
    const [notes, setNotes] = useState(bill?.notes ?? '');
    const [active, setActive] = useState(bill?.active ?? true);
    const [shares, setShares] = useState<Record<string, string>>(() =>
        Object.fromEntries(
            members.map((m) => [m.person_id, centsToInput(bill?.shares.find((s) => s.person_id === m.person_id)?.share_cents ?? 0)]),
        ),
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const amountCents = parseDollars(amount);
    const shareCents = Object.values(shares).map((v) => parseDollars(v) ?? 0);
    const sharesTotal = shareCents.reduce((sum, v) => sum + (Number.isNaN(v) ? 0 : v), 0);

    function splitAmongEveryone() {
        if (amountCents === null || Number.isNaN(amountCents)) return;
        const even = splitEvenly(amountCents, members.map((m) => m.person_id));
        setShares(Object.fromEntries([...even].map(([id, cents]) => [id, centsToInput(cents)])));
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return setNameError('Give the bill a name.');
        if (amountCents === null || Number.isNaN(amountCents)) return setAmountError('Enter the amount, like 1500.00.');
        const parsedShares = members.map((m) => ({ person_id: m.person_id, share_cents: parseDollars(shares[m.person_id] ?? '') ?? 0 }));
        if (parsedShares.some((s) => Number.isNaN(s.share_cents))) return setError('Enter shares like 600.00, or leave them at 0.');

        setNameError(null);
        setAmountError(null);
        setBusy(true);
        setError(null);
        try {
            await saveBill(householdId, {
                id: bill?.id ?? null,
                name: name.trim(),
                category,
                amountCents,
                frequency,
                dueDay: frequency === 'once' ? null : Number(dueDay),
                dueMonth: frequency === 'yearly' ? Number(dueMonth) : null,
                dueOn: frequency === 'once' ? dueOn : null,
                notes,
                active,
                shares: parsedShares.filter((s) => s.share_cents > 0),
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <section className="section">
            <div className="section-head">
                <h2 className="section-head__title">{bill ? bill.name : 'A bill or expense'}</h2>
                <span className="section-head__figure">{bill ? 'Edit' : 'New'}</span>
            </div>
            <form className="section__form" onSubmit={handleSubmit}>
                <Stack gap="md">
                    {error && <Alert tone="error">{error}</Alert>}

                    <div className="budget-form__grid">
                        <FormField label="Name" htmlFor="billName" error={nameError ?? undefined}>
                            <Input
                                id="billName"
                                maxLength={80}
                                placeholder="Rent"
                                value={name}
                                onChange={(e) => {
                                    setName(e.target.value);
                                    setNameError(null);
                                }}
                            />
                        </FormField>
                        <FormField label="Amount" htmlFor="billAmount" error={amountError ?? undefined}>
                            <Input
                                id="billAmount"
                                inputMode="decimal"
                                placeholder="1500.00"
                                value={amount}
                                onChange={(e) => {
                                    setAmount(e.target.value);
                                    setAmountError(null);
                                }}
                            />
                        </FormField>
                        <FormField label="Category" htmlFor="billCategory">
                            <Select id="billCategory" value={category} onChange={(e) => setCategory(e.target.value as BillCategory)}>
                                {BILL_CATEGORIES.map((c) => (
                                    <option key={c.key} value={c.key}>
                                        {c.label}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                        <FormField label="How often" htmlFor="billFrequency">
                            <Select id="billFrequency" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
                                <option value="monthly">Every month</option>
                                <option value="yearly">Every year</option>
                                <option value="once">Once (an expense)</option>
                            </Select>
                        </FormField>
                        {frequency === 'yearly' && (
                            <FormField label="Month due" htmlFor="billMonth">
                                <Select id="billMonth" value={dueMonth} onChange={(e) => setDueMonth(e.target.value)}>
                                    {MONTH_NAMES.map((label, index) => (
                                        <option key={label} value={index + 1}>
                                            {label}
                                        </option>
                                    ))}
                                </Select>
                            </FormField>
                        )}
                        {frequency !== 'once' ? (
                            <FormField label="Day due" htmlFor="billDay" hint="A 31st becomes the last day of short months">
                                <Input id="billDay" type="number" min={1} max={31} value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
                            </FormField>
                        ) : (
                            <FormField label="Date" htmlFor="billDate">
                                <Input id="billDate" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
                            </FormField>
                        )}
                    </div>

                    <fieldset className="budget-form__shares">
                        <legend className="field__label">Who pays what</legend>
                        {members.map((m) => (
                            <label key={m.person_id} className="budget-form__share" htmlFor={`billShare-${m.person_id}`}>
                                <span>{m.person_id === me ? 'You' : m.display_name}</span>
                                <Input
                                    id={`billShare-${m.person_id}`}
                                    inputMode="decimal"
                                    value={shares[m.person_id] ?? ''}
                                    onChange={(e) => setShares((prev) => ({ ...prev, [m.person_id]: e.target.value }))}
                                />
                            </label>
                        ))}
                        <div className="budget-form__share-total">
                            <span className={cn(amountCents !== null && !Number.isNaN(amountCents) && sharesTotal !== amountCents && 'budget-charge__gap')}>
                                Shares: {formatCents(sharesTotal)}
                                {amountCents !== null && !Number.isNaN(amountCents) && ` of ${formatCents(amountCents)}`}
                            </span>
                            <button type="button" className="text-button" onClick={splitAmongEveryone}>
                                Split evenly
                            </button>
                        </div>
                    </fieldset>

                    <FormField label="Notes" htmlFor="billNotes" hint="Optional: account number, how it's paid">
                        <Input id="billNotes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
                    </FormField>

                    {bill && frequency !== 'once' && (
                        <label className="share-option">
                            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                            <span>Active: add it to each new {frequency === 'yearly' ? 'year' : 'month'}</span>
                        </label>
                    )}

                    <div className="row">
                        <Button type="submit" loading={busy}>
                            {bill ? 'Save changes' : 'Add'}
                        </Button>
                        <Button variant="ghost" disabled={busy} onClick={onDone}>
                            Cancel
                        </Button>
                    </div>
                    {bill && (
                        <p className="muted budget-editor__hint">
                            Months nobody has paid toward yet follow these changes. Months with payments keep their amounts.
                        </p>
                    )}
                </Stack>
            </form>
        </section>
    );
}
