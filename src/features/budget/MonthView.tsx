import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Alert, Button, Caps, IconButton, Input, Ledger, Spinner, Stack, Stat, StatStrip } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { formatMonthDay } from '../../lib/dates';
import { centsToInput, formatCents, parseDollars } from '../../lib/money';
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

// "Dec 5": lib/dates writes this everywhere a month and day are shown
const formatDue = formatMonthDay;

interface MonthViewProps {
    householdId: string;
    month: string;
    onMonthChange: (month: string) => void;
    me: string | null;
    isHost: boolean;
    nameOf: (personId: string) => string;
    billsLink: string;
}

/**
 * One month: what's due, each person's share, and what's been paid. On The
 * Estate Ledger (Dec 6, 2026): the month's four figures in a strip, then one
 * ruled section per charge, with its shares as a real table so the amounts line
 * up down the page.
 */
export function MonthView({ householdId, month, onMonthChange, me, isHost, nameOf, billsLink }: MonthViewProps) {
    const { data, loading, error } = useBudgetMonth(householdId, month);
    const charges = data ?? [];
    const summary = monthSummary(charges, me);
    const thisMonth = monthKeyOf(new Date());

    return (
        <Stack gap="lg">
            <div className="budget-month-nav">
                <IconButton label="Previous month" icon={<ChevronLeftIcon />} size="sm" onClick={() => onMonthChange(shiftMonth(month, -1))} />
                <p className="budget-month-nav__label" aria-live="polite">
                    {monthLabel(month)}
                </p>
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
                <section className="section">
                    <div className="section-head">
                        <h2 className="section-head__title">Nothing due in {monthLabel(month)}</h2>
                    </div>
                    <p className="section__note">
                        {isHost ? (
                            <>
                                Add the household's bills on the <Link to={billsLink} className="link">Bills tab</Link>, and
                                they'll show up here each month.
                            </>
                        ) : (
                            'Bills the Host adds show up here each month.'
                        )}
                    </p>
                </section>
            ) : (
                <>
                    <StatStrip>
                        <Stat label="Due this month" value={formatCents(summary.total)} />
                        <Stat label="Paid so far" value={formatCents(summary.paid)} />
                        <Stat label="Your share" value={formatCents(summary.myShare)} />
                        <Stat label="You've paid" value={formatCents(summary.myPaid)} />
                    </StatStrip>

                    {summary.overdue > 0 && (
                        <p className="budget-overdue">
                            {summary.overdue} {summary.overdue === 1 ? 'bill is' : 'bills are'} past due and not fully paid.
                        </p>
                    )}

                    {charges.map((charge) => (
                        <ChargeSection
                            key={charge.id}
                            householdId={householdId}
                            charge={charge}
                            me={me}
                            isHost={isHost}
                            nameOf={nameOf}
                        />
                    ))}
                </>
            )}
        </Stack>
    );
}

interface ChargeSectionProps {
    householdId: string;
    charge: BudgetCharge;
    me: string | null;
    isHost: boolean;
    nameOf: (personId: string) => string;
}

function ChargeSection({ householdId, charge, me, isHost, nameOf }: ChargeSectionProps) {
    const coverage = coverageOf(charge);
    const groceries = charge.kind === 'groceries';
    // Your own row first, then everyone else by name
    const rows = [...charge.shares].sort((a, b) =>
        a.person_id === me ? -1 : b.person_id === me ? 1 : nameOf(a.person_id).localeCompare(nameOf(b.person_id)),
    );
    const mine = charge.shares.find((s) => s.person_id === me);
    // Only a changeable share gets the column: groceries come from the list, and
    // someone outside a bill chips in from the line under the table instead
    const canChange = !groceries && (isHost || (me !== null && rows.some((s) => s.person_id === me)));
    const status = coverage.overdue
        ? 'Past due'
        : coverage.payment === 'paid'
          ? 'Paid'
          : coverage.payment === 'part'
            ? `${formatCents(coverage.paidTotal)} paid`
            : 'Not paid';

    return (
        <section className="section">
            <div className="section-head">
                <h2 className="section-head__title">{charge.title}</h2>
                <span className="section-head__figure">{formatCents(charge.amount_cents)}</span>
            </div>
            <p className="section__note">
                {categoryLabel(charge.category)} · {groceries ? 'this month' : `due ${formatDue(charge.due_on)}`} ·{' '}
                <Caps as="span" className={cn('pill', `budget-pill--${coverage.overdue ? 'overdue' : coverage.payment}`)}>
                    {status}
                </Caps>
            </p>

            {/* Only visible to people who can see every share */}
            {coverage.split !== 'even' && rows.length === charge.shares.length && (isHost || rows.length > 1) && (
                <p className="budget-charge__gap">
                    Shares come to {formatCents(coverage.splitGap)} {coverage.split === 'under' ? 'less' : 'more'} than the
                    bill.{isHost ? ' Adjust them below.' : ''}
                </p>
            )}

            {groceries && (
                <p className="section__note">
                    From the shopping list: whoever checked items off paid for them. The split is set on the Settings tab.
                </p>
            )}

            {rows.length > 0 && (
                <Ledger
                    stack
                    className="budget-shares-table"
                    caption={`Who pays what for ${charge.title}`}
                    columns={[
                        { key: 'person', label: 'Person' },
                        { key: 'share', label: 'Share', numeric: true },
                        { key: 'paid', label: 'Paid', numeric: true },
                        // The Change link sits right, so its heading does too
                        ...(canChange ? [{ key: 'change', label: 'Change', numeric: true }] : []),
                    ]}
                >
                    {rows.map((share) => (
                        <ShareRow
                            key={share.person_id}
                            householdId={householdId}
                            charge={charge}
                            share={share}
                            name={share.person_id === me ? 'You' : nameOf(share.person_id)}
                            canEdit={canChange && (share.person_id === me || isHost)}
                            showAction={canChange}
                        />
                    ))}
                </Ledger>
            )}

            {!groceries && !mine && me && <AddMyself householdId={householdId} charge={charge} me={me} />}
        </section>
    );
}

interface ShareRowProps {
    householdId: string;
    charge: BudgetCharge;
    share: ChargeShare;
    name: string;
    canEdit: boolean;
    showAction: boolean;
}

function ShareRow({ householdId, charge, share, name, canEdit, showAction }: ShareRowProps) {
    const [editing, setEditing] = useState(false);

    return (
        <>
            <tr>
                <th scope="row">{name}</th>
                <td className="ledger__num" data-label="Share">
                    {formatCents(share.share_cents)}
                </td>
                <td className="ledger__num" data-label="Paid">
                    {formatCents(share.paid_cents)}
                    {share.paid_cents >= share.share_cents && share.share_cents > 0 && (
                        <span className="sr-only"> (share covered)</span>
                    )}
                </td>
                {/* No data-label on the Change cell: the button already says whose share it
                    changes, and a label there would make a card read "Change Change your share" */}
                {showAction && (
                    <td className="ledger__num">
                        {canEdit && !editing && (
                            <button type="button" className="text-button" onClick={() => setEditing(true)}>
                                Change<span className="sr-only"> {name === 'You' ? 'your' : `${name}'s`} share</span>
                            </button>
                        )}
                    </td>
                )}
            </tr>
            {editing && (
                <tr>
                    <td colSpan={showAction ? 4 : 3} className="ledger__span">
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
                <p className="budget-editor__hint">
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
            <div className="section__actions">
                <button type="button" className="text-button" onClick={() => setOpen(true)}>
                    Chip in or log a payment toward this
                </button>
            </div>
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
