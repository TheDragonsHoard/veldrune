import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    createEvent,
    fetchMyPersonId,
} from '../calendar/calendarApi';
import {
    deleteHealthEntry,
    refreshAppointments,
    saveHealthEntry,
    setHealthEntryResolved,
    useHealthJournal,
    useHealthJournalPeople,
    type HealthEntry,
    type HealthEntryKind,
} from './healthJournalApi';

const KINDS: { key: HealthEntryKind; label: string }[] = [
    { key: 'episode', label: 'Something that happened' },
    { key: 'note', label: 'Note' },
    { key: 'question', label: 'To ask the doctor' },
];

function todayLocal(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function dayLabel(day: string): string {
    return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

/**
 * Health journal (health_journal_phase59): the things worth remembering, with
 * a place to keep questions for a doctor and to add the appointment itself.
 * Private to the person; a manager sees it for someone they look after.
 */
export function HealthJournal({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const person = useAsyncData(['me', 'person-id'], fetchMyPersonId);
    const directory = useHealthJournalPeople(householdId);
    const people = directory.people;
    const [who, setWho] = useState<string | null>(null);
    // A caregiver (or a manager) may open someone else's journal from the picker
    const subject = who ?? people.find((p) => p.is_me)?.person_id ?? person.data ?? null;
    const journal = useHealthJournal(householdId, subject);
    const [kind, setKind] = useState<HealthEntryKind>('episode');
    const [day, setDay] = useState(todayLocal());
    const [title, setTitle] = useState('');
    const [details, setDetails] = useState('');
    const [appointmentId, setAppointmentId] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const appointments = journal.appointments;
    const questions = journal.entries.filter((entry) => entry.kind === 'question');
    const openQuestions = questions.filter((entry) => entry.resolved_at === null);
    const answered = questions.filter((entry) => entry.resolved_at !== null);
    const others = journal.entries.filter((entry) => entry.kind !== 'question');
    const appointmentTitle = new Map(appointments.map((a) => [a.id, a.title]));

    async function run(action: () => Promise<unknown>) {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function addEntry(event: FormEvent) {
        event.preventDefault();
        if (!title.trim() || !subject) return;
        await run(async () => {
            await saveHealthEntry({
                householdId,
                personId: subject,
                id: null,
                kind,
                day,
                title: title.trim(),
                details: details.trim(),
                eventId: appointmentId || null,
            });
            setTitle('');
            setDetails('');
            setAppointmentId('');
        });
    }

    async function removeEntry(entry: HealthEntry) {
        if (!(await confirm(`Delete "${entry.title}" from the health journal?`))) return;
        if (!subject) return;
        void run(() => deleteHealthEntry(householdId, subject, entry.id));
    }

    return (
        <div className="health-journal">
            <Alert tone="info">
                Only you, the caregivers you choose in Meds, and whoever manages you can see this journal. It is a place
                to keep track, not medical advice: call your doctor or emergency services when you need help now.
            </Alert>
            {error && <Alert tone="error">{error}</Alert>}
            {people.length > 1 && (
                <FormField label="Whose journal" htmlFor="journalWho">
                    <select
                        id="journalWho"
                        className="input"
                        value={subject ?? ''}
                        onChange={(e) => setWho(e.target.value || null)}
                    >
                        {people.map((option) => (
                            <option key={option.person_id} value={option.person_id}>
                                {option.is_me ? `${option.display_name} (you)` : option.display_name}
                            </option>
                        ))}
                    </select>
                </FormField>
            )}

            <form className="health-journal__form" onSubmit={(e) => void addEntry(e)}>
                <div className="chore-form__grid">
                    <FormField label="What is this?" htmlFor="journalKind">
                        <select
                            id="journalKind"
                            className="input"
                            value={kind}
                            onChange={(e) => setKind(e.target.value as HealthEntryKind)}
                        >
                            {KINDS.map((option) => (
                                <option key={option.key} value={option.key}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Day" htmlFor="journalDay">
                        <Input id="journalDay" type="date" value={day} max={todayLocal()} onChange={(e) => setDay(e.target.value)} />
                    </FormField>
                    <FormField label="In a few words" htmlFor="journalTitle">
                        <Input
                            id="journalTitle"
                            maxLength={160}
                            placeholder={kind === 'question' ? 'Ask about the dizzy spells' : 'Seizure after breakfast'}
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </FormField>
                    <FormField label="About an appointment" htmlFor="journalAppointment" hint="Optional">
                        <select
                            id="journalAppointment"
                            className="input"
                            value={appointmentId}
                            onChange={(e) => setAppointmentId(e.target.value)}
                        >
                            <option value="">None</option>
                            {appointments.map((appointment) => (
                                <option key={appointment.id} value={appointment.id}>
                                    {appointment.title} · {dayLabel(appointment.starts_at.slice(0, 10))}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>
                <FormField label="What happened, or what to remember" htmlFor="journalDetails" hint="Optional">
                    <textarea
                        id="journalDetails"
                        className="input"
                        rows={3}
                        maxLength={2000}
                        placeholder="How long it lasted, what helped, what you were doing..."
                        value={details}
                        onChange={(e) => setDetails(e.target.value)}
                    />
                </FormField>
                <Button type="submit" variant="primary" loading={busy} disabled={!title.trim()}>
                    Add to the journal
                </Button>
            </form>

            <section>
                <h3>Questions for the doctor</h3>
                {questions.length === 0 ? (
                    <p className="muted">Nothing waiting. Add one above when something comes up.</p>
                ) : (
                    <>
                        {openQuestions.length > 0 && (
                            <ul className="list-reset health-journal__list">
                                {openQuestions.map((entry) => (
                                    <QuestionRow
                                        key={entry.id}
                                        entry={entry}
                                        appointment={entry.event_id ? appointmentTitle.get(entry.event_id) : undefined}
                                        onAsked={() =>
                                            subject &&
                                            void run(() => setHealthEntryResolved(householdId, subject, entry.id, true))
                                        }
                                        onDelete={() => void removeEntry(entry)}
                                    />
                                ))}
                            </ul>
                        )}
                        {answered.length > 0 && (
                            <details>
                                <summary>Asked already ({answered.length})</summary>
                                <ul className="list-reset health-journal__list">
                                    {answered.map((entry) => (
                                        <QuestionRow
                                            key={entry.id}
                                            entry={entry}
                                            appointment={entry.event_id ? appointmentTitle.get(entry.event_id) : undefined}
                                            asked
                                            onAsked={() =>
                                                subject &&
                                                void run(() => setHealthEntryResolved(householdId, subject, entry.id, false))
                                            }
                                            onDelete={() => void removeEntry(entry)}
                                        />
                                    ))}
                                </ul>
                            </details>
                        )}
                    </>
                )}
            </section>

            <section>
                <h3>Episodes and notes</h3>
                {others.length === 0 ? (
                    <p className="muted">Nothing recorded yet.</p>
                ) : (
                    <ul className="list-reset health-journal__list">
                        {others.map((entry) => (
                            <li key={entry.id} className="health-journal__entry">
                                <div className="routine-row__body">
                                    <span className="routine-row__title">
                                        {entry.title}
                                        <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                    </span>
                                    {entry.details && <p className="health-journal__details">{entry.details}</p>}
                                    {entry.event_id && appointmentTitle.get(entry.event_id) && (
                                        <span className="muted routine-row__detail">
                                            About: {appointmentTitle.get(entry.event_id)}
                                        </span>
                                    )}
                                </div>
                                <div className="routine-row__actions">
                                    <Button variant="ghost" size="sm" onClick={() => void removeEntry(entry)}>
                                        Delete
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <AddAppointment householdId={householdId} onAdded={() => void refreshAppointments(householdId)} />
        </div>
    );
}

function QuestionRow({
    entry,
    appointment,
    asked = false,
    onAsked,
    onDelete,
}: {
    entry: HealthEntry;
    appointment?: string;
    asked?: boolean;
    onAsked: () => void;
    onDelete: () => void;
}) {
    return (
        <li className="health-journal__entry">
            <div className="routine-row__body">
                <span className="routine-row__title">
                    {entry.title}
                    <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                </span>
                {entry.details && <p className="health-journal__details">{entry.details}</p>}
                {appointment && <span className="muted routine-row__detail">About: {appointment}</span>}
            </div>
            <div className="routine-row__actions">
                <Button variant="ghost" size="sm" onClick={onAsked}>
                    {asked ? 'Still open' : 'Asked'}
                </Button>
                <Button variant="ghost" size="sm" onClick={onDelete}>
                    Delete
                </Button>
            </div>
        </li>
    );
}

function AddAppointment({ householdId, onAdded }: { householdId: string; onAdded: () => void }) {
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [day, setDay] = useState(todayLocal());
    const [time, setTime] = useState('09:00');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [added, setAdded] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!title.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const startsAt = new Date(`${day}T${time}:00`);
            await createEvent({ householdId, title: title.trim(), startsAt: startsAt.toISOString(), endsAt: null });
            setTitle('');
            setOpen(false);
            setAdded(true);
            onAdded();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
            <summary>Add an appointment to the calendar</summary>
            <form className="health-journal__form" onSubmit={(e) => void submit(e)}>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="chore-form__grid">
                    <FormField label="Appointment" htmlFor="journalApptTitle">
                        <Input
                            id="journalApptTitle"
                            maxLength={160}
                            placeholder="Dr. Reyes"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Day" htmlFor="journalApptDay">
                        <Input id="journalApptDay" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
                    </FormField>
                    <FormField label="Time" htmlFor="journalApptTime">
                        <Input id="journalApptTime" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                    </FormField>
                </div>
                <Button type="submit" variant="secondary" size="sm" loading={busy} disabled={!title.trim()}>
                    Add appointment
                </Button>
                {added && <p className="muted">Added to the calendar. It is in the list above to link an entry to.</p>}
            </form>
        </details>
    );
}
