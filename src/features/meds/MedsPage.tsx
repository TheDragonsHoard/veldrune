import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Caps, Row, RowList, Spinner, Tabs, useConfirm, type TabItem } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDay } from '../../lib/dates';
import { describeSchedule, doseState, formatMoment } from './medMath';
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
 *
 * Laid out as the ledger (Dec 6, 2026): one page per section, a ruled section per
 * person, and one ruled row per dose or medicine, with the hour in the figure
 * column where prices sit on the shopping pages.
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
        // A section of the Health page, not a page of its own: Health already
        // carries the h1, as it does above Goals, Food and Workouts.
        <section className="fitness-section" aria-labelledby="meds-title">
            <div className="fitness-head">
                <div>
                    <h2 id="meds-title" className="fitness-head__title">
                        Medicines
                    </h2>
                    <p className="muted">
                        What each person takes, who marks the doses, and who gets the reminders.
                    </p>
                </div>
            </div>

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
        </section>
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
            <p className="empty-line">
                No medicines yet. Add them on the Medicines tab, and Veldrune will remind whoever takes them,
                and their caregivers, when each dose is due.
            </p>
        );
    }

    // Grouped by person, in time order
    const groups = people
        .filter((p) => p.can_see)
        .map((p) => {
            const theirs = doses.filter((d) => byId.get(d.medication_id)?.person_id === p.person_id);
            const marked = theirs.filter((d) => d.status === 'taken' || d.status === 'skipped').length;
            return {
                person: p,
                doses: theirs,
                marked,
                asNeeded: asNeeded.filter((m) => m.person_id === p.person_id),
            };
        })
        .filter((g) => g.doses.length > 0 || g.asNeeded.length > 0);

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            {groups.length === 0 && <p className="empty-line">Nothing scheduled today.</p>}
            {groups.map((group) => (
                <section
                    key={group.person.person_id}
                    className="section"
                    aria-labelledby={`med-who-${group.person.person_id}`}
                >
                    <div className="section-head">
                        <h2 className="section-head__title" id={`med-who-${group.person.person_id}`}>
                            {group.person.display_name}
                        </h2>
                        <span className="section-head__figure">
                            {group.doses.length > 0 ? `${group.marked} of ${group.doses.length} marked` : 'As needed'}
                        </span>
                    </div>

                    {group.doses.length > 0 && (
                        <RowList label={`${group.person.display_name}'s doses`}>
                            {group.doses.map((dose) => (
                                <DoseRow
                                    key={`${dose.medication_id}-${dose.due_at}`}
                                    householdId={householdId}
                                    dose={dose}
                                    med={byId.get(dose.medication_id)!}
                                    people={people}
                                />
                            ))}
                        </RowList>
                    )}

                    {group.asNeeded.length > 0 && (
                        <div className="section">
                            <div className="section-head section-head--sub">
                                <h3 className="section-head__title">As needed</h3>
                            </div>
                            <RowList label="As needed">
                                {group.asNeeded.map((med) => (
                                    <AsNeededRow key={med.id} householdId={householdId} med={med} />
                                ))}
                            </RowList>
                        </div>
                    )}
                </section>
            ))}
        </>
    );
}

function DoseRow({
    householdId,
    dose,
    med,
    people,
}: {
    householdId: string;
    dose: DoseRow;
    med: Medication;
    people: MedPerson[];
}) {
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
    const marked =
        done && dose.logged_at
            ? `${state === 'taken' ? 'Taken' : 'Skipped'} at ${formatMoment(dose.logged_at)}, marked by ${nameOf(people, dose.logged_by)}`
            : null;

    return (
        <Row
            done={done}
            title={
                <>
                    {med.name}
                    {med.dose && <span className="muted"> · {med.dose}</span>}
                    {state === 'late' && (
                        <Caps as="span" className="pill pill--alert">
                            Late
                        </Caps>
                    )}
                    {state === 'due' && (
                        <Caps as="span" className="pill pill--warn">
                            Due
                        </Caps>
                    )}
                </>
            }
            meta={[med.instructions, marked, error].filter(Boolean).join(' · ') || undefined}
            figure={<time dateTime={dose.due_at}>{formatMoment(dose.due_at)}</time>}
            actions={
                done ? (
                    <Button
                        variant="ghost"
                        size="sm"
                        loading={busy}
                        onClick={() => void run(() => undoDose(householdId, med.id, dose.due_at))}
                    >
                        Undo
                    </Button>
                ) : (
                    <>
                        <Button
                            size="sm"
                            loading={busy}
                            onClick={() => void run(() => logDose(householdId, med.id, dose.due_at, 'taken'))}
                        >
                            Taken
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void run(() => logDose(householdId, med.id, dose.due_at, 'skipped'))}
                        >
                            Skip
                        </Button>
                    </>
                )
            }
        />
    );
}

function AsNeededRow({ householdId, med }: { householdId: string; med: Medication }) {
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
        <Row
            title={
                <>
                    {med.name}
                    {med.dose && <span className="muted"> · {med.dose}</span>}
                </>
            }
            meta={[med.instructions, error].filter(Boolean).join(' · ') || undefined}
            figure="As needed"
            actions={
                <Button variant="secondary" size="sm" loading={busy} onClick={() => void took()}>
                    Took one now
                </Button>
            }
        />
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
        <>
            <div className="section">
                <p className="section__note">
                    Each person's medicines are seen by them, the caregivers they choose, and whoever manages
                    someone without a login.
                </p>
                {canAddFor.length > 0 && (
                    <div className="section__actions">
                        <MedicationDialog householdId={householdId} people={canAddFor} />
                    </div>
                )}
            </div>

            {error && <Alert tone="error">{error}</Alert>}
            {meds.length === 0 && <p className="empty-line">No medicines yet.</p>}

            {people
                .filter((p) => meds.some((m) => m.person_id === p.person_id))
                .map((person) => {
                    const theirs = caregivers
                        .filter((c) => c.person_id === person.person_id)
                        .map((c) => nameOf(people, c.caregiver_id));
                    const rows = meds.filter((m) => m.person_id === person.person_id);
                    return (
                        <section
                            key={person.person_id}
                            className="section"
                            aria-labelledby={`med-list-${person.person_id}`}
                        >
                            <div className="section-head">
                                <h2 className="section-head__title" id={`med-list-${person.person_id}`}>
                                    {person.display_name}
                                </h2>
                                <span className="section-head__figure">
                                    {rows.length} {rows.length === 1 ? 'medicine' : 'medicines'}
                                </span>
                            </div>
                            <p className="section__note">
                                {theirs.length ? `Caregivers: ${theirs.join(', ')}` : 'No caregivers chosen'}
                            </p>
                            <RowList label={`${person.display_name}'s medicines`}>
                                {rows.map((med) => (
                                    <Row
                                        key={med.id}
                                        done={!med.active}
                                        title={
                                            <>
                                                {med.name}
                                                {med.dose && <span className="muted"> · {med.dose}</span>}
                                                {!med.active && (
                                                    <Caps as="span" className="pill pill--warn">
                                                        Paused
                                                    </Caps>
                                                )}
                                                {med.active &&
                                                    med.refill_at !== null &&
                                                    med.supply !== null &&
                                                    med.supply <= med.refill_at && (
                                                        <Caps as="span" className="pill pill--warn">
                                                            Time to refill
                                                        </Caps>
                                                    )}
                                            </>
                                        }
                                        meta={
                                            [
                                                describeSchedule(med.times, med.days),
                                                med.instructions,
                                                med.ends_on && `Until ${formatMonthDay(med.ends_on)}`,
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')
                                        }
                                        figure={med.supply !== null ? `${med.supply} left` : undefined}
                                        actions={
                                            <>
                                                <MedicationDialog
                                                    householdId={householdId}
                                                    people={canAddFor}
                                                    item={med}
                                                />
                                                <Button variant="ghost" size="sm" onClick={() => void remove(med)}>
                                                    Delete
                                                </Button>
                                            </>
                                        }
                                    />
                                ))}
                            </RowList>
                        </section>
                    );
                })}
        </>
    );
}

// ---------------------------------------------------------------------------
// Caregivers
// ---------------------------------------------------------------------------

function CareTab({
    householdId,
    people,
    caregivers,
}: {
    householdId: string;
    people: MedPerson[];
    caregivers: Caregiver[];
}) {
    const choosable = people.filter((p) => p.can_choose_caregivers);
    return (
        <>
            <p className="section__note">
                Caregivers see these medicines, can mark doses, and get the same reminders, including when a dose
                hasn't been marked an hour after it was due. Only people with a login can be caregivers.
            </p>
            {choosable.map((person) => (
                <CareSection
                    key={person.person_id}
                    householdId={householdId}
                    person={person}
                    people={people}
                    chosen={caregivers
                        .filter((c) => c.person_id === person.person_id)
                        .map((c) => c.caregiver_id)}
                />
            ))}
        </>
    );
}

function CareSection({
    householdId,
    person,
    people,
    chosen,
}: {
    householdId: string;
    person: MedPerson;
    people: MedPerson[];
    chosen: string[];
}) {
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
        <section className="section" aria-labelledby={`med-care-${person.person_id}`}>
            <div className="section-head">
                <h2 className="section-head__title" id={`med-care-${person.person_id}`}>
                    Caregivers for {person.display_name}
                </h2>
                {picked.length > 0 && (
                    <span className="section-head__figure">{picked.length} chosen</span>
                )}
            </div>
            {!person.has_login && (
                <p className="section__note">
                    {person.display_name} has no login, so whoever manages members chooses their caregivers.
                </p>
            )}

            {options.length === 0 ? (
                <p className="empty-line">Nobody else here has a login yet.</p>
            ) : (
                <RowList label={`Caregivers for ${person.display_name}`}>
                    {options.map((option) => {
                        const inputId = `care-${person.person_id}-${option.person_id}`;
                        return (
                            <Row
                                key={option.person_id}
                                leading={
                                    <input
                                        id={inputId}
                                        type="checkbox"
                                        checked={picked.includes(option.person_id)}
                                        onChange={(e) =>
                                            setPicked((all) =>
                                                e.target.checked
                                                    ? [...all, option.person_id]
                                                    : all.filter((id) => id !== option.person_id),
                                            )
                                        }
                                    />
                                }
                                title={<label htmlFor={inputId}>{option.display_name}</label>}
                            />
                        );
                    })}
                </RowList>
            )}

            {error && <Alert tone="error">{error}</Alert>}
            {saved && !changed && <p className="empty-line">Saved.</p>}
            {options.length > 0 && (
                <div className="section__actions">
                    <Button variant="secondary" size="sm" loading={busy} disabled={!changed} onClick={() => void save()}>
                        Save caregivers
                    </Button>
                </div>
            )}
        </section>
    );
}
