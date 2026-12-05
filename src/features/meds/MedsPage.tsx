import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Spinner, Stack, Tabs, useConfirm, type TabItem } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { describeSchedule, doseState, formatMoment, supplyNote } from './medMath';
import { MedicationDialog } from './MedicationDialog';
import {
    deleteMedication,
    logDose,
    setCaregivers,
    undoDose,
    useMedDay,
    useMeds,
    type Caregiver,
    type DoseRow,
    type Medication,
    type MedPerson,
} from './medsApi';

/** Medicines, as the Health tab's Meds section. */
export function MedsPanel({ householdId }: { householdId: string }) {
    return <MedsView householdId={householdId} />;
}

type Tab = 'today' | 'list' | 'care';

const TABS: TabItem<Tab>[] = [
    { key: 'today', label: 'Today' },
    { key: 'list', label: 'Medicines' },
    { key: 'care', label: 'Caregivers' },
];

/**
 * Medicines (meds_phase48): today's doses to mark, the medicines themselves, and
 * who gets reminders for whom. Each person sees their own, those of people who
 * chose them as a caregiver, and those of people without a login they manage.
 */
function MedsView({ householdId }: { householdId: string }) {
    const data = useMeds(householdId);
    const [params, setParams] = useSearchParams();
    // Its own sections live in ?meds=, leaving ?tab= for the Health tab itself
    const requested = params.get('meds');
    const tab: Tab = requested === 'list' || requested === 'care' ? requested : 'today';

    function selectTab(key: Tab) {
        const next = new URLSearchParams(params);
        if (key === 'today') next.delete('meds');
        else next.set('meds', key);
        setParams(next, { replace: true });
    }

    if (data.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    return (
        <Stack gap="lg">
            {data.error && <Alert tone="error">{data.error}</Alert>}
            <Tabs label="Medicine sections" items={TABS} value={tab} onChange={selectTab}>
                {tab === 'today' ? (
                    <TodayTab householdId={householdId} meds={data.meds} people={data.people} />
                ) : tab === 'list' ? (
                    <ListTab householdId={householdId} meds={data.meds} people={data.people} caregivers={data.caregivers} />
                ) : (
                    <CareTab householdId={householdId} people={data.people} caregivers={data.caregivers} />
                )}
            </Tabs>
        </Stack>
    );
}

function nameOf(people: MedPerson[], id: string | null): string {
    return people.find((p) => p.person_id === id)?.display_name ?? 'someone';
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------

function TodayTab({ householdId, meds, people }: { householdId: string; meds: Medication[]; people: MedPerson[] }) {
    const { doses, loading, error } = useMedDay(householdId);
    const byId = useMemo(() => new Map(meds.map((m) => [m.id, m])), [meds]);
    const asNeeded = meds.filter((m) => m.active && m.times.length === 0);

    if (loading) return <Spinner />;
    if (meds.length === 0) {
        return (
            <Card className="med-empty">
                <p>No medicines yet. Add them on the Medicines tab, and Veldrune will remind whoever takes them, and their caregivers, when each dose is due.</p>
            </Card>
        );
    }

    // Grouped by person, in time order
    const groups = people
        .filter((p) => p.can_see)
        .map((p) => ({
            person: p,
            doses: doses.filter((d) => byId.get(d.medication_id)?.person_id === p.person_id),
            asNeeded: asNeeded.filter((m) => m.person_id === p.person_id),
        }))
        .filter((g) => g.doses.length > 0 || g.asNeeded.length > 0);

    return (
        <Stack gap="lg">
            {error && <Alert tone="error">{error}</Alert>}
            {groups.length === 0 && <p className="muted">Nothing scheduled today.</p>}
            {groups.map((group) => (
                <Card key={group.person.person_id} className="med-day">
                    <h2 className="med-day__who">{group.person.display_name}</h2>
                    <ul className="med-doses">
                        {group.doses.map((dose) => (
                            <DoseItem
                                key={`${dose.medication_id}-${dose.due_at}`}
                                householdId={householdId}
                                dose={dose}
                                med={byId.get(dose.medication_id)!}
                                people={people}
                            />
                        ))}
                    </ul>
                    {group.asNeeded.length > 0 && (
                        <div className="med-asneeded">
                            <h3 className="med-asneeded__title">As needed</h3>
                            {group.asNeeded.map((med) => (
                                <AsNeededItem key={med.id} householdId={householdId} med={med} />
                            ))}
                        </div>
                    )}
                </Card>
            ))}
        </Stack>
    );
}

function DoseItem({ householdId, dose, med, people }: { householdId: string; dose: DoseRow; med: Medication; people: MedPerson[] }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const state = dose.scheduled ? doseState(dose.due_at, dose.status) : dose.status ?? 'taken';

    async function run(action: () => Promise<void>) {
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

    const done = state === 'taken' || state === 'skipped';
    return (
        <li className={done ? 'med-dose med-dose--done' : 'med-dose'}>
            <span className="med-dose__time">{formatMoment(dose.due_at)}</span>
            <span className="med-dose__what">
                <strong>{med.name}</strong>
                {med.dose && <span> · {med.dose}</span>}
                {state === 'late' && <span className="pill pill--alert">Late</span>}
                {state === 'due' && <span className="pill pill--warn">Due</span>}
                {med.instructions && <span className="med-dose__note">{med.instructions}</span>}
                {done && dose.logged_at && (
                    <span className="med-dose__note">
                        {state === 'taken' ? 'Taken' : 'Skipped'} at {formatMoment(dose.logged_at)}, marked by {nameOf(people, dose.logged_by)}
                    </span>
                )}
                {error && <span className="field__error">{error}</span>}
            </span>
            <span className="med-dose__actions">
                {done ? (
                    <Button variant="ghost" size="sm" loading={busy} onClick={() => void run(() => undoDose(householdId, med.id, dose.due_at))}>
                        Undo
                    </Button>
                ) : (
                    <>
                        <Button size="sm" loading={busy} onClick={() => void run(() => logDose(householdId, med.id, dose.due_at, 'taken'))}>
                            Taken
                        </Button>
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(() => logDose(householdId, med.id, dose.due_at, 'skipped'))}>
                            Skip
                        </Button>
                    </>
                )}
            </span>
        </li>
    );
}

function AsNeededItem({ householdId, med }: { householdId: string; med: Medication }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function took() {
        setBusy(true);
        setError(null);
        try {
            await logDose(householdId, med.id, null, 'taken');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="med-dose">
            <span className="med-dose__what">
                <strong>{med.name}</strong>
                {med.dose && <span> · {med.dose}</span>}
                {med.instructions && <span className="med-dose__note">{med.instructions}</span>}
                {error && <span className="field__error">{error}</span>}
            </span>
            <span className="med-dose__actions">
                <Button variant="secondary" size="sm" loading={busy} onClick={() => void took()}>
                    Took one now
                </Button>
            </span>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Medicines
// ---------------------------------------------------------------------------

function ListTab({
    householdId,
    meds,
    people,
    caregivers,
}: {
    householdId: string;
    meds: Medication[];
    people: MedPerson[];
    caregivers: Caregiver[];
}) {
    const confirm = useConfirm();
    const [error, setError] = useState<string | null>(null);
    const canAddFor = people.filter((p) => p.can_see);

    async function remove(med: Medication) {
        if (!(await confirm(`Delete ${med.name}? Its reminders stop and the doses marked for it are removed.`))) return;
        setError(null);
        try {
            await deleteMedication(householdId, med.id);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <Stack gap="lg">
            <div className="med-toolbar">
                <p className="muted">
                    Each person's medicines are seen by them, the caregivers they choose, and whoever manages someone without a login.
                </p>
                {canAddFor.length > 0 && <MedicationDialog householdId={householdId} people={canAddFor} />}
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            {meds.length === 0 && <p className="muted">No medicines yet.</p>}
            {canAddFor
                .filter((p) => meds.some((m) => m.person_id === p.person_id))
                .map((person) => {
                    const theirs = caregivers.filter((c) => c.person_id === person.person_id).map((c) => nameOf(people, c.caregiver_id));
                    return (
                        <section key={person.person_id} className="med-person" aria-labelledby={`med-person-${person.person_id}`}>
                            <h2 id={`med-person-${person.person_id}`} className="med-day__who">
                                {person.display_name}
                            </h2>
                            <p className="muted med-person__care">
                                {theirs.length ? `Caregivers: ${theirs.join(', ')}` : 'No caregivers chosen'}
                            </p>
                            <ul className="med-list">
                                {meds
                                    .filter((m) => m.person_id === person.person_id)
                                    .map((med) => {
                                        const supply = supplyNote(med.supply, med.refill_at);
                                        return (
                                            <li key={med.id} className={med.active ? 'med-card' : 'med-card med-card--paused'}>
                                                <div className="med-card__body">
                                                    <strong>
                                                        {med.name}
                                                        {med.dose && <span className="med-card__dose"> · {med.dose}</span>}
                                                    </strong>
                                                    {!med.active && <span className="pill pill--warn">Paused</span>}
                                                    <span className="med-card__line">{describeSchedule(med.times, med.days)}</span>
                                                    {med.instructions && <span className="med-card__line">{med.instructions}</span>}
                                                    {med.ends_on && (
                                                        <span className="med-card__line">
                                                            Until {new Date(`${med.ends_on}T12:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}
                                                        </span>
                                                    )}
                                                    {supply && (
                                                        <span className={supply.low ? 'med-card__line med-card__line--low' : 'med-card__line'}>{supply.text}</span>
                                                    )}
                                                </div>
                                                <div className="med-card__actions">
                                                    <MedicationDialog householdId={householdId} people={canAddFor} item={med} />
                                                    <Button variant="ghost" size="sm" onClick={() => void remove(med)}>
                                                        Delete
                                                    </Button>
                                                </div>
                                            </li>
                                        );
                                    })}
                            </ul>
                        </section>
                    );
                })}
        </Stack>
    );
}

// ---------------------------------------------------------------------------
// Caregivers
// ---------------------------------------------------------------------------

function CareTab({ householdId, people, caregivers }: { householdId: string; people: MedPerson[]; caregivers: Caregiver[] }) {
    const choosable = people.filter((p) => p.can_choose_caregivers);
    return (
        <Stack gap="lg">
            <p className="muted">
                Caregivers see these medicines, can mark doses, and get the same reminders, including when a dose hasn't been marked an hour
                after it was due. Only people with a login can be caregivers.
            </p>
            {choosable.map((person) => (
                <CareCard
                    key={person.person_id}
                    householdId={householdId}
                    person={person}
                    people={people}
                    chosen={caregivers.filter((c) => c.person_id === person.person_id).map((c) => c.caregiver_id)}
                />
            ))}
        </Stack>
    );
}

function CareCard({ householdId, person, people, chosen }: { householdId: string; person: MedPerson; people: MedPerson[]; chosen: string[] }) {
    const [picked, setPicked] = useState<string[]>(chosen);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const options = people.filter((p) => p.has_login && p.person_id !== person.person_id);
    const changed = picked.length !== chosen.length || picked.some((id) => !chosen.includes(id));

    async function save() {
        setBusy(true);
        setError(null);
        setSaved(false);
        try {
            await setCaregivers(householdId, person.person_id, picked);
            setSaved(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card className="med-care">
            <fieldset className="med-fieldset">
                <legend className="med-day__who">{person.has_login ? `Caregivers for ${person.display_name}` : `Caregivers for ${person.display_name} (no login)`}</legend>
                {options.length === 0 && <p className="muted">Nobody else here has a login yet.</p>}
                {options.map((option) => (
                    <label key={option.person_id} className="med-check">
                        <input
                            type="checkbox"
                            checked={picked.includes(option.person_id)}
                            onChange={(e) =>
                                setPicked((all) => (e.target.checked ? [...all, option.person_id] : all.filter((id) => id !== option.person_id)))
                            }
                        />
                        {option.display_name}
                    </label>
                ))}
            </fieldset>
            {error && <Alert tone="error">{error}</Alert>}
            {saved && !changed && <p className="muted">Saved.</p>}
            {options.length > 0 && (
                <div>
                    <Button variant="secondary" size="sm" loading={busy} disabled={!changed} onClick={() => void save()}>
                        Save caregivers
                    </Button>
                </div>
            )}
        </Card>
    );
}
