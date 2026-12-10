import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import {
    Alert,
    Button,
    DialogCloseButton,
    FormField,
    Input,
    Spinner,
    Stack,
    Stat,
    StatStrip,
    useConfirm,
} from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDayYear, localDay } from '../../../lib/dates';
import { useMyPersonId } from '../../calendar/calendarApi';
import { useAccess } from '../../members/useAccess';
import { saveHealthSettings, useHealthSettings } from '../healthSettingsApi';
import {
    archiveHouseholdGoal,
    completeGoal,
    deleteGoal,
    joinHouseholdGoal,
    leaveHouseholdGoal,
    saveGoal,
    saveHouseholdGoal,
    setGoalProgress,
    useGoals,
    useHouseholdGoal,
    useHouseholdSummary,
    type Goal,
} from './fitnessApi';
import { GOAL_KINDS, goalProgress, goalState, type GoalKind } from './workoutMath';

/**
 * Goals (health_fitness_phase80).
 *
 * Yours, unless you turn on sharing — then the Host of your household can read
 * them, and nobody else can. The household's shared goal is the one thing a
 * group does together: the Host writes it, everyone joins for themselves.
 *
 * The page never sets a deficit, a rate or a deadline by itself: a goal is what
 * the person typed, and the progress bar only says where it stands.
 */
export function GoalsSection({ householdId }: { householdId: string }) {
    const { goals, loading, error } = useGoals();
    const { data: me } = useMyPersonId();
    const { settings } = useHealthSettings();
    const { can } = useAccess(householdId);
    const isHost = can('manage_household');
    const { summary } = useHouseholdSummary(householdId, isHost);
    const confirm = useConfirm();

    const [sharingBusy, setSharingBusy] = useState(false);
    const [sharingError, setSharingError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Goal | null>(null);

    const myId = me ?? '';
    const mine = goals.filter((goal) => goal.personId === myId);
    const shared = goals.filter((goal) => goal.personId !== myId);
    const active = mine.filter((goal) => goal.status !== 'done');
    const done = mine.filter((goal) => goal.status === 'done');

    async function toggleSharing(next: boolean) {
        setSharingBusy(true);
        setSharingError(null);
        try {
            await saveHealthSettings({ shareGoals: next });
        } catch (err) {
            setSharingError(getErrorMessage(err));
        } finally {
            setSharingBusy(false);
        }
    }

    async function removeGoal(goal: Goal) {
        if (!(await confirm(`Delete “${goal.title}”? It is only a goal; nothing else changes.`))) return;
        try {
            await deleteGoal(goal.id);
        } catch (err) {
            setSharingError(getErrorMessage(err));
        }
    }

    return (
        <section className="fitness-section" aria-labelledby="goals-title">
            <div className="fitness-head">
                <div>
                    <h2 id="goals-title" className="fitness-head__title">
                        Goals
                    </h2>
                    <p className="muted">Yours alone unless you share them. No target is ever set for you.</p>
                </div>
                <GoalDialog trigger={<Button>New goal</Button>} />
            </div>

            {error && <Alert tone="error">{error}</Alert>}
            {sharingError && <Alert tone="error">{sharingError}</Alert>}

            <label className="med-check">
                <input
                    type="checkbox"
                    checked={settings?.shareGoals ?? false}
                    disabled={sharingBusy || !settings}
                    onChange={(event) => void toggleSharing(event.target.checked)}
                />
                Let the Host of this household see my goals
            </label>

            {isHost && summary && (
                <>
                    <StatStrip>
                        <Stat label="People" value={summary.people} />
                        <Stat label="With goals" value={summary.with_goals} hint="counted, never read" />
                        <Stat label="Workouts this week" value={summary.sessions_this_week} />
                        <Stat label="Household goals" value={summary.household_goals} />
                    </StatStrip>
                    <p className="muted fitness-note">
                        Counts only: the Host never sees a goal’s title, a weight or an exercise unless that person shares their goals.
                    </p>
                </>
            )}

            {loading && goals.length === 0 && <Spinner />}

            {!loading && active.length === 0 && (
                <div className="fitness-empty">
                    <p className="fitness-empty__title">No goals yet.</p>
                    <p className="muted">A goal can be anything you want to keep an eye on: a weight, a lift, a habit.</p>
                </div>
            )}

            {active.length > 0 && (
                <ul className="list-reset goal-list">
                    {active.map((goal) => (
                        <GoalRow key={goal.id} goal={goal} onEdit={() => setEditing(goal)} onDelete={() => void removeGoal(goal)} />
                    ))}
                </ul>
            )}

            {done.length > 0 && (
                <>
                    <h3 className="fitness-panel__title">Done</h3>
                    <ul className="list-reset goal-list">
                        {done.map((goal) => (
                            <GoalRow key={goal.id} goal={goal} onDelete={() => void removeGoal(goal)} done />
                        ))}
                    </ul>
                </>
            )}

            {shared.length > 0 && (
                <>
                    <h3 className="fitness-panel__title">Shared with you</h3>
                    <ul className="list-reset goal-list">
                        {shared.map((goal) => (
                            <GoalRow key={goal.id} goal={goal} shared />
                        ))}
                    </ul>
                </>
            )}

            <HouseholdGoalCard householdId={householdId} isHost={isHost} />

            {editing && (
                <GoalDialog
                    goal={editing}
                    open
                    onOpenChange={(open) => {
                        if (!open) setEditing(null);
                    }}
                />
            )}
        </section>
    );
}

function GoalRow({
    goal,
    onEdit,
    onDelete,
    done = false,
    shared = false,
}: {
    goal: Goal;
    onEdit?: () => void;
    onDelete?: () => void;
    done?: boolean;
    shared?: boolean;
}) {
    const confirm = useConfirm();
    const [updating, setUpdating] = useState(false);
    const [value, setValue] = useState(goal.currentValue?.toString() ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const percent = goalProgress(goal.startValue, goal.currentValue, goal.targetValue);
    const kind = GOAL_KINDS.find((item) => item.key === goal.kind)?.label ?? 'Goal';

    async function saveProgress() {
        const parsed = value.trim() ? Number(value) : null;
        if (parsed !== null && !Number.isFinite(parsed)) return setError('That is not a number.');
        setBusy(true);
        setError(null);
        try {
            await setGoalProgress(goal.id, parsed);
            setUpdating(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <li className={done ? 'goal-row goal-row--done' : 'goal-row'}>
            <div className="goal-row__head">
                <div>
                    <p className="goal-row__title">{goal.title}</p>
                    <p className="muted goal-row__meta">
                        {kind}
                        {goal.targetDate ? ` · by ${formatMonthDayYear(goal.targetDate)}` : ''} · {goalState({
                            start_value: goal.startValue,
                            current_value: goal.currentValue,
                            target_value: goal.targetValue,
                            target_unit: goal.targetUnit,
                        })}
                    </p>
                </div>
                {percent !== null && !shared && (
                    <span className="goal-row__percent" aria-hidden="true">
                        {percent}%
                    </span>
                )}
            </div>

            {percent !== null && (
                <div
                    className="goal-row__bar"
                    role="img"
                    aria-label={`${goal.title}: ${percent} per cent of the way to its target`}
                >
                    <span style={{ width: `${percent}%` }} />
                </div>
            )}

            {goal.notes && <p className="muted goal-row__notes">{goal.notes}</p>}
            {error && <Alert tone="error">{error}</Alert>}

            {!shared && (
                <div className="goal-row__actions">
                    {!done && (
                        <>
                            {updating ? (
                                <span className="goal-row__update">
                                    <Input
                                        aria-label="Where it stands now"
                                        type="number"
                                        step="any"
                                        inputMode="decimal"
                                        value={value}
                                        onChange={(event) => setValue(event.target.value)}
                                    />
                                    <Button size="sm" loading={busy} onClick={() => void saveProgress()}>
                                        Save
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setUpdating(false)}>
                                        Cancel
                                    </Button>
                                </span>
                            ) : (
                                <Button size="sm" variant="ghost" onClick={() => setUpdating(true)}>
                                    Update progress
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                    void (async () => {
                                        if (!(await confirm(`Mark “${goal.title}” done?`))) return;
                                        try {
                                            await completeGoal(goal.id);
                                        } catch (err) {
                                            setError(getErrorMessage(err));
                                        }
                                    })()
                                }
                            >
                                Mark done
                            </Button>
                        </>
                    )}
                    {onEdit && (
                        <Button size="sm" variant="ghost" onClick={onEdit}>
                            Edit
                        </Button>
                    )}
                    {onDelete && (
                        <Button size="sm" variant="ghost" onClick={onDelete}>
                            Delete
                        </Button>
                    )}
                </div>
            )}
        </li>
    );
}

function GoalDialog({
    goal,
    open: controlledOpen,
    onOpenChange: controlledChange,
    trigger,
}: {
    goal?: Goal;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    trigger?: React.ReactNode;
}) {
    const [ownOpen, setOwnOpen] = useState(false);
    const open = controlledOpen ?? ownOpen;
    const setOpen = controlledChange ?? setOwnOpen;

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{goal ? 'Edit goal' : 'A goal of your own'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Anything you want to keep an eye on. Only you see it unless you share your goals.
                    </Dialog.Description>
                    {open && <GoalForm goal={goal} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
    const [kind, setKind] = useState<GoalKind>(goal?.kind ?? 'habit');
    const [title, setTitle] = useState(goal?.title ?? '');
    const [start, setStart] = useState(goal?.startValue?.toString() ?? '');
    const [current, setCurrent] = useState(goal?.currentValue?.toString() ?? '');
    const [target, setTarget] = useState(goal?.targetValue?.toString() ?? '');
    const [unit, setUnit] = useState(goal?.targetUnit ?? GOAL_KINDS.find((item) => item.key === (goal?.kind ?? 'habit'))?.unit ?? '');
    const [date, setDate] = useState(goal?.targetDate ?? '');
    const [notes, setNotes] = useState(goal?.notes ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function parse(value: string): number | null {
        if (!value.trim()) return null;
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }

    async function save() {
        if (!title.trim()) return setError('What is the goal?');
        setBusy(true);
        setError(null);
        try {
            await saveGoal({
                id: goal?.id,
                kind,
                title,
                startValue: parse(start),
                currentValue: parse(current),
                targetValue: parse(target),
                targetUnit: unit || null,
                targetDate: date || null,
                notes,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <Stack gap="md">
                <div className="fitness-grid">
                    <FormField label="Kind" htmlFor="goalKind">
                        <select
                            id="goalKind"
                            className="input"
                            value={kind}
                            onChange={(event) => {
                                const next = event.target.value as GoalKind;
                                setKind(next);
                                const suggested = GOAL_KINDS.find((item) => item.key === next)?.unit;
                                if (!unit && suggested) setUnit(suggested);
                            }}
                        >
                            {GOAL_KINDS.map((item) => (
                                <option key={item.key} value={item.key}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="The goal" htmlFor="goalTitle">
                        <Input id="goalTitle" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required />
                    </FormField>
                </div>
                <div className="fitness-grid">
                    <FormField label="Start" htmlFor="goalStart" hint="Where it was when you began">
                        <Input id="goalStart" type="number" step="any" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} />
                    </FormField>
                    <FormField label="Now" htmlFor="goalCurrent">
                        <Input id="goalCurrent" type="number" step="any" inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} />
                    </FormField>
                    <FormField label="Target" htmlFor="goalTarget">
                        <Input id="goalTarget" type="number" step="any" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
                    </FormField>
                    <FormField label="Unit" htmlFor="goalUnit" hint="kg, cm, min…">
                        <Input id="goalUnit" value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={20} />
                    </FormField>
                    <FormField label="By when" htmlFor="goalDate" hint="Optional">
                        <Input id="goalDate" type="date" value={date} min={localDay(new Date())} onChange={(event) => setDate(event.target.value)} />
                    </FormField>
                </div>
                <FormField label="Notes" htmlFor="goalNotes" hint="Optional">
                    <Input id="goalNotes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} />
                </FormField>
                <p className="muted">
                    Veldrune won’t suggest a rate or a deadline. A goal is a direction you chose, and it can be changed whenever you like.
                </p>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {goal ? 'Save' : 'Add this goal'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}

function HouseholdGoalCard({ householdId, isHost }: { householdId: string; isHost: boolean }) {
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

    async function save() {
        if (!title.trim()) return setError('What is the household doing?');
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
                <FormField label="Household goal" htmlFor="hgTitle">
                    <Input id="hgTitle" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required />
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
