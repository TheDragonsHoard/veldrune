import { useRef, useState, type ReactNode } from 'react';
import { Button, Row, RowList } from '../../../components/ui';
import { revealRow } from '../../../lib/listReveal';
import type { HealthAppointment, HealthEntry } from '../healthJournalApi';
import type { Medication } from '../../meds/medsApi';
import { EntryEditForm } from './EntryFields';
import { dayLabel, type EntryInput } from './journalText';

interface EntryRowProps {
    entry: HealthEntry;
    appointmentTitle: Map<string, string>;
    medicationName: Map<string, string>;
    appointments: HealthAppointment[];
    meds: Medication[];
    editing: boolean;
    busy: boolean;
    /** A question already asked goes quiet, like a done chore. */
    done?: boolean;
    onEdit: () => void;
    onCancelEdit: () => void;
    onSave: (input: EntryInput) => Promise<void>;
    onDelete: () => void;
    extraAction?: ReactNode;
}

/**
 * One journal entry: its words and what it is about, then Edit, an optional
 * action, and Delete (Dec 6, 2026, The Estate Ledger). Editing happens in place,
 * in a row that takes the full width; focus moves into the form and back to Edit
 * when it closes, so a keyboard or screen reader keeps its place.
 */
function EntryRow({
    entry,
    appointmentTitle,
    medicationName,
    appointments,
    meds,
    editing,
    busy,
    done = false,
    onEdit,
    onCancelEdit,
    onSave,
    onDelete,
    extraAction,
}: EntryRowProps) {
    const editRef = useRef<HTMLButtonElement>(null);
    const [saving, setSaving] = useState(false);
    const focusEdit = () => requestAnimationFrame(() => editRef.current?.focus());

    async function save(input: EntryInput) {
        setSaving(true);
        try {
            await onSave(input);
        } finally {
            setSaving(false);
            focusEdit();
        }
    }

    if (editing) {
        return (
            <li ref={revealRow} className="ledger-row ledger-row--stack">
                <EntryEditForm
                    entry={entry}
                    appointments={appointments}
                    meds={meds}
                    busy={busy || saving}
                    onSave={save}
                    onCancel={() => {
                        onCancelEdit();
                        focusEdit();
                    }}
                />
            </li>
        );
    }

    const appointment = entry.event_id ? appointmentTitle.get(entry.event_id) : undefined;
    const medication = entry.medication_id ? medicationName.get(entry.medication_id) : undefined;
    const meta = [
        entry.details,
        appointment && `About: ${appointment}`,
        medication && `Medicine: ${medication}`,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <Row
            ref={revealRow}
            done={done}
            title={
                <>
                    {entry.title}
                    <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                </>
            }
            meta={meta || undefined}
            actions={
                <>
                    <Button ref={editRef} variant="ghost" size="sm" onClick={onEdit}>
                        Edit
                    </Button>
                    {extraAction}
                    <Button variant="ghost" size="sm" onClick={onDelete}>
                        Delete
                    </Button>
                </>
            }
        />
    );
}

interface EntryListProps {
    appointmentTitle: Map<string, string>;
    medicationName: Map<string, string>;
    appointments: HealthAppointment[];
    meds: Medication[];
    editingId: string | null;
    busy: boolean;
    onEdit: (entry: HealthEntry) => void;
    onCancelEdit: () => void;
    onSave: (entry: HealthEntry, input: EntryInput) => Promise<void>;
    onDelete: (entry: HealthEntry) => void;
}

/** The questions still waiting, then the ones already asked, folded away. */
export function QuestionsSection({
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
}: EntryListProps & {
    questions: HealthEntry[];
    onAsked: (entry: HealthEntry, asked: boolean) => void;
}) {
    const open = questions.filter((entry) => entry.resolved_at === null);
    const answered = questions.filter((entry) => entry.resolved_at !== null);
    const listProps = { appointmentTitle, medicationName, appointments, meds, busy, onEdit, onCancelEdit, onSave, onDelete };

    return (
        <section className="section" aria-labelledby="journal-questions">
            <div className="section-head">
                <h2 className="section-head__title" id="journal-questions">
                    Questions for the doctor
                </h2>
                {open.length > 0 && <span className="section-head__figure">{open.length} open</span>}
            </div>
            {questions.length === 0 ? (
                <p className="empty-line">Nothing waiting. Add one above when something comes up.</p>
            ) : (
                <>
                    {open.length > 0 && (
                        <RowList label="Questions still open">
                            {open.map((entry) => (
                                <EntryRow
                                    key={entry.id}
                                    {...listProps}
                                    entry={entry}
                                    editing={editingId === entry.id}
                                    onEdit={() => onEdit(entry)}
                                    onSave={(input) => onSave(entry, input)}
                                    onDelete={() => onDelete(entry)}
                                    extraAction={
                                        <Button variant="ghost" size="sm" onClick={() => onAsked(entry, true)}>
                                            Asked
                                        </Button>
                                    }
                                />
                            ))}
                        </RowList>
                    )}
                    {answered.length > 0 && (
                        <details className="section__form">
                            <summary>Asked already ({answered.length})</summary>
                            <RowList label="Questions asked">
                                {answered.map((entry) => (
                                    <EntryRow
                                        key={entry.id}
                                        {...listProps}
                                        entry={entry}
                                        done
                                        editing={editingId === entry.id}
                                        onEdit={() => onEdit(entry)}
                                        onSave={(input) => onSave(entry, input)}
                                        onDelete={() => onDelete(entry)}
                                        extraAction={
                                            <Button variant="ghost" size="sm" onClick={() => onAsked(entry, false)}>
                                                Still open
                                            </Button>
                                        }
                                    />
                                ))}
                            </RowList>
                        </details>
                    )}
                </>
            )}
        </section>
    );
}

/** Episodes and notes, newest first as the journal loads them. */
export function EpisodesSection({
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
}: EntryListProps & { entries: HealthEntry[] }) {
    return (
        <section className="section" aria-labelledby="journal-episodes">
            <div className="section-head">
                <h2 className="section-head__title" id="journal-episodes">
                    Episodes and notes
                </h2>
                {entries.length > 0 && (
                    <span className="section-head__figure">{entries.length} recorded</span>
                )}
            </div>
            {entries.length === 0 ? (
                <p className="empty-line">Nothing recorded yet.</p>
            ) : (
                <RowList label="Episodes and notes">
                    {entries.map((entry) => (
                        <EntryRow
                            key={entry.id}
                            entry={entry}
                            appointmentTitle={appointmentTitle}
                            medicationName={medicationName}
                            appointments={appointments}
                            meds={meds}
                            editing={editingId === entry.id}
                            busy={busy}
                            onEdit={() => onEdit(entry)}
                            onCancelEdit={onCancelEdit}
                            onSave={(input) => onSave(entry, input)}
                            onDelete={() => onDelete(entry)}
                        />
                    ))}
                </RowList>
            )}
        </section>
    );
}
