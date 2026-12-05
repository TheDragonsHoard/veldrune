import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PrintIcon } from '../../components/icons';
import { Alert, Button, FormField, Input, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { createAppointment, deleteEvent, fetchMyPersonId, updateAppointment } from '../calendar/calendarApi';
import { useMeds, type Medication } from '../meds/medsApi';
import {
    deleteHealthEntry,
    refreshAppointments,
    refreshHealthJournalPeople,
    saveHealthEntry,
    setHealthEntryResolved,
    setHealthMorningNudge,
    useHealthJournal,
    useHealthJournalPeople,
    type HealthAppointment,
    type HealthEntry,
    type HealthEntryKind,
} from './healthJournalApi';

const DOCTOR_KINDS = [
    'Primary care',
    'Pediatrician',
    'Dentist',
    'Eye doctor',
    'Dermatologist',
    'Cardiologist',
    'Neurologist',
    'Orthopedist',
    "Women's health",
    'Mental health',
    'Ear, nose and throat',
    'Allergist',
    'Gastroenterologist',
    'Endocrinologist',
    'Urologist',
    'Foot doctor',
    'Physical therapy',
    'Chiropractor',
];

const KINDS: { key: HealthEntryKind; label: string }[] = [
    { key: 'episode', label: 'Something that happened' },
    { key: 'note', label: 'Note' },
    { key: 'question', label: 'To ask the doctor' },
];

/** What the in-place editor changes on an entry. */
interface EntryInput {
    kind: HealthEntryKind;
    day: string;
    title: string;
    details: string;
    eventId: string | null;
    medicationId: string | null;
}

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

function timeLabel(startsAt: string): string {
    return new Date(startsAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

/**
 * Health journal (health_journal_phase59): the things worth remembering, with
 * a place to keep questions for a doctor and a separate place to add the
 * appointment itself, choosing which entries should go with it. Private to the
 * person, their chosen caregivers (through the picker), and managers.
 */
export function HealthJournal({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const [params, setParams] = useSearchParams();
    const person = useAsyncData(['me', 'person-id'], fetchMyPersonId);
    const directory = useHealthJournalPeople(householdId);
    const people = directory.people;
    const [who, setWho] = useState<string | null>(null);
    // A caregiver (or a manager) may open someone else's journal from the picker
    const subject = who ?? people.find((p) => p.is_me)?.person_id ?? person.data ?? null;
    const journal = useHealthJournal(householdId, subject);
    const meds = useMeds(householdId).meds;

    const [kind, setKind] = useState<HealthEntryKind>('episode');
    const [day, setDay] = useState(todayLocal());
    const [title, setTitle] = useState('');
    const [details, setDetails] = useState('');
    const [appointmentId, setAppointmentId] = useState('');
    const [medicationId, setMedicationId] = useState('');
    const [busy, setBusy] = useState(false);
    const [nudgeBusy, setNudgeBusy] = useState(false);
    const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const appointments = journal.appointments;
    const appointmentTitle = new Map(appointments.map((a) => [a.id, a.title]));
    const subjectMeds = meds.filter((med) => med.person_id === subject);
    const medicationName = new Map(
        meds.map((med) => [med.id, med.dose ? `${med.name} ${med.dose}` : med.name]),
    );
    const subjectRow = people.find((option) => option.person_id === subject);
    // ?summary=<event id> keeps a visit summary open across a refresh
    const summaryId = params.get('summary');
    const summary = summaryId ? appointments.find((appointment) => appointment.id === summaryId) ?? null : null;

    function openSummary(appointment: HealthAppointment) {
        const next = new URLSearchParams(params);
        next.set('summary', appointment.id);
        setParams(next, { replace: true });
    }

    function closeSummary() {
        const next = new URLSearchParams(params);
        next.delete('summary');
        setParams(next, { replace: true });
    }

    async function setNudge(on: boolean) {
        if (!subject) return;
        setNudgeBusy(true);
        setError(null);
        try {
            await setHealthMorningNudge(subject, on);
            await refreshHealthJournalPeople(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setNudgeBusy(false);
        }
    }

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
                medicationId: medicationId || null,
            });
            setTitle('');
            setDetails('');
            setAppointmentId('');
            setMedicationId('');
        });
    }

    async function removeEntry(entry: HealthEntry) {
        if (!(await confirm(`Delete "${entry.title}" from the health journal?`))) return;
        if (!subject) return;
        void run(() => deleteHealthEntry(householdId, subject, entry.id));
    }

    function markAsked(entry: HealthEntry, asked: boolean) {
        if (!subject) return;
        void run(() => setHealthEntryResolved(householdId, subject, entry.id, asked));
    }

    function saveEntryEdit(entry: HealthEntry, input: EntryInput) {
        if (!subject) return;
        void run(async () => {
            await saveHealthEntry({ householdId, personId: subject, id: entry.id, ...input });
            setEditingEntryId(null);
        });
    }

    const questions = journal.entries.filter((entry) => entry.kind === 'question');
    const others = journal.entries.filter((entry) => entry.kind !== 'question');

    if (summary) {
        return (
            <VisitSummary
                appointment={summary}
                personName={subjectRow?.display_name ?? 'You'}
                entries={journal.entries}
                meds={subjectMeds}
                onBack={closeSummary}
            />
        );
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
                        onChange={(e) => {
                            setWho(e.target.value || null);
                            setMedicationId('');
                            setEditingEntryId(null);
                            if (params.get('summary')) {
                                const next = new URLSearchParams(params);
                                next.delete('summary');
                                setParams(next, { replace: true });
                            }
                        }}
                    >
                        {people.map((option) => (
                            <option key={option.person_id} value={option.person_id}>
                                {option.is_me ? `${option.display_name} (you)` : option.display_name}
                            </option>
                        ))}
                    </select>
                </FormField>
            )}

            <section>
                <h3>New entry</h3>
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
                            <Input
                                id="journalDay"
                                type="date"
                                value={day}
                                max={todayLocal()}
                                onChange={(e) => setDay(e.target.value)}
                            />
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
                        {subjectMeds.length > 0 && (
                            <FormField label="About a medicine" htmlFor="journalMedicine" hint="Optional">
                                <select
                                    id="journalMedicine"
                                    className="input"
                                    value={medicationId}
                                    onChange={(e) => setMedicationId(e.target.value)}
                                >
                                    <option value="">None</option>
                                    {subjectMeds.map((med) => (
                                        <option key={med.id} value={med.id}>
                                            {med.name}
                                            {med.dose ? ` · ${med.dose}` : ''}
                                        </option>
                                    ))}
                                </select>
                            </FormField>
                        )}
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
            </section>

            <QuestionsSection
                questions={questions}
                appointmentTitle={appointmentTitle}
                medicationName={medicationName}
                appointments={appointments}
                meds={subjectMeds}
                editingId={editingEntryId}
                busy={busy}
                onEdit={(entry) => setEditingEntryId(entry.id)}
                onCancelEdit={() => setEditingEntryId(null)}
                onSave={saveEntryEdit}
                onAsked={markAsked}
                onDelete={(entry) => void removeEntry(entry)}
            />

            <EpisodesSection
                entries={others}
                appointmentTitle={appointmentTitle}
                medicationName={medicationName}
                appointments={appointments}
                meds={subjectMeds}
                editingId={editingEntryId}
                busy={busy}
                onEdit={(entry) => setEditingEntryId(entry.id)}
                onCancelEdit={() => setEditingEntryId(null)}
                onSave={saveEntryEdit}
                onDelete={(entry) => void removeEntry(entry)}
            />

            {subject && (
                <AppointmentsSection
                    householdId={householdId}
                    personId={subject}
                    entries={journal.entries}
                    appointments={appointments}
                    nudge={subjectRow?.morning_nudge ?? false}
                    canSetNudge={subjectRow?.can_edit ?? false}
                    nudgeBusy={nudgeBusy}
                    onNudge={(on) => void setNudge(on)}
                    onSummary={openSummary}
                    onAdded={() => void refreshAppointments(householdId)}
                />
            )}
        </div>
    );
}

function QuestionsSection({
    questions,
    appointmentTitle,
    medicationName,
    appointments,
    meds,
    editingId,
    busy,
    onEdit,
    onCancelEdit,
    onSave,
    onAsked,
    onDelete,
}: {
    questions: HealthEntry[];
    appointmentTitle: Map<string, string>;
    medicationName: Map<string, string>;
    appointments: HealthAppointment[];
    meds: Medication[];
    editingId: string | null;
    busy: boolean;
    onEdit: (entry: HealthEntry) => void;
    onCancelEdit: () => void;
    onSave: (entry: HealthEntry, input: EntryInput) => void;
    onAsked: (entry: HealthEntry, asked: boolean) => void;
    onDelete: (entry: HealthEntry) => void;
}) {
    const open = questions.filter((entry) => entry.resolved_at === null);
    const answered = questions.filter((entry) => entry.resolved_at !== null);

    return (
        <section>
            <h3>Questions for the doctor</h3>
            {questions.length === 0 ? (
                <p className="muted">Nothing waiting. Add one above when something comes up.</p>
            ) : (
                <>
                    {open.length > 0 && (
                        <ul className="list-reset health-journal__list">
                            {open.map((entry) => (
                                <QuestionRow
                                    key={entry.id}
                                    entry={entry}
                                    appointment={entry.event_id ? appointmentTitle.get(entry.event_id) : undefined}
                                    medication={
                                        entry.medication_id ? medicationName.get(entry.medication_id) : undefined
                                    }
                                    appointments={appointments}
                                    meds={meds}
                                    editing={editingId === entry.id}
                                    busy={busy}
                                    onEdit={() => onEdit(entry)}
                                    onCancelEdit={onCancelEdit}
                                    onSave={(input) => onSave(entry, input)}
                                    onAsked={() => onAsked(entry, true)}
                                    onDelete={() => onDelete(entry)}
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
                                        medication={
                                            entry.medication_id ? medicationName.get(entry.medication_id) : undefined
                                        }
                                        appointments={appointments}
                                        meds={meds}
                                        editing={editingId === entry.id}
                                        busy={busy}
                                        onEdit={() => onEdit(entry)}
                                        onCancelEdit={onCancelEdit}
                                        onSave={(input) => onSave(entry, input)}
                                        asked
                                        onAsked={() => onAsked(entry, false)}
                                        onDelete={() => onDelete(entry)}
                                    />
                                ))}
                            </ul>
                        </details>
                    )}
                </>
            )}
        </section>
    );
}

function EpisodesSection({
    entries,
    appointmentTitle,
    medicationName,
    appointments,
    meds,
    editingId,
    busy,
    onEdit,
    onCancelEdit,
    onSave,
    onDelete,
}: {
    entries: HealthEntry[];
    appointmentTitle: Map<string, string>;
    medicationName: Map<string, string>;
    appointments: HealthAppointment[];
    meds: Medication[];
    editingId: string | null;
    busy: boolean;
    onEdit: (entry: HealthEntry) => void;
    onCancelEdit: () => void;
    onSave: (entry: HealthEntry, input: EntryInput) => void;
    onDelete: (entry: HealthEntry) => void;
}) {
    return (
        <section>
            <h3>Episodes and notes</h3>
            {entries.length === 0 ? (
                <p className="muted">Nothing recorded yet.</p>
            ) : (
                <ul className="list-reset health-journal__list">
                    {entries.map((entry) => (
                        <li key={entry.id} className="health-journal__entry">
                            {editingId === entry.id ? (
                                <EntryEditForm
                                    entry={entry}
                                    appointments={appointments}
                                    meds={meds}
                                    busy={busy}
                                    onSave={(input) => onSave(entry, input)}
                                    onCancel={onCancelEdit}
                                />
                            ) : (
                                <>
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
                                        {entry.medication_id && medicationName.get(entry.medication_id) && (
                                            <span className="muted routine-row__detail">
                                                Medicine: {medicationName.get(entry.medication_id)}
                                            </span>
                                        )}
                                    </div>
                                    <div className="routine-row__actions">
                                        <Button variant="ghost" size="sm" onClick={() => onEdit(entry)}>
                                            Edit
                                        </Button>
                                        <Button variant="ghost" size="sm" onClick={() => onDelete(entry)}>
                                            Delete
                                        </Button>
                                    </div>
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function QuestionRow({
    entry,
    appointment,
    medication,
    appointments,
    meds,
    editing = false,
    busy = false,
    onEdit,
    onCancelEdit,
    onSave,
    asked = false,
    onAsked,
    onDelete,
}: {
    entry: HealthEntry;
    appointment?: string;
    medication?: string;
    appointments: HealthAppointment[];
    meds: Medication[];
    editing?: boolean;
    busy?: boolean;
    onEdit: () => void;
    onCancelEdit: () => void;
    onSave: (input: EntryInput) => void;
    asked?: boolean;
    onAsked: () => void;
    onDelete: () => void;
}) {
    if (editing) {
        return (
            <li className="health-journal__entry">
                <EntryEditForm
                    entry={entry}
                    appointments={appointments}
                    meds={meds}
                    busy={busy}
                    onSave={onSave}
                    onCancel={onCancelEdit}
                />
            </li>
        );
    }
    return (
        <li className="health-journal__entry">
            <div className="routine-row__body">
                <span className="routine-row__title">
                    {entry.title}
                    <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                </span>
                {entry.details && <p className="health-journal__details">{entry.details}</p>}
                {appointment && <span className="muted routine-row__detail">About: {appointment}</span>}
                {medication && <span className="muted routine-row__detail">Medicine: {medication}</span>}
            </div>
            <div className="routine-row__actions">
                <Button variant="ghost" size="sm" onClick={onEdit}>
                    Edit
                </Button>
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

/** One entry's fields, edited where it sits in the list. */
function EntryEditForm({
    entry,
    appointments,
    meds,
    busy,
    onSave,
    onCancel,
}: {
    entry: HealthEntry;
    appointments: HealthAppointment[];
    meds: Medication[];
    busy: boolean;
    onSave: (input: EntryInput) => void;
    onCancel: () => void;
}) {
    const [kind, setKind] = useState<HealthEntryKind>(entry.kind);
    const [day, setDay] = useState(entry.occurred_on);
    const [title, setTitle] = useState(entry.title);
    const [details, setDetails] = useState(entry.details ?? '');
    const [appointmentId, setAppointmentId] = useState(entry.event_id ?? '');
    const [medicationId, setMedicationId] = useState(entry.medication_id ?? '');
    const id = entry.id;

    return (
        <form
            className="health-journal__form health-journal__edit"
            onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim()) return;
                onSave({
                    kind,
                    day,
                    title: title.trim(),
                    details: details.trim(),
                    eventId: appointmentId || null,
                    medicationId: medicationId || null,
                });
            }}
        >
            <div className="chore-form__grid">
                <FormField label="What is this?" htmlFor={`entryKind-${id}`}>
                    <select
                        id={`entryKind-${id}`}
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
                <FormField label="Day" htmlFor={`entryDay-${id}`}>
                    <Input
                        id={`entryDay-${id}`}
                        type="date"
                        value={day}
                        max={todayLocal()}
                        onChange={(e) => setDay(e.target.value)}
                    />
                </FormField>
                <FormField label="In a few words" htmlFor={`entryTitle-${id}`}>
                    <Input
                        id={`entryTitle-${id}`}
                        maxLength={160}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                    />
                </FormField>
                <FormField label="About an appointment" htmlFor={`entryAppointment-${id}`} hint="Optional">
                    <select
                        id={`entryAppointment-${id}`}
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
                {meds.length > 0 && (
                    <FormField label="About a medicine" htmlFor={`entryMedicine-${id}`} hint="Optional">
                        <select
                            id={`entryMedicine-${id}`}
                            className="input"
                            value={medicationId}
                            onChange={(e) => setMedicationId(e.target.value)}
                        >
                            <option value="">None</option>
                            {meds.map((med) => (
                                <option key={med.id} value={med.id}>
                                    {med.name}
                                    {med.dose ? ` · ${med.dose}` : ''}
                                </option>
                            ))}
                        </select>
                    </FormField>
                )}
            </div>
            <FormField label="What happened, or what to remember" htmlFor={`entryDetails-${id}`} hint="Optional">
                <textarea
                    id={`entryDetails-${id}`}
                    className="input"
                    rows={3}
                    maxLength={2000}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                />
            </FormField>
            <div className="routine-row__actions">
                <Button type="submit" size="sm" variant="secondary" loading={busy} disabled={!title.trim()}>
                    Save
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}

function clockTime(time: string): string {
    const [hour, minute] = time.split(':').map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return time;
    return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
    });
}

/**
 * The one-page summary to take to a visit: the open questions, the recent
 * episodes and notes, and the medicines. It prints black on white on its own
 * (health.css), whatever the screen theme.
 */
function VisitSummary({
    appointment,
    personName,
    entries,
    meds,
    onBack,
}: {
    appointment: HealthAppointment;
    personName: string;
    entries: HealthEntry[];
    meds: Medication[];
    onBack: () => void;
}) {
    const [prepared] = useState(() =>
        new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }),
    );
    const questions = entries
        .filter((entry) => entry.kind === 'question' && entry.resolved_at === null)
        .sort((a, b) => Number(b.event_id === appointment.id) - Number(a.event_id === appointment.id));
    const episodes = entries.filter((entry) => entry.kind !== 'question').slice(0, 8);
    const activeMeds = meds.filter((med) => med.active);

    return (
        <article className="health-journal visit-summary" aria-labelledby="visitSummaryTitle">
            <div className="visit-summary__actions no-print">
                <Button variant="ghost" size="sm" onClick={onBack}>
                    Back to the journal
                </Button>
                <Button variant="secondary" size="sm" onClick={() => window.print()}>
                    <PrintIcon /> Print
                </Button>
            </div>
            <header className="visit-summary__head">
                <p className="eyebrow">Health visit</p>
                <h2 id="visitSummaryTitle">{appointment.title}</h2>
                <p>
                    {timeLabel(appointment.starts_at)} · {personName}
                </p>
                <p className="muted">Prepared {prepared}</p>
            </header>

            <section>
                <h3>Questions to ask</h3>
                {questions.length === 0 ? (
                    <p className="muted">No questions written down.</p>
                ) : (
                    <ul className="visit-summary__list">
                        {questions.slice(0, 12).map((entry) => (
                            <li key={entry.id}>
                                <strong>{entry.title}</strong>
                                <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                {entry.event_id === appointment.id && <span className="muted"> · for this visit</span>}
                                {entry.details && <p className="health-journal__details">{entry.details}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section>
                <h3>Recent episodes and notes</h3>
                {episodes.length === 0 ? (
                    <p className="muted">Nothing recorded yet.</p>
                ) : (
                    <ul className="visit-summary__list">
                        {episodes.map((entry) => (
                            <li key={entry.id}>
                                <strong>{entry.title}</strong>
                                <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                {entry.details && <p className="health-journal__details">{entry.details}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section>
                <h3>Medicines</h3>
                {activeMeds.length === 0 ? (
                    <p className="muted">No medicines listed.</p>
                ) : (
                    <ul className="visit-summary__list">
                        {activeMeds.map((med) => (
                            <li key={med.id}>
                                <strong>{med.name}</strong>
                                {med.dose && <span> {med.dose}</span>}
                                {med.times.length > 0 && (
                                    <span className="muted"> · {med.times.map(clockTime).join(', ')}</span>
                                )}
                                {med.instructions && <p className="health-journal__details">{med.instructions}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <p className="muted visit-summary__note">
                A record to take to the visit, not medical advice. Keep it with you, and ask your doctor about anything
                that worries you.
            </p>
        </article>
    );
}

/**
 * Appointments are kept apart from the journal's own form: add the visit here,
 * and tick which journal entries should come with it. They are then linked to
 * the event, so the entry reads "About: Dr. Reyes" in the lists above.
 */
function AppointmentsSection({
    householdId,
    personId,
    entries,
    appointments,
    nudge,
    canSetNudge,
    nudgeBusy,
    onNudge,
    onSummary,
    onAdded,
}: {
    householdId: string;
    personId: string;
    entries: HealthEntry[];
    appointments: HealthAppointment[];
    nudge: boolean;
    canSetNudge: boolean;
    nudgeBusy: boolean;
    onNudge: (on: boolean) => void;
    onSummary: (appointment: HealthAppointment) => void;
    onAdded: () => void;
}) {
    const [title, setTitle] = useState('');
    const [doctorKind, setDoctorKind] = useState('');
    const [doctorOther, setDoctorOther] = useState('');
    const [day, setDay] = useState(todayLocal());
    const [time, setTime] = useState('09:00');
    const [picked, setPicked] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<string | null>(null);
    const [saving, setSaving] = useState<string | null>(null);
    const [listError, setListError] = useState<string | null>(null);
    const confirm = useConfirm();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editTitle, setEditTitle] = useState('');
    const [editDay, setEditDay] = useState(todayLocal());
    const [editTime, setEditTime] = useState('09:00');
    const [working, setWorking] = useState<string | null>(null);
    // Captured once so rendering stays pure
    const [now] = useState(() => Date.now());

    function toggle(entryId: string, checked: boolean) {
        setPicked((prev) => (checked ? [...new Set([...prev, entryId])] : prev.filter((id) => id !== entryId)));
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!title.trim()) return;
        setBusy(true);
        setError(null);
        setDone(null);
        try {
            // The kind of doctor rides along in the event's title, so the
            // calendar and Google show it without a new column.
            const kindLabel = doctorKind === 'other' ? doctorOther.trim() : doctorKind;
            const fullTitle = kindLabel ? `${title.trim()} — ${kindLabel}`.slice(0, 160) : title.trim();
            const eventId = await createAppointment({
                householdId,
                title: fullTitle,
                startsAt: new Date(`${day}T${time}:00`).toISOString(),
                endsAt: null,
                healthPersonId: personId,
            });
            let linked = 0;
            for (const entryId of picked) {
                const entry = entries.find((e) => e.id === entryId);
                if (!entry) continue;
                await saveHealthEntry({
                    householdId,
                    personId,
                    id: entry.id,
                    kind: entry.kind,
                    day: entry.occurred_on,
                    title: entry.title,
                    details: entry.details ?? '',
                    eventId,
                    medicationId: entry.medication_id,
                });
                linked += 1;
            }
            setTitle('');
            setDoctorKind('');
            setDoctorOther('');
            setPicked([]);
            setDone(
                linked > 0
                    ? `Added to the calendar, with ${linked} journal ${linked === 1 ? 'entry' : 'entries'}.`
                    : 'Added to the calendar.',
            );
            onAdded();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const upcoming = appointments
        .filter((appointment) => new Date(appointment.starts_at).getTime() >= now - 60 * 60 * 1000)
        .slice(0, 6);

    function beginEdit(appointment: HealthAppointment) {
        const at = new Date(appointment.starts_at);
        const pad = (n: number) => String(n).padStart(2, '0');
        setEditingId(appointment.id);
        setEditTitle(appointment.title);
        setEditDay(`${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`);
        setEditTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
    }

    async function saveEdit(id: string) {
        if (!editTitle.trim()) return;
        setWorking(id);
        setListError(null);
        try {
            await updateAppointment(id, {
                title: editTitle.trim(),
                startsAt: new Date(`${editDay}T${editTime}:00`).toISOString(),
            });
            setEditingId(null);
            onAdded();
        } catch (err) {
            setListError(getErrorMessage(err));
        } finally {
            setWorking(null);
        }
    }

    async function cancelAppointment(appointment: HealthAppointment) {
        if (!(await confirm(`Cancel "${appointment.title}"? It is removed from the household calendar and Google.`)))
            return;
        setWorking(appointment.id);
        setListError(null);
        try {
            await deleteEvent(appointment.id);
            onAdded();
        } catch (err) {
            setListError(getErrorMessage(err));
        } finally {
            setWorking(null);
        }
    }

    /** Attach a journal entry to an appointment already on the calendar, or detach it. */
    async function setLink(entry: HealthEntry, eventId: string | null) {
        setSaving(entry.id);
        setListError(null);
        try {
            await saveHealthEntry({
                householdId,
                personId,
                id: entry.id,
                kind: entry.kind,
                day: entry.occurred_on,
                title: entry.title,
                details: entry.details ?? '',
                eventId,
                medicationId: entry.medication_id,
            });
            onAdded();
        } catch (err) {
            setListError(getErrorMessage(err));
        } finally {
            setSaving(null);
        }
    }

    return (
        <section className="health-journal__appointments">
            <h3>Appointments</h3>
            <p className="muted">
                An appointment added here goes on the household calendar, and to Google when it is connected. Tick any
                journal entries to bring them along.
            </p>
            {canSetNudge ? (
                <label className="share-option health-journal__nudge">
                    <input
                        type="checkbox"
                        checked={nudge}
                        disabled={nudgeBusy}
                        onChange={(e) => onNudge(e.target.checked)}
                    />
                    <span>
                        Nudge the morning of, too
                        <span className="muted"> · the day-before reminder always comes</span>
                    </span>
                </label>
            ) : (
                nudge && <p className="muted">A morning nudge is on for this person.</p>
            )}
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
                    <FormField label="Kind of doctor" htmlFor="journalApptKind" hint="Optional">
                        <select
                            id="journalApptKind"
                            className="input"
                            value={doctorKind}
                            onChange={(e) => setDoctorKind(e.target.value)}
                        >
                            <option value="">Not sure</option>
                            {DOCTOR_KINDS.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                            <option value="other">Something else</option>
                        </select>
                    </FormField>
                    {doctorKind === 'other' && (
                        <FormField label="What kind?" htmlFor="journalApptKindOther">
                            <Input
                                id="journalApptKindOther"
                                maxLength={60}
                                placeholder="Sleep specialist"
                                value={doctorOther}
                                onChange={(e) => setDoctorOther(e.target.value)}
                            />
                        </FormField>
                    )}
                    <FormField label="Day" htmlFor="journalApptDay">
                        <Input id="journalApptDay" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
                    </FormField>
                    <FormField label="Time" htmlFor="journalApptTime">
                        <Input id="journalApptTime" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                    </FormField>
                </div>
                {entries.length > 0 && (
                    <fieldset className="health-journal__pick">
                        <legend>Journal entries to add</legend>
                        {entries.slice(0, 40).map((entry) => (
                            <label key={entry.id} className="share-option">
                                <input
                                    type="checkbox"
                                    checked={picked.includes(entry.id)}
                                    onChange={(e) => toggle(entry.id, e.target.checked)}
                                />
                                <span>
                                    {entry.title}
                                    <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                </span>
                            </label>
                        ))}
                    </fieldset>
                )}
                <Button type="submit" variant="secondary" size="sm" loading={busy} disabled={!title.trim()}>
                    Add appointment
                </Button>
                {done && <p className="muted">{done}</p>}
            </form>

            {upcoming.length > 0 && (
                <div>
                    <h4>Coming up</h4>
                    {listError && <Alert tone="error">{listError}</Alert>}
                    <ul className="list-reset health-journal__list">
                        {upcoming.map((appointment) => {
                            const linked = entries.filter((entry) => entry.event_id === appointment.id);
                            return (
                                <li key={appointment.id} className="health-journal__entry">
                                    <details className="health-journal__appointment">
                                        <summary>
                                            <span className="routine-row__title">
                                                {appointment.title}
                                                <span className="muted"> · {timeLabel(appointment.starts_at)}</span>
                                            </span>
                                            <span className="muted">
                                                {linked.length > 0
                                                    ? `${linked.length} ${linked.length === 1 ? 'entry' : 'entries'}`
                                                    : 'No entries'}
                                            </span>
                                        </summary>
                                        <fieldset className="health-journal__pick">
                                            <legend>Journal entries for this appointment</legend>
                                            {entries.slice(0, 40).map((entry) => (
                                                <label key={entry.id} className="share-option">
                                                    <input
                                                        type="checkbox"
                                                        checked={entry.event_id === appointment.id}
                                                        disabled={saving === entry.id}
                                                        onChange={(e) =>
                                                            void setLink(
                                                                entry,
                                                                e.target.checked ? appointment.id : null,
                                                            )
                                                        }
                                                    />
                                                    <span>
                                                        {entry.title}
                                                        <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                                    </span>
                                                </label>
                                            ))}
                                        </fieldset>
                                        {editingId === appointment.id ? (
                                            <div className="health-journal__form">
                                                <div className="chore-form__grid">
                                                    <FormField
                                                        label="Appointment"
                                                        htmlFor={`apptEditTitle-${appointment.id}`}
                                                    >
                                                        <Input
                                                            id={`apptEditTitle-${appointment.id}`}
                                                            maxLength={160}
                                                            value={editTitle}
                                                            onChange={(e) => setEditTitle(e.target.value)}
                                                        />
                                                    </FormField>
                                                    <FormField label="Day" htmlFor={`apptEditDay-${appointment.id}`}>
                                                        <Input
                                                            id={`apptEditDay-${appointment.id}`}
                                                            type="date"
                                                            value={editDay}
                                                            onChange={(e) => setEditDay(e.target.value)}
                                                        />
                                                    </FormField>
                                                    <FormField label="Time" htmlFor={`apptEditTime-${appointment.id}`}>
                                                        <Input
                                                            id={`apptEditTime-${appointment.id}`}
                                                            type="time"
                                                            value={editTime}
                                                            onChange={(e) => setEditTime(e.target.value)}
                                                        />
                                                    </FormField>
                                                </div>
                                                <div className="routine-row__actions">
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        loading={working === appointment.id}
                                                        onClick={() => void saveEdit(appointment.id)}
                                                    >
                                                        Save
                                                    </Button>
                                                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                                                        Cancel edit
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="routine-row__actions">
                                                <Button size="sm" variant="ghost" onClick={() => beginEdit(appointment)}>
                                                    Edit
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() => onSummary(appointment)}
                                                >
                                                    Summary
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    loading={working === appointment.id}
                                                    onClick={() => void cancelAppointment(appointment)}
                                                >
                                                    Cancel appointment
                                                </Button>
                                            </div>
                                        )}
                                    </details>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </section>
    );
}
