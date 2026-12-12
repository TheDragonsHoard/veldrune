import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Select, Stack, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { amountText, formatPoints, parseAmount } from './allowanceMath';
import {
    addPoints,
    deleteReward,
    saveReward,
    setAllowanceSettings,
    setChorePoints,
    setOneOffPoints,
    useChoreValues,
    type AllowanceSettings,
    type Balance,
    type Reward,
} from './allowanceApi';

interface HostAllowanceProps {
    householdId: string;
    settings: AllowanceSettings;
    balances: Balance[];
    rewards: Reward[];
}

/** The Host's part of Chores > Allowance: settings, what chores are worth, bonuses and payouts, rewards. */
export function HostAllowance({ householdId, settings, balances, rewards }: HostAllowanceProps) {
    const on = settings.money_on || settings.rewards_on;
    return (
        <section aria-labelledby="host-allowance-title" className="allowance-section allowance-host">
            <h2 id="host-allowance-title" className="allowance-heading">
                Host settings
            </h2>
            <SettingsCard householdId={householdId} settings={settings} />
            {on && <ChoreValues householdId={householdId} money={settings.money_on} />}
            {on && balances.length > 0 && <GiveOrPay householdId={householdId} money={settings.money_on} balances={balances} />}
            {settings.rewards_on && <RewardsEditor householdId={householdId} money={settings.money_on} rewards={rewards} />}
        </section>
    );
}

function SettingsCard({ householdId, settings }: { householdId: string; settings: AllowanceSettings }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function change(moneyOn: boolean, rewardsOn: boolean) {
        setBusy(true);
        setError(null);
        try {
            await setAllowanceSettings(householdId, moneyOn, rewardsOn);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card className="allowance-card">
            <fieldset className="med-fieldset" disabled={busy}>
                <legend>What chores earn</legend>
                <label className="med-check">
                    <input type="checkbox" checked={settings.money_on} onChange={(e) => void change(e.target.checked, settings.rewards_on)} />
                    Allowance: points are money (100 points is $1), and you record what you pay out
                </label>
                <label className="med-check">
                    <input type="checkbox" checked={settings.rewards_on} onChange={(e) => void change(settings.money_on, e.target.checked)} />
                    Rewards: a list you set, bought with points
                </label>
            </fieldset>
            <p className="muted allowance-card__note">
                With both off, chores earn nothing and this tab is hidden from everyone else. Balances are kept if you turn it back on.
            </p>
            {error && <Alert tone="error">{error}</Alert>}
        </Card>
    );
}

function ValueInput({ id, label, points, money, onSave }: { id: string; label: string; points: number; money: boolean; onSave: (points: number) => Promise<void> }) {
    const [text, setText] = useState(amountText(points, money));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const parsed = text.trim() === '' ? 0 : parseAmount(text, money);
    const changed = parsed !== null && parsed !== points;

    async function save(event: FormEvent) {
        event.preventDefault();
        if (parsed === null) return setError(money ? 'Enter dollars, like 0.50' : 'Enter whole points');
        setBusy(true);
        setError(null);
        try {
            await onSave(parsed);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="allowance-value" onSubmit={(e) => void save(e)}>
            <label htmlFor={id} className="allowance-value__label">
                {label}
            </label>
            <span className="allowance-value__field">
                {money && <span aria-hidden="true">$</span>}
                <Input id={id} inputMode="decimal" value={text} placeholder="0" onChange={(e) => setText(e.target.value)} />
                {!money && <span>points</span>}
            </span>
            <Button type="submit" variant="ghost" size="sm" loading={busy} disabled={!changed}>
                Save
            </Button>
            {error && <span className="field__error allowance-value__error">{error}</span>}
        </form>
    );
}

function ChoreValues({ householdId, money }: { householdId: string; money: boolean }) {
    const { definitions, oneOffs, loading } = useChoreValues(householdId, true);
    return (
        <Card className="allowance-card">
            <h3 className="allowance-card__title">What each chore is worth</h3>
            <p className="muted allowance-card__note">Paid to the person a chore is given to when it's ticked off, and taken back if it's un-ticked.</p>
            {loading && <p className="muted">Loading…</p>}
            {!loading && definitions.length === 0 && oneOffs.length === 0 && <p className="muted">No chores yet.</p>}
            <Stack gap="sm">
                {definitions.map((d) => (
                    <ValueInput
                        key={`${d.id}-${money}`}
                        id={`value-${d.id}`}
                        label={d.title}
                        points={d.points}
                        money={money}
                        onSave={(points) => setChorePoints(householdId, d.id, points)}
                    />
                ))}
                {oneOffs.length > 0 && <h4 className="allowance-card__sub">Pushed chores still open</h4>}
                {oneOffs.map((o) => (
                    <ValueInput
                        key={`${o.id}-${money}`}
                        id={`value-${o.id}`}
                        label={o.title}
                        points={o.points}
                        money={money}
                        onSave={(points) => setOneOffPoints(householdId, o.id, points)}
                    />
                ))}
            </Stack>
        </Card>
    );
}

function GiveOrPay({ householdId, money, balances }: { householdId: string; money: boolean; balances: Balance[] }) {
    const [person, setPerson] = useState(balances[0]?.person_id ?? '');
    const [kind, setKind] = useState<'bonus' | 'payout'>(money ? 'payout' : 'bonus');
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<string | null>(null);

    async function submit(event: FormEvent) {
        event.preventDefault();
        const points = parseAmount(amount, money);
        if (!points) return setError(money ? 'Enter dollars, like 5.00' : 'Enter whole points');
        setBusy(true);
        setError(null);
        setDone(null);
        try {
            await addPoints(householdId, person, points, kind, note);
            const who = balances.find((b) => b.person_id === person)?.display_name ?? '';
            setDone(`${kind === 'payout' ? 'Paid' : 'Gave'} ${who} ${formatPoints(points, money)}.`);
            setAmount('');
            setNote('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card className="allowance-card">
            <h3 className="allowance-card__title">{money ? 'Pay out or give a bonus' : 'Give a bonus'}</h3>
            <form onSubmit={(e) => void submit(e)}>
                <Stack gap="md">
                    <div className="chore-form__grid">
                        <FormField label="Who" htmlFor="givePerson">
                            <Select id="givePerson" value={person} onChange={(e) => setPerson(e.target.value)}>
                                {balances.map((b) => (
                                    <option key={b.person_id} value={b.person_id}>
                                        {b.display_name} ({formatPoints(b.balance, money)})
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                        {money && (
                            <FormField label="What" htmlFor="giveKind">
                                <Select id="giveKind" value={kind} onChange={(e) => setKind(e.target.value as 'bonus' | 'payout')}>
                                    <option value="payout">Paid out (takes it off the balance)</option>
                                    <option value="bonus">Bonus (adds to the balance)</option>
                                </Select>
                            </FormField>
                        )}
                        <FormField label={money ? 'Amount ($)' : 'Points'} htmlFor="giveAmount">
                            <Input id="giveAmount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                        </FormField>
                        <FormField label="Note" htmlFor="giveNote">
                            <Input id="giveNote" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
                        </FormField>
                    </div>
                    {error && <Alert tone="error">{error}</Alert>}
                    {done && <Alert tone="success">{done}</Alert>}
                    <div>
                        <Button type="submit" variant="secondary" loading={busy}>
                            {kind === 'payout' ? 'Record payment' : 'Give bonus'}
                        </Button>
                    </div>
                </Stack>
            </form>
        </Card>
    );
}

function RewardsEditor({ householdId, money, rewards }: { householdId: string; money: boolean; rewards: Reward[] }) {
    const confirm = useConfirm();
    const [editing, setEditing] = useState<Reward | null>(null);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [cost, setCost] = useState('');
    const [active, setActive] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [titleError, setTitleError] = useState<string | null>(null);

    function edit(reward: Reward | null) {
        setEditing(reward);
        setTitle(reward?.title ?? '');
        setDescription(reward?.description ?? '');
        setCost(reward ? amountText(reward.cost, money) : '');
        setActive(reward?.active ?? true);
        setError(null);
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        const points = parseAmount(cost, money);
        if (!title.trim()) return setTitleError('Name the reward.');
        setTitleError(null);
        if (!points) return setError(money ? 'Enter what it costs in dollars' : 'Enter what it costs in points');
        setBusy(true);
        setError(null);
        try {
            await saveReward(householdId, editing?.id ?? null, title, description, points, active);
            edit(null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove(reward: Reward) {
        if (!(await confirm(`Delete ${reward.title}? Requests already made keep their name.`))) return;
        try {
            await deleteReward(householdId, reward.id);
            if (editing?.id === reward.id) edit(null);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <Card className="allowance-card">
            <h3 className="allowance-card__title">Your rewards</h3>
            <p className="muted allowance-card__note">Ideas: a later bedtime, choosing dinner, a movie night, screen time, a trip for ice cream.</p>
            {rewards.length > 0 && (
                <ul className="allowance-list">
                    {rewards.map((reward) => (
                        <li key={reward.id} className="allowance-row">
                            <span className="allowance-row__main">
                                <strong>{reward.title}</strong>
                                <span className="allowance-row__meta">
                                    {formatPoints(reward.cost, money)}
                                    {!reward.active && ' · Hidden'}
                                </span>
                            </span>
                            <span className="allowance-row__actions">
                                <Button variant="ghost" size="sm" onClick={() => edit(reward)}>
                                    Edit
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => void remove(reward)}>
                                    Delete
                                </Button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            <form onSubmit={(e) => void submit(e)}>
                <Stack gap="md">
                    <h4 className="allowance-card__sub">{editing ? `Edit ${editing.title}` : 'Add a reward'}</h4>
                    <div className="chore-form__grid">
                        <FormField label="Reward" htmlFor="rewardTitle" error={titleError ?? undefined}>
                            <Input
                                id="rewardTitle"
                                value={title}
                                maxLength={120}
                                onChange={(e) => {
                                    setTitle(e.target.value);
                                    setTitleError(null);
                                }}
                            />
                        </FormField>
                        <FormField label={money ? 'Costs ($)' : 'Costs (points)'} htmlFor="rewardCost">
                            <Input id="rewardCost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
                        </FormField>
                    </div>
                    <FormField label="Details" htmlFor="rewardDescription">
                        <Input id="rewardDescription" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
                    </FormField>
                    {editing && (
                        <label className="med-check">
                            <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
                            Hidden (not offered for now)
                        </label>
                    )}
                    {error && <Alert tone="error">{error}</Alert>}
                    <div className="allowance-row__actions">
                        <Button type="submit" variant="secondary" loading={busy}>
                            {editing ? 'Save reward' : 'Add reward'}
                        </Button>
                        {editing && (
                            <Button variant="ghost" onClick={() => edit(null)}>
                                Cancel
                            </Button>
                        )}
                    </div>
                </Stack>
            </form>
        </Card>
    );
}
