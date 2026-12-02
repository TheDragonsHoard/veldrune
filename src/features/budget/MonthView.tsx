import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Alert, Button, Card, IconButton, Input, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { centsToInput, formatCents, parseDollars } from '../shopping/money';
import { setChargeShare } from './budgetApi';
import {
    categoryLabel,
    coverageOf,
    monthKeyOf,
    monthLabel,
    monthSummary,
    shiftMonth,
    type BudgetCharge,
    type ChargeShare,
} from './budgetMath';
import { useBudgetMonth } from './useBudget';

const dueFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function formatDue(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return dueFormat.format(new Date(y, m - 1, d));
}

interface MonthViewProps {
    householdId: string;
    month: string;
    onMonthChange: (month: string) => void;
    me: string | null;
    isHost: boolean;
    nameOf: (personId: string) => string;
    billsLink: string;
}

/** One month: what's due, each person's share, and what's been paid. */
export function MonthView({ householdId, month, onMonthChange, me, isHost, nameOf, billsLink }: MonthViewProps) {
    const { data, loading, error } = useBudgetMonth(householdId, month);
    const charges = data ?? [];
    const summary = monthSummary(charges, me);
    const thisMonth = monthKeyOf(new Date());

    return (
        <Stack gap="lg">
            <div className="budget-month-nav">
                <IconButton label="Previous month" icon={<ChevronLeftIcon />} size="sm" onClick={() => onMonthChange(shiftMonth(month, -1))} />
                <h3 className="budget-month-nav__label" aria-live="polite">
                    {monthLabel(month)}
                </h3>
                <IconButton label="Next month" icon={<ChevronRightIcon />} size="sm" onClick={() => onMonthChange(shiftMonth(month, 1))} />
                {month !== thisMonth && (
                    <button type="button" className="text-button" onClick={() => onMonthChange(thisMonth)}>
                        This month
                    </button>
                )}
            </div>

            {error && <Alert tone="error">{error}</Alert>}

            {loading ? (
                <div className="center">
                    <Spinner size="lg" />
                </div>
            ) : charges.length === 0 ? (
                <Card>
                    <Stack gap="sm">
                        <h3>Nothing due in {monthLabel(month)}</h3>
                        <p className="muted">
                            {isHost ? (
                                <>
                                    Add the household's bills on the <Link to={billsLink} className="link">Bills tab</Link>, and
                                    they'll show up here each month.
                                </>
                            ) : (
                                'Bills the Host adds show up here each month.'
                            )}
                        </p>
                    </Stack>
                </Card>
            ) : (
                <>
                    <Card elevated>
                        <dl className="budget-summary">
                            <div>
                                <dt>Due this month</dt>
                                <dd className="budget-summary__big">{formatCents(summary.total)}</dd>
                            </div>
                            <div>
                                <dt>Paid so far</dt>
                                <dd>{formatCents(summary.paid)}</dd>
                            </div>
                            <div>
                                <dt>Your share</dt>
                                <dd>{formatCents(summary.myShare)}</dd>
                            </div>
                            <div>
                                <dt>You've paid</dt>
                                <dd>{formatCents(summary.myPaid)}</dd>
                            </div>
                        </dl>
                        {summary.overdue > 0 && (
                            <p className="budget-summary__overdue">
                                {summary.overdue} {summary.overdue === 1 ? 'bill is' : 'bills are'} past due and not fully paid.
                            </p>
                        )}
                    </Card>

                    <ul className="list-reset budget-charges">
                        {charges.map((charge) => (
                            <li key={charge.id}>
                                <ChargeCard
                                    householdId={householdId}
                                    charge={charge}
                                    me={me}
                                    isHost={isHost}
                                    nameOf={nameOf}
                                />
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </Stack>
    );
}

interface ChargeCardProps {
    householdId: string;
    charge: BudgetCharge;
    me: string | null;
    isHost: boolean;
    nameOf: (personId: string) => string;
}

function ChargeCard({ householdId, charge, me, isHost, nameOf }: ChargeCardProps) {
    const coverage = coverageOf(charge);
    const groceries = charge.kind === 'groceries';
    // Your own row first, then everyone else by name
    const rows = [...charge.shares].sort((a, b) =>
        a.person_id === me ? -1 : b.person_id === me ? 1 : nameOf(a.person_id).localeCompare(nameOf(b.person_id)),
    );
    const mine = charge.shares.find((s) => s.person_id === me);

    return (
        <Card className={cn('budget-charge', coverage.overdue && 'budget-charge--overdue')}>
            <Stack gap="md">
                <header className="budget-charge__head">
                    <div>
                        <h4 className="budget-charge__title">{charge.title}</h4>
                        <p className="muted budget-charge__meta">
                            {categoryLabel(charge.category)} · {groceries ? 'this month' : `due ${formatDue(charge.due_on)}`}
                        </p>
                    </div>
                    <div className="budget-charge__amount">
                        <span>{formatCents(charge.amount_cents)}</span>
                        <span className={cn('pill', `budget-pill--${coverage.overdue ? 'overdue' : coverage.payment}`)}>
                            {coverage.overdue
                                ? 'Past due'
                                : coverage.payment === 'paid'
                                  ? 'Paid'
                                  : coverage.payment === 'part'
                                    ? `${formatCents(coverage.paidTotal)} paid`
                                    : 'Not paid'}
                        </span>
                    </div>
                </header>

                {/* Only visible to people who can see every share */}
                {coverage.split !== 'even' && rows.length === charge.shares.length && (isHost || rows.length > 1) && (
                    <p className="budget-charge__gap">
                        Shares come to {formatCents(coverage.splitGap)} {coverage.split === 'under' ? 'less' : 'more'} than the
                        bill.{isHost ? ' Adjust them below.' : ''}
                    </p>
                )}

                {groceries && (
                    <p className="muted budget-charge__note">
                        From the shopping list: whoever checked items off paid for them. The split is set on the Settings tab.
                    </p>
                )}

                {rows.length > 0 && (
                    <table className="budget-shares">
                        <caption className="sr-only">Who pays what for {charge.title}</caption>
                        <thead>
                            <tr>
                                <th scope="col">Person</th>
                                <th scope="col" className="budget-num">Share</th>
                                <th scope="col" className="budget-num">Paid</th>
                                <th scope="col"><span className="sr-only">Change</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((share) => (
                                <ShareRow
                                    key={share.person_id}
                                    householdId={householdId}
                                    charge={charge}
                                    share={share}
                                    name={share.person_id === me ? 'You' : nameOf(share.person_id)}
                                    canEdit={!groceries && (share.person_id === me || isHost)}
                                />
                            ))}
                        </tbody>
                    </table>
                )}

                {!groceries && !mine && me && (
                    <AddMyself householdId={householdId} charge={charge} me={me} />
                )}
            </Stack>
        </Card>
    );
}

interface ShareRowProps {
    householdId: string;
    charge: BudgetCharge;
    share: ChargeShare;
    name: string;
    canEdit: boolean;
}

function ShareRow({ householdId, charge, share, name, canEdit }: ShareRowProps) {
    const [editing, setEditing] = useState(false);

    return (
        <>
            <tr>
                <th scope="row">{name}</th>
                <td className="budget-num">{formatCents(share.share_cents)}</td>
                <td className="budget-num">
                    {formatCents(share.paid_cents)}
                    {share.paid_cents >= share.share_cents && share.share_cents > 0 && (
                        <span className="sr-only"> (share covered)</span>
                    )}
                </td>
                <td className="budget-shares__action">
                    {canEdit && !editing && (
                        <button type="button" className="text-button" onClick={() => setEditing(true)}>
                            Change<span className="sr-only"> {name === 'You' ? 'your' : `${name}'s`} share</span>
                        </button>
                    )}
                </td>
            </tr>
            {editing && (
                <tr className="budget-shares__editor-row">
                    <td colSpan={4}>
                        <ShareEditor
                            householdId={householdId}
                            charge={charge}
                            share={share}
                            name={name}
                            onDone={() => setEditing(false)}
                        />
                    </td>
                </tr>
            )}
        </>
    );
}

interface ShareEditorProps {
    householdId: string;
    charge: BudgetCharge;
    share: ChargeShare;
    name: string;
    onDone: () => void;
}

/** Change a share and log a payment. Quick buttons cover the usual cases. */
function ShareEditor({ householdId, charge, share, name, onDone }: ShareEditorProps) {
    const [shareText, setShareText] = useState(centsToInput(share.share_cents));
    const [paidText, setPaidText] = useState(centsToInput(share.paid_cents));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const id = (field: string) => `share-${charge.id}-${share.person_id}-${field}`;
    const yours = name === 'You';

    async function save(shareCents: number, paidCents: number) {
        setBusy(true);
        setError(null);
        try {
            await setChargeShare(householdId, charge.id, share.person_id, shareCents, paidCents);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const shareCents = parseDollars(shareText) ?? 0;
        const paidCents = parseDollars(paidText) ?? 0;
        if (Number.isNaN(shareCents) || Number.isNaN(paidCents)) {
            setError('Enter amounts like 600 or 600.00.');
            return;
        }
        void save(shareCents, paidCents);
    }

    const currentShare = parseDollars(shareText);

    return (
        <form className="budget-editor" onSubmit={handleSubmit}>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="budget-editor__quick">
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void save(share.share_cents, share.share_cents)}
                >
                    {yours ? 'I paid my share' : 'Paid their share'}
                </Button>
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void save(share.share_cents, charge.amount_cents)}
                >
                    {yours ? 'I paid the whole bill' : 'Paid the whole bill'}
                </Button>
            </div>
            <div className="budget-editor__fields">
                <label className="budget-field" htmlFor={id('share')}>
                    <span className="field__label">{yours ? 'Your share' : `${name}'s share`}</span>
                    <Input id={id('share')} inputMode="decimal" value={shareText} onChange={(e) => setShareText(e.target.value)} />
                </label>
                <label className="budget-field" htmlFor={id('paid')}>
                    <span className="field__label">Paid toward the bill</span>
                    <Input id={id('paid')} inputMode="decimal" value={paidText} onChange={(e) => setPaidText(e.target.value)} />
                </label>
            </div>
            {currentShare !== null && !Number.isNaN(currentShare) && currentShare !== share.share_cents && (
                <p className="muted budget-editor__hint">
                    This changes the share for {charge.title} this month only. Standing shares are on the Bills tab.
                </p>
            )}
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

/** For a bill you're not part of: chip in or log a payment toward it. */
function AddMyself({ householdId, charge, me }: { householdId: string; charge: BudgetCharge; me: string }) {
    const [open, setOpen] = useState(false);
    if (!open) {
        return (
            <button type="button" className="text-button budget-charge__join" onClick={() => setOpen(true)}>
                Chip in or log a payment toward this
            </button>
        );
    }
    return (
        <ShareEditor
            householdId={householdId}
            charge={charge}
            share={{ person_id: me, share_cents: 0, paid_cents: 0 }}
            name="You"
            onDone={() => setOpen(false)}
        />
    );
}
