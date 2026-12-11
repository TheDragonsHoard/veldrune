import { useState, type FormEvent } from 'react';
import { ChevronDownIcon } from '../../../components/icons';
import { Alert, Button, FormField, Input, Row, RowList, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import { createAppointment, deleteEvent, updateAppointment } from '../../calendar/calendarApi';
import { saveHealthEntry, type HealthAppointment, type HealthEntry } from '../healthJournalApi';
import { DOCTOR_KINDS, dayLabel, timeLabel } from './journalText';

interface AppointmentsSectionProps {
    householdId: string;
    personId: string;
    entries: HealthEntry[];
    appointments: HealthAppointment[];
    nudge: boolean;
    canSetNudge: boolean;
    nudgeBusy: boolean;
    onNudge: (on: boolean) => void;
    onSummary: (appointment: HealthAppointment) => void;
    /** Reloads the appointments after a change. */
    onAdded: () => void;
}

/**
 * Appointments are kept apart from the journal's own form: add the visit here,
 * and tick which journal entries should come with it. They are then linked to
 * the event, so the entry reads "About: Dr. Reyes" in the lists above.
 */
export function AppointmentsSection({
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
}: AppointmentsSectionProps) {
    const [title, setTitle] = useState('');
    const [doctorKind, setDoctorKind] = useState('');
    const [doctorOther, setDoctorOther] = useState('');
    const [day, setDay] = useState(localDay());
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
    const [editDay, setEditDay] = useState(localDay());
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
        // The day comes from lib/dates; only the time input's HH:MM is built here
        setEditDay(localDay(at));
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
        <section className="section" aria-labelledby="journal-appointments">
            <div className="section-head">
                <h2 className="section-head__title" id="journal-appointments">
                    Appointments
                </h2>
                {upcoming.length > 0 && <span className="section-head__figure">{upcoming.length} coming up</span>}
            </div>
            <p className="section__note">
                An appointment added here goes on the household calendar, and to Google when it is connected. Tick any
                journal entries to bring them along.
            </p>
            {canSetNudge ? (
                <RowList label="Reminders">
                    <Row
                        leading={
                            <input
                                id="journal-nudge"
                                type="checkbox"
                                checked={nudge}
                                disabled={nudgeBusy}
                                onChange={(e) => onNudge(e.target.checked)}
                            />
                        }
                        title={<label htmlFor="journal-nudge">Nudge the morning of, too</label>}
                        meta="The day-before reminder always comes"
                    />
                </RowList>
            ) : (
                nudge && <p className="section__note">A morning nudge is on for this person.</p>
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
                <div className="section">
                    <div className="section-head section-head--sub">
                        <h3 className="section-head__title">Coming up</h3>
                        <span className="section-head__figure">{upcoming.length}</span>
                    </div>
                    {listError && <Alert tone="error">{listError}</Alert>}
                    <ul className="list-reset ledger-list">
                        {upcoming.map((appointment) => {
                            const linked = entries.filter((entry) => entry.event_id === appointment.id);
                            return (
                                <li key={appointment.id} className="ledger-row ledger-row--stack">
                                    <details className="health-journal__appointment">
                                        <summary>
                                            <ChevronDownIcon className="health-journal__caret" />
                                            <span className="health-journal__appointment-head">
                                                <span className="ledger-row__title">
                                                    {appointment.title}
                                                    <span className="muted"> · {timeLabel(appointment.starts_at)}</span>
                                                </span>
                                                <span className="ledger-row__figure">
                                                    {linked.length > 0
                                                        ? `${linked.length} ${linked.length === 1 ? 'entry' : 'entries'}`
                                                        : 'No entries'}
                                                </span>
                                            </span>
                                        </summary>
                                        {/* Nothing to attach yet: no empty fieldset with only its legend */}
                                        {entries.length > 0 && (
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
                                        )}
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
                                                <div className="ledger-row__actions">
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
                                            <div className="ledger-row__actions">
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
