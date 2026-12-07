import { useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDayYear, localDay } from '../../lib/dates';
import { addPlantNote, undoCare, usePlantPeople, type CareLogEntry, type Houseplant } from './houseplantApi';
import type { CareKind } from './houseplantCare';
import { CARE_KINDS, CARE_LABELS, careLabel, type CareRoutine } from './houseplantMath';

/** A plant's history, with a form to add a note and Undo on what can be undone. */
export function HistoryCard({
    householdId,
    plant,
    history,
    routines,
}: {
    householdId: string;
    plant: Houseplant;
    history: CareLogEntry[];
    routines: CareRoutine[];
}) {
    const people = usePlantPeople(householdId);
    const names = useMemo(() => new Map(people.map((p) => [p.person_id, p.display_name])), [people]);
    const [kind, setKind] = useState<CareKind | 'note'>('note');
    const [day, setDay] = useState(localDay());
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    const shown = showAll ? history : history.slice(0, 8);
    // Undo is offered on notes and on each routine's latest entry, which puts its date back
    const latest = useMemo(() => {
        const seen = new Set<string>();
        const ids = new Set<string>();
        for (const h of history) {
            if (h.care_id && !seen.has(h.care_id)) {
                seen.add(h.care_id);
                ids.add(h.id);
            }
        }
        return ids;
    }, [history]);
    const labelFor = (entry: { kind: string; care_id: string | null }) => {
        const r = routines.find((x) => x.id === entry.care_id);
        if (r) return careLabel(r);
        return CARE_LABELS[entry.kind as CareKind | 'note'] ?? entry.kind;
    };

    async function add(e: FormEvent) {
        e.preventDefault();
        if (kind === 'note' && !note.trim()) {
            setError('Write the note first.');
            return;
        }
        setBusy('add');
        setError(null);
        try {
            await addPlantNote(householdId, plant.id, kind, day, note);
            setNote('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function undo(id: string) {
        setBusy(id);
        setError(null);
        try {
            await undoCare(householdId, id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    return (
        <section className="section crop-card">
            <div className="section-head">
                <h2 className="section-head__title">History</h2>
            </div>
            <Stack gap="sm">
                <form className="plant-note-form" onSubmit={(e) => void add(e)}>
                    <FormField label="What happened" htmlFor="noteKind">
                        <select id="noteKind" className="input" value={kind} onChange={(e) => setKind(e.target.value as CareKind | 'note')}>
                            <option value="note">A note (new leaf, flowering, a problem...)</option>
                            {CARE_KINDS.filter((k) => k !== 'other').map((k) => (
                                <option key={k} value={k}>
                                    {CARE_LABELS[k]} (outside its routine)
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Day" htmlFor="noteDay">
                        <Input id="noteDay" type="date" max={localDay()} value={day} onChange={(e) => setDay(e.target.value)} required />
                    </FormField>
                    <FormField label="Note" htmlFor="noteText" hint={kind === 'note' ? undefined : 'Optional'}>
                        <Input id="noteText" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
                    </FormField>
                    <Button type="submit" size="sm" variant="secondary" loading={busy === 'add'}>
                        Add to the history
                    </Button>
                </form>
                {history.length === 0 ? (
                    <p className="muted">Nothing recorded yet.</p>
                ) : (
                    <ul className="list-reset care-list">
                        {shown.map((entry) => (
                            <li key={entry.id} className="care-item">
                                <span className="care-item__text">
                                    <strong>{labelFor(entry)}</strong> <span className="muted">{formatMonthDayYear(entry.done_on)}</span>
                                    <span className="care-item__meta">
                                        {[entry.done_by ? names.get(entry.done_by) ?? 'Former member' : null, entry.note].filter(Boolean).join(' · ')}
                                    </span>
                                </span>
                                {(entry.care_id === null || latest.has(entry.id)) && (
                                    <Button size="sm" variant="ghost" loading={busy === entry.id} disabled={Boolean(busy)} onClick={() => void undo(entry.id)} aria-label={`Undo ${labelFor(entry).toLowerCase()} on ${formatMonthDayYear(entry.done_on)}`}>
                                        Undo
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                {history.length > 8 && (
                    <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
                        {showAll ? 'Show less' : `Show all ${history.length}`}
                    </Button>
                )}
                {error && <Alert tone="error">{error}</Alert>}
            </Stack>
        </section>
    );
}
