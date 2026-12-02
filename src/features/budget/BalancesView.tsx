import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import type { HouseholdMember } from '../members/memberApi';
import { formatCents, parseDollars } from '../shopping/money';
import { deleteSettlement, recordSettlement } from './budgetApi';
import { useBudgetBalances, useSettlements } from './useBudget';

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function formatDay(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return dayFormat.format(new Date(y, m - 1, d));
}

function todayIso(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface BalancesViewProps {
    householdId: string;
    me: string | null;
    isHost: boolean;
    members: HouseholdMember[];
    nameOf: (personId: string) => string;
    privateMode: boolean;
}

/** Who owes whom, paying each other back, and the record of payments. */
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
            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Settle up</p>
                        <h3>Who owes whom</h3>
                    </header>
                    {balances.error && <Alert tone="error">{balances.error}</Alert>}
                    {balances.loading ? (
                        <div className="center">
                            <Spinner />
                        </div>
                    ) : owes.length === 0 ? (
                        <p className="budget-even">{privateMode && !isHost ? "You're even with everyone." : "Everyone's even."}</p>
                    ) : (
                        <ul className="list-reset budget-owes">
                            {owes.map((o) => (
                                <li key={`${o.from}-${o.to}`} className={cn('budget-owe', (o.from === me || o.to === me) && 'budget-owe--mine')}>
                                    <span>
                                        <strong>{who(o.from)}</strong> {o.from === me ? 'owe' : 'owes'} <strong>{o.to === me ? 'you' : nameOf(o.to)}</strong>
                                    </span>
                                    <span className="budget-owe__amount">{formatCents(o.amount)}</span>
                                    {(o.from === me || o.to === me || isHost) && (
                                        <Button size="sm" variant="secondary" onClick={() => setPrefill({ from: o.from, to: o.to, amount: o.amount })}>
                                            Record payment
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className="muted budget-footnote">
                        Worked out from every bill so far: what each person paid against their share, plus payments
                        between people, settled in as few payments as possible.
                    </p>
                </Stack>
            </Card>

            {nets.length > 1 && (
                <Card>
                    <Stack gap="sm">
                        <h3>Each person</h3>
                        <ul className="list-reset budget-nets">
                            {nets.map(([id, net]) => (
                                <li key={id}>
                                    <span>{who(id)}</span>
                                    <span className={cn('budget-num', net > 0 && 'budget-net--up', net < 0 && 'budget-net--down')}>
                                        {net === 0 ? 'Even' : net > 0 ? `Owed ${formatCents(net)}` : `Owes ${formatCents(-net)}`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </Stack>
                </Card>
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

            <Card>
                <Stack gap="md">
                    <h3>Payments between people</h3>
                    {error && <Alert tone="error">{error}</Alert>}
                    {settlements.error && <Alert tone="error">{settlements.error}</Alert>}
                    {(settlements.data ?? []).length === 0 ? (
                        <p className="muted">None recorded yet.</p>
                    ) : (
                        <ul className="list-reset budget-payments">
                            {(settlements.data ?? []).map((s) => (
                                <li key={s.id}>
                                    <span>
                                        {formatDay(s.settled_on)} · <strong>{who(s.from_person)}</strong> paid{' '}
                                        <strong>{s.to_person === me ? 'you' : nameOf(s.to_person)}</strong>
                                        {s.note && <span className="muted"> · {s.note}</span>}
                                    </span>
                                    <span className="budget-num">{formatCents(s.amount_cents)}</span>
                                    {(s.recorded_by === me || isHost) && (
                                        <button type="button" className="text-button" onClick={() => void handleDelete(s.id)}>
                                            Remove<span className="sr-only"> this payment</span>
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </Stack>
            </Card>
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
    const [amount, setAmount] = useState(prefill ? (prefill.amount / 100).toFixed(2) : '');
    const [note, setNote] = useState('');
    const [day, setDay] = useState(todayIso());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const cents = parseDollars(amount);
        if (cents === null || Number.isNaN(cents) || cents <= 0) {
            setError('Enter an amount above zero, like 40.00.');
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
        <Card>
            <form className="budget-settle" onSubmit={handleSubmit}>
                <Stack gap="md">
                    <h3>Record a payment</h3>
                    <p className="muted">When someone pays someone else back. Nothing moves money; it's a record.</p>
                    {error && <Alert tone="error">{error}</Alert>}
                    {saved && <Alert tone="success">{saved}</Alert>}
                    <div className="budget-settle__fields">
                        <FormField label="Who paid" htmlFor="settleFrom">
                            <select id="settleFrom" className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
                                {members.map((m) => (
                                    <option key={m.person_id} value={m.person_id}>
                                        {nameFor(m)}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Who they paid" htmlFor="settleTo">
                            <select id="settleTo" className="input" value={to} onChange={(e) => setTo(e.target.value)}>
                                {members.map((m) => (
                                    <option key={m.person_id} value={m.person_id}>
                                        {nameFor(m)}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Amount" htmlFor="settleAmount">
                            <Input id="settleAmount" inputMode="decimal" placeholder="40.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
        </Card>
    );
}
