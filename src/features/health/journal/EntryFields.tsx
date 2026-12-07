import { useState } from 'react';
import { Button, FormField, Input } from '../../../components/ui';
import { localDay } from '../../../lib/dates';
import type { HealthAppointment, HealthEntry, HealthEntryKind } from '../healthJournalApi';
import type { Medication } from '../../meds/medsApi';
import { KINDS, dayLabel, type EntryInput } from './journalText';

interface EntryFieldsProps {
    idPrefix: string;
    kind: HealthEntryKind;
    onKind: (kind: HealthEntryKind) => void;
    day: string;
    onDay: (day: string) => void;
    title: string;
    onTitle: (title: string) => void;
    details: string;
    onDetails: (details: string) => void;
    appointmentId: string;
    onAppointment: (id: string) => void;
    medicationId: string;
    onMedication: (id: string) => void;
    appointments: HealthAppointment[];
    meds: Medication[];
    titlePlaceholder?: string;
    autoFocusTitle?: boolean;
}

/** The fields of an entry, shared by the new-entry form and the editor. */
export function EntryFields({
    idPrefix,
    kind,
    onKind,
    day,
    onDay,
    title,
    onTitle,
    details,
    onDetails,
    appointmentId,
    onAppointment,
    medicationId,
    onMedication,
    appointments,
    meds,
    titlePlaceholder,
    autoFocusTitle = false,
}: EntryFieldsProps) {
    return (
        <>
            <div className="chore-form__grid">
                <FormField label="What is this?" htmlFor={`${idPrefix}Kind`}>
                    <select
                        id={`${idPrefix}Kind`}
                        className="input"
                        value={kind}
                        onChange={(e) => onKind(e.target.value as HealthEntryKind)}
                    >
                        {KINDS.map((option) => (
                            <option key={option.key} value={option.key}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </FormField>
                <FormField label="Day" htmlFor={`${idPrefix}Day`}>
                    <Input
                        id={`${idPrefix}Day`}
                        type="date"
                        value={day}
                        max={localDay()}
                        onChange={(e) => onDay(e.target.value)}
                    />
                </FormField>
                <FormField label="In a few words" htmlFor={`${idPrefix}Title`}>
                    <Input
                        id={`${idPrefix}Title`}
                        maxLength={160}
                        placeholder={titlePlaceholder}
                        autoFocus={autoFocusTitle}
                        value={title}
                        onChange={(e) => onTitle(e.target.value)}
                    />
                </FormField>
                <FormField label="About an appointment" htmlFor={`${idPrefix}Appointment`} hint="Optional">
                    <select
                        id={`${idPrefix}Appointment`}
                        className="input"
                        value={appointmentId}
                        onChange={(e) => onAppointment(e.target.value)}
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
                    <FormField label="About a medicine" htmlFor={`${idPrefix}Medicine`} hint="Optional">
                        <select
                            id={`${idPrefix}Medicine`}
                            className="input"
                            value={medicationId}
                            onChange={(e) => onMedication(e.target.value)}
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
            <FormField label="What happened, or what to remember" htmlFor={`${idPrefix}Details`} hint="Optional">
                <textarea
                    id={`${idPrefix}Details`}
                    className="input"
                    rows={3}
                    maxLength={2000}
                    placeholder="How long it lasted, what helped, what you were doing..."
                    value={details}
                    onChange={(e) => onDetails(e.target.value)}
                />
            </FormField>
        </>
    );
}

interface EntryEditFormProps {
    entry: HealthEntry;
    appointments: HealthAppointment[];
    meds: Medication[];
    busy: boolean;
    onSave: (input: EntryInput) => Promise<void>;
    onCancel: () => void;
}

/** One entry's fields, edited where it sits in the list. */
export function EntryEditForm({ entry, appointments, meds, busy, onSave, onCancel }: EntryEditFormProps) {
    const [kind, setKind] = useState<HealthEntryKind>(entry.kind);
    const [day, setDay] = useState(entry.occurred_on);
    const [title, setTitle] = useState(entry.title);
    const [details, setDetails] = useState(entry.details ?? '');
    const [appointmentId, setAppointmentId] = useState(entry.event_id ?? '');
    const [medicationId, setMedicationId] = useState(entry.medication_id ?? '');

    return (
        <form
            aria-label={`Edit ${entry.title}`}
            className="health-journal__form health-journal__edit"
            onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim()) return;
                void onSave({
                    kind,
                    day,
                    title: title.trim(),
                    details: details.trim(),
                    eventId: appointmentId || null,
                    medicationId: medicationId || null,
                });
            }}
        >
            <EntryFields
                idPrefix={`entry-${entry.id}`}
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
                meds={meds}
                autoFocusTitle
            />
            <div className="ledger-row__actions">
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
