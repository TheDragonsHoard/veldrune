import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Row, RowList, Select, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import type { HouseholdMember } from '../members/memberApi';
import { centsToInput, formatCents, parseDollars } from '../../lib/money';
import { deleteSettlement, recordSettlement } from './budgetApi';
import { useBudgetBalances, useSettlements } from './useBudget';
import { formatMonthDayYear, localDay } from '../../lib/dates';

interface BalancesViewProps {
    householdId: string;
    me: string | null;
    isHost: boolean;
    members: HouseholdMember[];
    nameOf: (personId: string) => string;
    privateMode: boolean;
}

/**
 * Who owes whom, paying each other back, and the record of payments. On The
 * Estate Ledger (Dec 6, 2026): each debt is a ruled row with its amount in the
 * figure column, rather than a tinted box per pairing.
 */
export function BalancesView({ householdId, me, isHost, members, nameOf, privateMode }: BalancesViewProps) {
    const balances = useBudgetBalances(householdId);
    const settlements = useSettlements(householdId);
    const confirm = useConfirm();
    const [prefill, setPrefill] = useState<{ from: string; to: string; amount: number } | null>(null);
    const [error, setError] = useState<string | null>(null);

    const who = (id: string) => (id === me ? 'You' : nameOf(id));
    const owes = balances.data?.owes ?? [];
    const nets = [...(balances.data?.nets ?? new Map<string, number>()).entries()];

    async function handleDelete(id: string) {
        if (!(await confirm('Remove this payment? Balances will go back to how they were before it.'))) return;
        setError(null);
        try {
            await deleteSettlement(householdId, id);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <Stack gap="lg">
            <section className="section">
                <div className="section-head">
                    <h2 className="section-head__title">Who owes whom</h2>
                    {owes.length > 0 && <span className="section-head__figure">{owes.length}</span>}
                </div>
                {balances.error && <Alert tone="error">{balances.error}</Alert>}
                {balances.loading ? (
                    <div className="center">
                        <Spinner />
                    </div>
                ) : owes.length === 0 ? (
                    <p className="empty-line">{privateMode && !isHost ? "You're even with everyone." : "Everyone's even."}</p>
                ) : (
                    <RowList label="Who owes whom">
                        {owes.map((o) => (
                            <Row
                                key={`${o.from}-${o.to}`}
                                className={cn('budget-owe', (o.from === me || o.to === me) && 'budget-owe--mine')}
                                title={
                                    <>
                                        <strong>{who(o.from)}</strong> {o.from === me ? 'owe' : 'owes'}{' '}
                                        <strong>{o.to === me ? 'you' : nameOf(o.to)}</strong>
                                    </>
                                }
                                figure={formatCents(o.amount)}
                                actions={
                                    (o.from === me || o.to === me || isHost) && (
                                        <Button size="sm" variant="secondary" onClick={() => setPrefill({ from: o.from, to: o.to, amount: o.amount })}>
                                            Record payment
                                        </Button>
                                    )
                                }
                            />
                        ))}
                    </RowList>
                )}
                <p className="section__note">
                    Worked out from every bill so far: what each person paid against their share, plus payments between
                    people, settled in as few payments as possible.
                </p>
            </section>

            {nets.length > 1 && (
                <section className="section">
                    <div className="section-head">
                        <h2 className="section-head__title">Each person</h2>
                    </div>
                    <RowList label="Each person's balance">
                        {nets.map(([id, net]) => (
                            <Row
                                key={id}
                                title={who(id)}
                                figure={
                                    <span className={cn(net > 0 && 'budget-net--up', net < 0 && 'budget-net--down')}>
                                        {net === 0 ? 'Even' : net > 0 ? `Owed ${formatCents(net)}` : `Owes ${formatCents(-net)}`}
                                    </span>
                                }
                            />
                        ))}
                    </RowList>
                </section>
            )}

            <SettlementForm
                key={prefill ? `${prefill.from}-${prefill.to}-${prefill.amount}` : 'blank'}
                householdId={householdId}
                me={me}
                isHost={isHost}
                members={members}
                prefill={prefill}
                onDone={() => setPrefill(null)}
            />

            <section className="section">
                <div className="section-head">
                    <h2 className="section-head__title">Payments between people</h2>
                </div>
                {error && <Alert tone="error">{error}</Alert>}
                {settlements.error && <Alert tone="error">{settlements.error}</Alert>}
                {(settlements.data ?? []).length === 0 ? (
                    <p className="empty-line">None recorded yet.</p>
                ) : (
                    <RowList label="Payments between people">
                        {(settlements.data ?? []).map((s) => (
                            <Row
                                key={s.id}
                                title={
                                    <>
                                        <strong>{who(s.from_person)}</strong> paid{' '}
                                        <strong>{s.to_person === me ? 'you' : nameOf(s.to_person)}</strong>
                                    </>
                                }
                                meta={[formatMonthDayYear(s.settled_on), s.note].filter(Boolean).join(' · ')}
                                figure={formatCents(s.amount_cents)}
                                actions={
                                    (s.recorded_by === me || isHost) && (
                                        <button type="button" className="text-button" onClick={() => void handleDelete(s.id)}>
                                            Remove<span className="sr-only"> this payment</span>
                                        </button>
                                    )
                                }
                            />
                        ))}
                    </RowList>
                )}
            </section>
        </Stack>
    );
}

interface SettlementFormProps {
    householdId: string;
    me: string | null;
    isHost: boolean;
    members: HouseholdMember[];
    prefill: { from: string; to: string; amount: number } | null;
    onDone: () => void;
}

function SettlementForm({ householdId, me, isHost, members, prefill, onDone }: SettlementFormProps) {
    const others = members.filter((m) => m.person_id !== me);
    const [from, setFrom] = useState(prefill?.from ?? me ?? '');
    const [to, setTo] = useState(prefill?.to ?? others[0]?.person_id ?? '');
    const [amount, setAmount] = useState(prefill ? centsToInput(prefill.amount) : '');
    const [amountError, setAmountError] = useState<string | null>(null);
    const [note, setNote] = useState('');
    const [day, setDay] = useState(localDay());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const cents = parseDollars(amount);
        if (cents === null || Number.isNaN(cents) || cents <= 0) {
            setAmountError('Enter an amount above zero, like 40.00.');
            return;
        }
        if (from === to) {
            setError('Choose two different people.');
            return;
        }
        if (!isHost && from !== me && to !== me) {
            setError('You can record payments you made or received.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await recordSettlement(householdId, { from, to, amountCents: cents, note, settledOn: day });
            setSaved(`Recorded ${formatCents(cents)}.`);
            setAmount('');
            setNote('');
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const nameFor = (m: HouseholdMember) => (m.person_id === me ? 'You' : m.display_name);

    return (
        <section className="section">
            <div className="section-head">
                <h2 className="section-head__title">Record a payment</h2>
            </div>
            <p className="section__note">When someone pays someone else back. Nothing moves money; it's a record.</p>
            <form className="section__form" onSubmit={handleSubmit}>
                <Stack gap="md">
                    {error && <Alert tone="error">{error}</Alert>}
                    {saved && <Alert tone="success">{saved}</Alert>}
                    <div className="budget-settle__fields">
                        <FormField label="Who paid" htmlFor="settleFrom">
                            <Select id="settleFrom" value={from} onChange={(e) => setFrom(e.target.value)}>
                                {members.map((m) => (
                                    <option key={m.person_id} value={m.person_id}>
                                        {nameFor(m)}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                        <FormField label="Who they paid" htmlFor="settleTo">
                            <Select id="settleTo" value={to} onChange={(e) => setTo(e.target.value)}>
                                {members.map((m) => (
                                    <option key={m.person_id} value={m.person_id}>
                                        {nameFor(m)}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                        <FormField label="Amount" htmlFor="settleAmount" error={amountError ?? undefined}>
                            <Input
                                id="settleAmount"
                                inputMode="decimal"
                                placeholder="40.00"
                                value={amount}
                                onChange={(e) => {
                                    setAmount(e.target.value);
                                    setAmountError(null);
                                }}
                            />
                        </FormField>
                        <FormField label="Date" htmlFor="settleDay">
                            <Input id="settleDay" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
                        </FormField>
                    </div>
                    <FormField label="Note" htmlFor="settleNote" hint="Optional">
                        <Input id="settleNote" maxLength={200} placeholder="Venmo for rent" value={note} onChange={(e) => setNote(e.target.value)} />
                    </FormField>
                    <div className="row">
                        <Button type="submit" loading={busy}>
                            Record payment
                        </Button>
                    </div>
                </Stack>
            </form>
        </section>
    );
}
