import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Select, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { centsToInput, formatCents, parseDollars } from '../../../lib/money';
import type { HouseholdMember } from '../../members/memberApi';
import { completeHomeJob, saveHomeJob, type HomeJob } from './homeApi';
import type { HomeSuggestion } from './homeLibrary';
import { describeEvery, firstDue, formatDay, HOME_CATEGORIES, localToday, nextDueAfter, type RepeatFrom } from './homeMath';

const EVERY_CHOICES = [1, 2, 3, 4, 6, 12, 18, 24, 36, 60];

interface HomeJobDialogProps {
    householdId: string;
    members: HouseholdMember[];
    showPoints: boolean;
    /** Editing this job. */
    job?: HomeJob;
    /** Adding from a suggestion. */
    suggestion?: HomeSuggestion;
    onSaved: (title: string) => void;
}

/** Adding or editing a home job: what, how often, when next, and who usually does it. */
export function HomeJobDialog(props: HomeJobDialogProps) {
    const { job, suggestion } = props;
    const [open, setOpen] = useState(false);
    const heading = job ? `Edit ${job.title}` : suggestion ? `Add ${suggestion.title}` : 'Add a home job';
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                {job ? (
                    <Button variant="ghost" size="sm">
                        Edit
                    </Button>
                ) : suggestion ? (
                    <Button variant="secondary" size="sm" aria-label={`Add ${suggestion.title}`}>
                        Add
                    </Button>
                ) : (
                    <Button>Add a home job</Button>
                )}
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog">
                    <Dialog.Title className="dialog__title">{heading}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        A few days before it's due it becomes a chore for the person who does it. With nobody set, managers get a
                        reminder instead.
                    </Dialog.Description>
                    {open && <HomeJobForm {...props} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function HomeJobForm({ householdId, members, showPoints, job, suggestion, onSaved, onDone }: HomeJobDialogProps & { onDone: () => void }) {
    const today = localToday();
    const [title, setTitle] = useState(job?.title ?? suggestion?.title ?? '');
    const [titleError, setTitleError] = useState<string | null>(null);
    const [dateError, setDateError] = useState<string | null>(null);
    const [notes, setNotes] = useState(job?.notes ?? suggestion?.notes ?? '');
    const [category, setCategory] = useState(job?.category ?? suggestion?.category ?? 'Other');
    const [every, setEvery] = useState(job?.every_months ?? suggestion?.every ?? 12);
    const [repeat, setRepeat] = useState<RepeatFrom>(job?.repeat_from ?? suggestion?.repeat ?? 'done');
    const [nextDue, setNextDue] = useState(job?.next_due ?? firstDue(suggestion?.month, today));
    const [leadDays, setLeadDays] = useState(String(job?.lead_days ?? 3));
    const [assignedTo, setAssignedTo] = useState(job?.assigned_to ?? '');
    const [points, setPoints] = useState(String(job?.points ?? 0));
    const [minutes, setMinutes] = useState(job?.minutes?.toString() ?? suggestion?.minutes?.toString() ?? '');
    const [active, setActive] = useState(job?.active ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const everyChoices = EVERY_CHOICES.includes(every) ? EVERY_CHOICES : [...EVERY_CHOICES, every].sort((a, b) => a - b);

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (!title.trim()) return setTitleError('Name the job.');
        if (!nextDue) return setDateError('Choose when it\'s next due.');
        setTitleError(null);
        setDateError(null);
        const lead = Number.parseInt(leadDays, 10);
        const pts = Number.parseInt(points || '0', 10);
        const mins = minutes ? Number.parseInt(minutes, 10) : null;
        setBusy(true);
        setError(null);
        try {
            await saveHomeJob(householdId, job?.id ?? null, {
                title: title.trim(),
                notes,
                category,
                everyMonths: every,
                repeatFrom: repeat,
                nextDue,
                leadDays: Number.isFinite(lead) ? Math.min(Math.max(lead, 0), 60) : 3,
                assignedTo: assignedTo || null,
                points: Number.isFinite(pts) && pts > 0 ? pts : 0,
                minutes: mins && mins > 0 ? mins : null,
                libraryKey: job?.library_key ?? suggestion?.key ?? null,
                active,
            });
            onSaved(title.trim());
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(event) => void handleSubmit(event)}>
            <Stack gap="md">
                <FormField label="Job" htmlFor="homeTitle" error={titleError ?? undefined}>
                    <Input
                        id="homeTitle"
                        value={title}
                        onChange={(e) => {
                            setTitle(e.target.value);
                            setTitleError(null);
                        }}
                        maxLength={120}
                        required
                    />
                </FormField>
                <div className="chore-form__grid">
                    <FormField label="Kind" htmlFor="homeCategory">
                        <Select id="homeCategory" value={category} onChange={(e) => setCategory(e.target.value)}>
                            {HOME_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                    {c}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="How often" htmlFor="homeEvery">
                        <Select id="homeEvery" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
                            {everyChoices.map((m) => (
                                <option key={m} value={m}>
                                    {describeEvery(m)}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                </div>

                <fieldset className="med-fieldset">
                    <legend>The next one counts from</legend>
                    <label className="med-check">
                        <input type="radio" name="homeRepeat" checked={repeat === 'done'} onChange={() => setRepeat('done')} />
                        When it was done (filters, batteries, oil)
                    </label>
                    <label className="med-check">
                        <input type="radio" name="homeRepeat" checked={repeat === 'schedule'} onChange={() => setRepeat('schedule')} />
                        Its own dates (gutters each spring and fall)
                    </label>
                </fieldset>

                <div className="chore-form__grid">
                    <FormField label="Next due" htmlFor="homeDue" error={dateError ?? undefined}>
                        <Input
                            id="homeDue"
                            type="date"
                            value={nextDue}
                            onChange={(e) => {
                                setNextDue(e.target.value);
                                setDateError(null);
                            }}
                            required
                        />
                    </FormField>
                    <FormField label="Send it out this many days before" htmlFor="homeLead">
                        <Input id="homeLead" type="number" min={0} max={60} inputMode="numeric" value={leadDays} onChange={(e) => setLeadDays(e.target.value)} />
                    </FormField>
                    <FormField label="Who usually does it" htmlFor="homeWho">
                        <Select id="homeWho" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
                            <option value="">Nobody set (remind managers)</option>
                            {members.map((m) => (
                                <option key={m.person_id} value={m.person_id}>
                                    {m.display_name}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="Minutes it takes" htmlFor="homeMinutes">
                        <Input id="homeMinutes" type="number" min={1} max={1440} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                    </FormField>
                    {showPoints && (
                        <FormField label="Points" htmlFor="homePoints" hint="Earned when its chore is done">
                            <Input id="homePoints" type="number" min={0} inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} />
                        </FormField>
                    )}
                </div>

                <FormField label="Notes" htmlFor="homeNotes" hint="Sizes, part numbers, how to do it">
                    <textarea id="homeNotes" className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
                </FormField>

                {job && (
                    <label className="med-check">
                        <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
                        Paused (no chores or reminders)
                    </label>
                )}

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {job ? 'Save' : 'Add'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}

interface DoneDialogProps {
    householdId: string;
    job: HomeJob;
    lastCost: number | null;
    onDone: (text: string) => void;
}

/** Recording a job as done: when, what it cost, and a note for next time. */
export function HomeDoneDialog({ householdId, job, lastCost, onDone }: DoneDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" aria-label={`Mark ${job.title} done`}>
                    Done
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{job.title}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        It's added to the job's history{job.open_chore_id ? ' and its chore is ticked off' : ''}.
                    </Dialog.Description>
                    {open && (
                        <DoneForm
                            householdId={householdId}
                            job={job}
                            lastCost={lastCost}
                            onDone={(text) => {
                                setOpen(false);
                                onDone(text);
                            }}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function DoneForm({ householdId, job, lastCost, onDone }: DoneDialogProps) {
    const today = localToday();
    const [doneOn, setDoneOn] = useState(today);
    const [cost, setCost] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const next = doneOn ? nextDueAfter(job, doneOn) : null;

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        const cents = cost.trim() ? parseDollars(cost) : null;
        if (cost.trim() && cents == null) return setError('Enter the cost in dollars, like 12.99.');
        setBusy(true);
        setError(null);
        try {
            await completeHomeJob(householdId, job.id, doneOn, note, cents);
            onDone(`${job.title} done.${next ? ` Next due ${formatDay(next, today)}.` : ''}`);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(event) => void handleSubmit(event)}>
            <Stack gap="md">
                <div className="chore-form__grid">
                    <FormField label="Done on" htmlFor="homeDoneOn">
                        <Input id="homeDoneOn" type="date" value={doneOn} max={today} onChange={(e) => setDoneOn(e.target.value)} required />
                    </FormField>
                    <FormField
                        label="Cost"
                        htmlFor="homeCost"
                        hint={lastCost != null ? `Last time: ${formatCents(lastCost)}` : 'Optional'}
                    >
                        <Input
                            id="homeCost"
                            inputMode="decimal"
                            placeholder={lastCost != null ? centsToInput(lastCost) : '0.00'}
                            value={cost}
                            onChange={(e) => setCost(e.target.value)}
                        />
                    </FormField>
                </div>
                <FormField label="Note" htmlFor="homeNote" hint="What was used, who did it, what to remember">
                    <Input id="homeNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
                </FormField>
                {next && <p className="muted">Next due {formatDay(next, today)}.</p>}
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Mark done
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
