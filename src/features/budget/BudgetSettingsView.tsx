import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import type { HouseholdMember } from '../members/memberApi';
import { saveGroceryShares, saveSettings, type BudgetSetup, type Visibility } from './budgetApi';
import { percentEvenly } from './budgetMath';
import { useBudgetSetup } from './useBudget';

interface SettingsViewProps {
    householdId: string;
    me: string | null;
    isHost: boolean;
    members: HouseholdMember[];
}

/** The Host's choices: who sees what, when the budget starts, and how groceries split. */
export function BudgetSettingsView({ householdId, me, isHost, members }: SettingsViewProps) {
    const { data, loading, error } = useBudgetSetup(householdId);

    if (loading || !data) {
        return error ? <Alert tone="error">{error}</Alert> : (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (!isHost) {
        const split = data.groceryShares.find((g) => g.person_id === me);
        return (
            <section className="section">
                <div className="section-head">
                    <h2 className="section-head__title">How this budget works</h2>
                </div>
                <p>
                    The Host sets up the bills and the starting shares. You can change your own share of any bill and log what
                    you've paid.
                </p>
                <p>
                    {data.settings.visibility === 'shared'
                        ? 'Everyone in the household can see every share, payment and balance.'
                        : 'Money is private: you see the bills, your own shares and payments, and only what you owe or are owed.'}
                </p>
                <p>
                    {data.settings.reminder_days > 0
                        ? `You'll get a reminder ${data.settings.reminder_days === 1 ? 'the day before' : `${data.settings.reminder_days} days before`} a bill is due if your share isn't paid.`
                        : 'Bill reminders are off.'}
                </p>
                <p>
                    Groceries:{' '}
                    {split
                        ? `your share is ${split.percent}% of what's bought each month.`
                        : data.groceryShares.length
                          ? "you aren't part of the groceries split."
                          : "they aren't split yet."}
                </p>
            </section>
        );
    }

    return (
        <Stack gap="lg">
            <VisibilityForm key={`${data.settings.visibility}-${data.settings.started_on}-${data.settings.reminder_days}`} householdId={householdId} setup={data} />
            <GroceriesForm key={data.groceryShares.map((g) => `${g.person_id}:${g.percent}`).join()} householdId={householdId} setup={data} members={members} me={me} />
        </Stack>
    );
}

function VisibilityForm({ householdId, setup }: { householdId: string; setup: BudgetSetup }) {
    const [visibility, setVisibility] = useState<Visibility>(setup.settings.visibility);
    const [startedOn, setStartedOn] = useState(setup.settings.started_on);
    const [reminderDays, setReminderDays] = useState(setup.settings.reminder_days);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
            await saveSettings(householdId, {
                visibility,
                started_on: startedOn,
                reminder_days: reminderDays,
                time_zone: setup.settings.time_zone,
            });
            setMessage({ tone: 'success', text: 'Saved.' });
        } catch (err) {
            setMessage({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="section">
            <div className="section-head">
                <h2 className="section-head__title">Who sees what</h2>
                <span className="section-head__figure">Privacy</span>
            </div>
            <form className="section__form" onSubmit={handleSubmit}>
                <Stack gap="md">
                    {message && <Alert tone={message.tone}>{message.text}</Alert>}
                    <fieldset className="budget-choice">
                        <legend className="sr-only">Visibility</legend>
                        <label className="share-option">
                            <input type="radio" name="visibility" checked={visibility === 'shared'} onChange={() => setVisibility('shared')} />
                            <span>
                                <strong>Shared.</strong> Everyone sees every share, payment and who owes whom.
                            </span>
                        </label>
                        <label className="share-option">
                            <input type="radio" name="visibility" checked={visibility === 'private'} onChange={() => setVisibility('private')} />
                            <span>
                                <strong>Private.</strong> Members see the bills, their own shares and payments, and only what they
                                owe or are owed. You still see everything.
                            </span>
                        </label>
                    </fieldset>
                    <FormField
                        label="Reminders"
                        htmlFor="budgetReminders"
                        hint={
                            reminderDays > 0
                                ? `A notification goes to anyone whose share isn't paid yet, on the morning ${reminderDays === 1 ? 'the day before' : `${reminderDays} days before`} a bill is due (${setup.settings.time_zone.replace('_', ' ')} time).`
                                : 'Nobody is reminded about bills.'
                        }
                    >
                        <select
                            id="budgetReminders"
                            className="input"
                            value={reminderDays}
                            onChange={(e) => setReminderDays(Number(e.target.value))}
                        >
                            <option value={0}>Off</option>
                            <option value={1}>1 day before</option>
                            <option value={2}>2 days before</option>
                            <option value={3}>3 days before</option>
                            <option value={5}>5 days before</option>
                            <option value={7}>A week before</option>
                        </select>
                    </FormField>
                    <FormField label="Budget starts" htmlFor="budgetStart" hint="Bills and groceries before this date don't count toward balances">
                        <Input id="budgetStart" type="date" value={startedOn} onChange={(e) => setStartedOn(e.target.value)} />
                    </FormField>
                    <div className="row">
                        <Button type="submit" loading={busy}>
                            Save
                        </Button>
                    </div>
                </Stack>
            </form>
        </section>
    );
}

function GroceriesForm({
    householdId,
    setup,
    members,
    me,
}: {
    householdId: string;
    setup: BudgetSetup;
    members: HouseholdMember[];
    me: string | null;
}) {
    const [percents, setPercents] = useState<Record<string, string>>(() =>
        Object.fromEntries(members.map((m) => [m.person_id, String(setup.groceryShares.find((g) => g.person_id === m.person_id)?.percent ?? 0)])),
    );
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

    const total = Object.values(percents).reduce((sum, v) => sum + (Number(v) || 0), 0);

    async function save(shares: { person_id: string; percent: number }[], text: string) {
        setBusy(true);
        setMessage(null);
        try {
            await saveGroceryShares(householdId, shares);
            setMessage({ tone: 'success', text });
        } catch (err) {
            setMessage({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const shares = members
            .map((m) => ({ person_id: m.person_id, percent: Number(percents[m.person_id]) || 0 }))
            .filter((s) => s.percent > 0);
        if (Math.abs(total - 100) > 0.01) {
            setMessage({ tone: 'error', text: `The split adds up to ${Math.round(total * 100) / 100}%. It needs to be 100%.` });
            return;
        }
        void save(shares, 'Groceries split saved.');
    }

    return (
        <section className="section">
            <div className="section-head">
                <h2 className="section-head__title">Split what's bought</h2>
                <span className="section-head__figure">Groceries</span>
            </div>
            <form className="section__form" onSubmit={handleSubmit}>
                <Stack gap="md">
                    <p>
                        Each month, prices entered on checked-off shopping items become a Groceries bill. Whoever checked an item
                        off paid for it; the total is split by these percentages.
                    </p>
                    {message && <Alert tone={message.tone}>{message.text}</Alert>}
                    <div className="budget-form__shares">
                        {members.map((m) => (
                            <label key={m.person_id} className="budget-form__share" htmlFor={`grocery-${m.person_id}`}>
                                <span>{m.person_id === me ? 'You' : m.display_name}</span>
                                <span className="budget-percent">
                                    <Input
                                        id={`grocery-${m.person_id}`}
                                        inputMode="decimal"
                                        value={percents[m.person_id] ?? '0'}
                                        onChange={(e) => setPercents((prev) => ({ ...prev, [m.person_id]: e.target.value }))}
                                    />
                                    <span aria-hidden="true">%</span>
                                </span>
                            </label>
                        ))}
                        <div className="budget-form__share-total">
                            <span className={Math.abs(total - 100) > 0.01 ? 'budget-charge__gap' : undefined}>
                                Total: {Math.round(total * 100) / 100}%
                            </span>
                            <button
                                type="button"
                                className="text-button"
                                onClick={() =>
                                    setPercents(Object.fromEntries([...percentEvenly(members.map((m) => m.person_id))].map(([id, p]) => [id, String(p)])))
                                }
                            >
                                Split evenly
                            </button>
                        </div>
                    </div>
                    <div className="row">
                        <Button type="submit" loading={busy}>
                            Save split
                        </Button>
                        {setup.groceryShares.length > 0 && (
                            <Button variant="ghost" disabled={busy} onClick={() => void save([], "Groceries won't be split.")}>
                                Don't split groceries
                            </Button>
                        )}
                    </div>
                </Stack>
            </form>
        </section>
    );
}
