import { useState } from 'react';
import { Alert, Button, FormField, Input, Spinner, Stack, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDayYear } from '../../../lib/dates';
import { useMyPersonId } from '../../../lib/myPerson';
import { archiveHouseholdGoal, joinHouseholdGoal, leaveHouseholdGoal, saveHouseholdGoal, useHouseholdGoal } from './fitnessApi';

/**
 * The one goal the household does together: the Host writes it and everyone
 * joins for themselves, which is the only part of a goal anyone else can see.
 */
export function HouseholdGoalCard({ householdId, isHost }: { householdId: string; isHost: boolean }) {
    const { goal, loading, error } = useHouseholdGoal(householdId);
    const { data: me } = useMyPersonId();
    const confirm = useConfirm();
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [ownError, setOwnError] = useState<string | null>(null);

    const joined = Boolean(me && goal?.joined.includes(me));

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setOwnError(null);
        try {
            await action();
        } catch (err) {
            setOwnError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    if (loading && !goal) return <Spinner />;

    return (
        <section className="household-goal" aria-labelledby="household-goal-title">
            <h3 id="household-goal-title" className="fitness-panel__title">
                Our household goal
            </h3>
            {error && <Alert tone="error">{error}</Alert>}
            {ownError && <Alert tone="error">{ownError}</Alert>}

            {goal ? (
                <>
                    <p className="household-goal__title">{goal.title}</p>
                    {goal.description && <p className="muted">{goal.description}</p>}
                    <p className="muted">
                        {goal.targetDate ? `By ${formatMonthDayYear(goal.targetDate)} · ` : ''}
                        {goal.joined.length} {goal.joined.length === 1 ? 'person has' : 'people have'} joined
                    </p>
                    <div className="household-goal__actions">
                        {joined ? (
                            <Button variant="secondary" loading={busy} onClick={() => void run(() => leaveHouseholdGoal(goal.id))}>
                                Leave
                            </Button>
                        ) : (
                            <Button loading={busy} onClick={() => void run(() => joinHouseholdGoal(goal.id))}>
                                Join
                            </Button>
                        )}
                        {isHost && (
                            <>
                                <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                                    Edit
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                        void (async () => {
                                            if (!(await confirm('Archive this household goal? Everyone stops seeing it.'))) return;
                                            await run(() => archiveHouseholdGoal(goal.id));
                                        })()
                                    }
                                >
                                    Archive
                                </Button>
                            </>
                        )}
                    </div>
                </>
            ) : (
                <p className="muted">
                    {isHost
                        ? 'No household goal yet. Set one the whole household can join.'
                        : 'No household goal right now.'}
                </p>
            )}

            {isHost && (editing || !goal) && (
                <HouseholdGoalForm householdId={householdId} goal={editing ? goal ?? undefined : undefined} onDone={() => setEditing(false)} />
            )}
        </section>
    );
}

function HouseholdGoalForm({
    householdId,
    goal,
    onDone,
}: {
    householdId: string;
    goal?: { id: string; title: string; description: string | null; targetDate: string | null };
    onDone: () => void;
}) {
    const [title, setTitle] = useState(goal?.title ?? '');
    const [description, setDescription] = useState(goal?.description ?? '');
    const [date, setDate] = useState(goal?.targetDate ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [titleError, setTitleError] = useState<string | null>(null);

    async function save() {
        if (!title.trim()) return setTitleError('What is the household doing?');
        setTitleError(null);
        setBusy(true);
        setError(null);
        try {
            await saveHouseholdGoal(householdId, { id: goal?.id, title, description, targetDate: date || null });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form
            className="household-goal__form"
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <Stack gap="sm">
                <FormField label="Household goal" htmlFor="hgTitle" error={titleError ?? undefined}>
                    <Input
                        id="hgTitle"
                        value={title}
                        onChange={(event) => {
                            setTitle(event.target.value);
                            setTitleError(null);
                        }}
                        maxLength={120}
                        required
                    />
                </FormField>
                <FormField label="A line about it" htmlFor="hgDescription" hint="Optional">
                    <Input id="hgDescription" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} />
                </FormField>
                <FormField label="By when" htmlFor="hgDate" hint="Optional">
                    <Input id="hgDate" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
                </FormField>
                {error && <Alert tone="error">{error}</Alert>}
                <div>
                    <Button type="submit" size="sm" loading={busy}>
                        {goal ? 'Save the goal' : 'Set the household goal'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
