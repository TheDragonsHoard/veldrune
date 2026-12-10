import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { useMeds } from '../meds/medsApi';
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
import { AppointmentsSection } from './journal/AppointmentsSection';
import { EntryFields } from './journal/EntryFields';
import { EpisodesSection, QuestionsSection } from './journal/EntryRows';
import { VisitSummary } from './journal/VisitSummary';
import { type EntryInput } from './journal/journalText';
import { localDay } from '../../lib/dates';

/**
 * Health journal (health_journal_phase59): the things worth remembering, with
 * a place to keep questions for a doctor and a separate place to add the
 * appointment itself, choosing which entries should go with it. Private to the
 * person, their chosen caregivers (through the picker), and managers.
 *
 * The page keeps the state the sections share: whose journal is open, the new
 * entry's fields, and the one entry being edited. Each section below owns
 * everything else (journal/AppointmentsSection, journal/EntryRows,
 * journal/VisitSummary), so a change to appointments cannot disturb the lists.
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
    const [day, setDay] = useState(localDay());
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

    async function saveEntryEdit(entry: HealthEntry, input: EntryInput): Promise<void> {
        if (!subject) return;
        await run(async () => {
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
        // A section of the Health page, which already carries the h1, as Goals and
        // the other Health sections are
        <section className="section health-journal" aria-labelledby="journal-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="journal-title">
                        Health journal
                    </h2>
                    <p className="muted">
                        What happened, what you want to remember, and the questions to ask at the next visit.
                    </p>
                </div>
            </div>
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

            <section className="section" aria-labelledby="journal-new">
                <div className="section-head">
                    <h2 className="section-head__title" id="journal-new">
                        New entry
                    </h2>
                </div>
                <form className="health-journal__form" onSubmit={(e) => void addEntry(e)}>
                    <EntryFields
                        idPrefix="journal"
                        kind={kind}
                        onKind={setKind}
                        day={day}
                        onDay={setDay}
                        title={title}
                        onTitle={setTitle}
                        details={details}
                        onDetails={setDetails}
                        appointmentId={appointmentId}
                        onAppointment={setAppointmentId}
                        medicationId={medicationId}
                        onMedication={setMedicationId}
                        appointments={appointments}
                        meds={subjectMeds}
                        titlePlaceholder={
                            kind === 'question' ? 'Ask about the dizzy spells' : 'Seizure after breakfast'
                        }
                    />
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
        </section>
    );
}
