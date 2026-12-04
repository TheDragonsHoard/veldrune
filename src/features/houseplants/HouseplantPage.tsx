import * as Dialog from '@radix-ui/react-dialog';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeftIcon } from '../../components/icons';
import { Alert, Button, Card, FormField, Input, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { HouseholdShell } from '../households/HouseholdShell';
import { useHouseholdPets } from '../garden/gardenApi';
import { botanicalName, rankLabel } from '../garden/taxonomy/plantTaxa';
import { TaxonLadder } from '../garden/taxonomy/TaxonLadder';
import { CareGuideCard } from './CareGuideCard';
import { PlantPhotos } from './PlantPhotos';
import { PlantWeatherTips } from './PlantWeatherTips';
import { removePlantFiles, usePlantPhotoLinks } from './plantPhotosApi';
import {
    addPlantNote,
    deleteHouseplant,
    deleteRoutine,
    logCare,
    saveRoutine,
    undoCare,
    updateHouseplant,
    useHouseplants,
    usePlantPeople,
    type Houseplant,
    type PlantPhoto,
} from './houseplantApi';
import { careGuide, guideFor, LIGHT_LABELS, type CareKind, type Light } from './houseplantCare';
import { CARE_KINDS, CARE_LABELS, careLabel, describeEveryDays, dueText, plantName, type CareRoutine } from './houseplantMath';

function localDay(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function longDate(day: string): string {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function HouseplantPage() {
    return <HouseholdShell>{(household) => <PlantPage householdId={household.id} />}</HouseholdShell>;
}

/**
 * One houseplant (/h/:id/plants/:plantId): what exactly it is, its
 * care routines with Done and the history, the care guide, and its details.
 */
function PlantPage({ householdId }: { householdId: string }) {
    const { plantId = '' } = useParams();
    const { plants, care, log, photos: allPhotos, loading, error } = useHouseplants(householdId);
    const pets = useHouseholdPets(householdId);
    const plant = plants.find((p) => p.id === plantId);
    const photos = useMemo(() => allPhotos.filter((p) => p.plant_id === plantId), [allPhotos, plantId]);
    const links = usePlantPhotoLinks(photos.map((p) => p.storage_path));

    const back = (
        <Link to={`/h/${householdId}/plants`} className="link garden-back">
            <ChevronLeftIcon /> Houseplants
        </Link>
    );

    if (loading && !plant) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (!plant) {
        return (
            <Stack gap="md">
                {back}
                <Alert tone="error">{error ?? "That houseplant isn't here. It may have been deleted."}</Alert>
            </Stack>
        );
    }

    const guide = careGuide(plant.care_key) ?? guideFor(plant.classification);
    const routines = care.filter((c) => c.plant_id === plant.id).sort((a, b) => a.next_due.localeCompare(b.next_due));
    const history = log.filter((l) => l.plant_id === plant.id);

    return (
        <Stack gap="lg">
            {back}
            <PlantHeader householdId={householdId} plant={plant} photos={photos} links={links} />
            <PlantPhotos householdId={householdId} plant={plant} photos={photos} links={links} />
            <div className="crop-grid">
                <RoutinesCard householdId={householdId} plant={plant} routines={routines} />
                {plant.status === 'growing' && (
                    <Card elevated className="crop-card">
                        <PlantWeatherTips householdId={householdId} plantId={plant.id} />
                    </Card>
                )}
                <ClassificationCard householdId={householdId} plant={plant} />
                <HistoryCard householdId={householdId} plant={plant} history={history} routines={routines} />
                {guide ? (
                    <CareGuideCard guide={guide} pets={pets} />
                ) : (
                    <Card elevated className="crop-card">
                        <Stack gap="sm">
                            <h3>Care guide</h3>
                            <p className="muted">Veldrune's care guide doesn't cover this plant yet. Its routines can still be set to suit it.</p>
                        </Stack>
                    </Card>
                )}
            </div>
        </Stack>
    );
}

function PlantHeader({ householdId, plant, photos, links }: { householdId: string; plant: Houseplant; photos: PlantPhoto[]; links: Map<string, string> }) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const written = botanicalName(plant.scientific_name, plant.rank ?? '');
    // The household's own cover photo, else the library's
    const cover = photos.find((p) => p.id === plant.cover_photo_id);
    const coverUrl = cover ? links.get(cover.storage_path) : undefined;

    async function setGone(gone: boolean) {
        if (gone && !(await confirm(`Mark ${plantName(plant)} as gone? Its routines stop reminding anyone; its history is kept.`))) return;
        setBusy(true);
        setError(null);
        try {
            await updateHouseplant(householdId, plant.id, { status: gone ? 'gone' : 'growing' });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        if (!(await confirm(`Delete ${plantName(plant)}? Its routines, history and photos go too.`))) return;
        setBusy(true);
        try {
            const paths = photos.map((p) => p.storage_path);
            await deleteHouseplant(householdId, plant.id);
            await removePlantFiles(paths);
            navigate(`/h/${householdId}/plants`, { replace: true });
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Card elevated>
            <div className="plant-head">
                {cover ? (
                    <figure className="plant-head__photo">
                        {coverUrl ? <img src={coverUrl} alt="" /> : <span className="plant-head__placeholder" aria-hidden="true" />}
                        <figcaption>Our photo, {longDate(cover.taken_on)}</figcaption>
                    </figure>
                ) : (
                    plant.photo_url && (
                        <figure className="plant-head__photo">
                            <img src={plant.photo_url} alt="" />
                            {plant.photo_credit && <figcaption>{plant.photo_credit}</figcaption>}
                        </figure>
                    )
                )}
                <Stack gap="sm">
                    <p className="eyebrow">
                        Houseplant{plant.status === 'gone' ? ' · no longer with us' : ''}
                        {plant.rank ? ` · ${rankLabel(plant.rank)}` : ''}
                    </p>
                    <h2 className="crop-title">{plantName(plant)}</h2>
                    <p className="crop-botanical">
                        <i>{written}</i>
                        {plant.cultivar ? ` '${plant.cultivar}'` : ''}
                        {plant.authorship ? <span className="muted"> {plant.authorship}</span> : null}
                    </p>
                    {plant.common_name && plant.nickname && <p className="muted">{plant.common_name}</p>}
                    <dl className="plant-facts">
                        {plant.room && (
                            <div>
                                <dt>Room</dt>
                                <dd>{plant.room}</dd>
                            </div>
                        )}
                        {plant.light_spot && (
                            <div>
                                <dt>Light</dt>
                                <dd>{LIGHT_LABELS[plant.light_spot]}</dd>
                            </div>
                        )}
                        {plant.pot && (
                            <div>
                                <dt>Pot</dt>
                                <dd>{plant.pot}</dd>
                            </div>
                        )}
                        {plant.acquired_on && (
                            <div>
                                <dt>Since</dt>
                                <dd>{longDate(plant.acquired_on)}</dd>
                            </div>
                        )}
                    </dl>
                    {plant.notes && <p className="plant-notes">{plant.notes}</p>}
                    <div className="row">
                        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                            Edit details
                        </Button>
                        <Button variant="ghost" size="sm" loading={busy} onClick={() => void setGone(plant.status !== 'gone')}>
                            {plant.status === 'gone' ? 'We have it again' : 'Mark as gone'}
                        </Button>
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void remove()}>
                            Delete
                        </Button>
                    </div>
                    {error && <Alert tone="error">{error}</Alert>}
                </Stack>
            </div>
            <DetailsDialog householdId={householdId} plant={plant} open={editing} onOpenChange={setEditing} />
        </Card>
    );
}

function DetailsDialog({ householdId, plant, open, onOpenChange }: { householdId: string; plant: Houseplant; open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog">
                    <Dialog.Title className="dialog__title">Edit {plantName(plant)}</Dialog.Title>
                    <Dialog.Description className="dialog__description">Where it lives and what you call it.</Dialog.Description>
                    {open && <DetailsForm householdId={householdId} plant={plant} onDone={() => onOpenChange(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function DetailsForm({ householdId, plant, onDone }: { householdId: string; plant: Houseplant; onDone: () => void }) {
    const [nickname, setNickname] = useState(plant.nickname ?? '');
    const [cultivar, setCultivar] = useState(plant.cultivar ?? '');
    const [room, setRoom] = useState(plant.room ?? '');
    const [light, setLight] = useState<Light | ''>(plant.light_spot ?? '');
    const [pot, setPot] = useState(plant.pot ?? '');
    const [acquired, setAcquired] = useState(plant.acquired_on ?? '');
    const [notes, setNotes] = useState(plant.notes ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const blank = (s: string) => (s.trim() ? s.trim() : null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await updateHouseplant(householdId, plant.id, {
                nickname: blank(nickname),
                cultivar: blank(cultivar),
                room: blank(room),
                light_spot: light || null,
                pot: blank(pot),
                acquired_on: acquired || null,
                notes: blank(notes),
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(e) => void submit(e)}>
            <Stack gap="md">
                <div className="chore-form__grid">
                    <FormField label="Nickname" htmlFor="editNick" hint="Optional">
                        <Input id="editNick" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={80} />
                    </FormField>
                    <FormField label="Cultivar or trade name" htmlFor="editCultivar" hint="Optional">
                        <Input id="editCultivar" value={cultivar} onChange={(e) => setCultivar(e.target.value)} maxLength={120} />
                    </FormField>
                    <FormField label="Room" htmlFor="editRoom">
                        <Input id="editRoom" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={60} />
                    </FormField>
                    <FormField label="Light where it sits" htmlFor="editLight">
                        <select id="editLight" className="input" value={light} onChange={(e) => setLight(e.target.value as Light | '')}>
                            <option value="">Not set</option>
                            {(Object.keys(LIGHT_LABELS) as Light[]).map((l) => (
                                <option key={l} value={l}>
                                    {LIGHT_LABELS[l]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Pot" htmlFor="editPot" hint="Optional">
                        <Input id="editPot" value={pot} onChange={(e) => setPot(e.target.value)} maxLength={80} />
                    </FormField>
                    <FormField label="Since" htmlFor="editSince" hint="Optional">
                        <Input id="editSince" type="date" max={localDay()} value={acquired} onChange={(e) => setAcquired(e.target.value)} />
                    </FormField>
                </div>
                <FormField label="Notes" htmlFor="editNotes">
                    <textarea id="editNotes" className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
                </FormField>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}

// ---------- Routines ----------

function RoutinesCard({ householdId, plant, routines }: { householdId: string; plant: Houseplant; routines: CareRoutine[] }) {
    const confirm = useConfirm();
    const people = usePlantPeople(householdId);
    const names = useMemo(() => new Map(people.map((p) => [p.person_id, p.display_name])), [people]);
    const [editing, setEditing] = useState<CareRoutine | 'new' | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const today = localDay();
    const returnFocus = useRef<HTMLElement | null>(null);

    async function done(r: CareRoutine) {
        setBusy(r.id);
        setError(null);
        try {
            await logCare(householdId, r.id, null, null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function remove(r: CareRoutine) {
        if (!(await confirm(`Remove ${careLabel(r).toLowerCase()} from ${plantName(plant)}'s routines? Its past entries stay in the history.`))) return;
        setBusy(r.id);
        try {
            await deleteRoutine(householdId, r.id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    function openEditor(r: CareRoutine | 'new', from: HTMLElement) {
        returnFocus.current = from;
        setEditing(r);
    }

    return (
        <Card elevated className="crop-card">
            <Stack gap="sm">
                <div className="today-section__head">
                    <h3>Care routines</h3>
                    <Button size="sm" variant="secondary" onClick={(e) => openEditor('new', e.currentTarget)}>
                        Add a routine
                    </Button>
                </div>
                {routines.length === 0 ? (
                    <p className="muted">No routines yet.</p>
                ) : (
                    <ul className="list-reset care-list">
                        {routines.map((r) => (
                            <li key={r.id} className="care-item">
                                <span className="care-item__text">
                                    <strong className={r.active ? undefined : 'muted'}>{careLabel(r)}</strong>
                                    <span className="care-item__meta">
                                        {describeEveryDays(r.every_days)}
                                        {r.winter_slower ? ', slower in winter' : ''}
                                        {' · '}
                                        {r.active && plant.status === 'growing' ? dueText(r.next_due, today) : 'Paused'}
                                        {r.assigned_to ? ` · ${names.get(r.assigned_to) ?? 'Someone'}` : ''}
                                    </span>
                                </span>
                                <span className="care-item__actions">
                                    {r.active && plant.status === 'growing' && (
                                        <Button size="sm" variant="secondary" loading={busy === r.id} disabled={Boolean(busy)} onClick={() => void done(r)} aria-label={`${careLabel(r)}: done`}>
                                            Done
                                        </Button>
                                    )}
                                    <Button size="sm" variant="ghost" onClick={(e) => openEditor(r, e.currentTarget)} aria-label={`Edit ${careLabel(r).toLowerCase()}`}>
                                        Edit
                                    </Button>
                                    <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => void remove(r)} aria-label={`Remove ${careLabel(r).toLowerCase()}`}>
                                        Remove
                                    </Button>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {error && <Alert tone="error">{error}</Alert>}
            </Stack>
            <Dialog.Root open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
                <Dialog.Portal>
                    <Dialog.Overlay className="dialog-overlay" />
                    <Dialog.Content
                        className="dialog"
                        onCloseAutoFocus={(e) => {
                            e.preventDefault();
                            returnFocus.current?.focus();
                        }}
                    >
                        <Dialog.Title className="dialog__title">{editing === 'new' ? 'Add a routine' : 'Edit the routine'}</Dialog.Title>
                        <Dialog.Description className="dialog__description">How often {plantName(plant)} needs it, and who does it.</Dialog.Description>
                        {editing !== null && (
                            <RoutineForm
                                householdId={householdId}
                                plantId={plant.id}
                                routine={editing === 'new' ? null : editing}
                                people={people}
                                onDone={() => setEditing(null)}
                            />
                        )}
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog.Root>
        </Card>
    );
}

function RoutineForm({
    householdId,
    plantId,
    routine,
    people,
    onDone,
}: {
    householdId: string;
    plantId: string;
    routine: CareRoutine | null;
    people: { person_id: string; display_name: string }[];
    onDone: () => void;
}) {
    const [kind, setKind] = useState<CareKind>(routine?.kind ?? 'water');
    const [label, setLabel] = useState(routine?.label ?? '');
    const [every, setEvery] = useState(String(routine?.every_days ?? 7));
    const [winter, setWinter] = useState(routine?.winter_slower ?? false);
    const [nextDue, setNextDue] = useState(routine?.next_due ?? localDay());
    const [who, setWho] = useState(routine?.assigned_to ?? '');
    const [active, setActive] = useState(routine?.active ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const everyDays = Number.parseInt(every, 10);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!Number.isFinite(everyDays) || everyDays < 1 || everyDays > 1095) {
            setError('Every how many days? Between 1 and 1095.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await saveRoutine(householdId, plantId, routine?.id ?? null, {
                kind,
                label: kind === 'other' ? label : null,
                everyDays,
                winterSlower: winter,
                nextDue,
                assignedTo: who || null,
                active,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(e) => void submit(e)}>
            <Stack gap="md">
                <div className="chore-form__grid">
                    <FormField label="What" htmlFor="routineKind">
                        <select id="routineKind" className="input" value={kind} onChange={(e) => setKind(e.target.value as CareKind)}>
                            {CARE_KINDS.map((k) => (
                                <option key={k} value={k}>
                                    {CARE_LABELS[k]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    {kind === 'other' && (
                        <FormField label="Called" htmlFor="routineLabel">
                            <Input id="routineLabel" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} required />
                        </FormField>
                    )}
                    <FormField label="Every how many days" htmlFor="routineEvery" hint={Number.isFinite(everyDays) && everyDays > 0 ? describeEveryDays(everyDays) : undefined}>
                        <Input id="routineEvery" type="number" min={1} max={1095} inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} required />
                    </FormField>
                    <FormField label="Next due" htmlFor="routineNext">
                        <Input id="routineNext" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} required />
                    </FormField>
                    <FormField label="Who does it" htmlFor="routineWho" hint="They get a reminder on the day">
                        <select id="routineWho" className="input" value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="">Anyone (no reminders)</option>
                            {people.map((p) => (
                                <option key={p.person_id} value={p.person_id}>
                                    {p.display_name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>
                <label className="med-check">
                    <input type="checkbox" checked={winter} onChange={(e) => setWinter(e.target.checked)} />
                    Half as often again from November to February, while it rests
                </label>
                <label className="med-check">
                    <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
                    Paused
                </label>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}

// ---------- History ----------

function HistoryCard({
    householdId,
    plant,
    history,
    routines,
}: {
    householdId: string;
    plant: Houseplant;
    history: ReturnType<typeof useHouseplants>['log'];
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
        <Card elevated className="crop-card">
            <Stack gap="sm">
                <h3>History</h3>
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
                                    <strong>{labelFor(entry)}</strong> <span className="muted">{longDate(entry.done_on)}</span>
                                    <span className="care-item__meta">
                                        {[entry.done_by ? names.get(entry.done_by) ?? 'Former member' : null, entry.note].filter(Boolean).join(' · ')}
                                    </span>
                                </span>
                                {(entry.care_id === null || latest.has(entry.id)) && (
                                    <Button size="sm" variant="ghost" loading={busy === entry.id} disabled={Boolean(busy)} onClick={() => void undo(entry.id)} aria-label={`Undo ${labelFor(entry).toLowerCase()} on ${longDate(entry.done_on)}`}>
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
        </Card>
    );
}

// ---------- What it is ----------

function ClassificationCard({ householdId, plant }: { householdId: string; plant: Houseplant }) {
    const written = botanicalName(plant.scientific_name, plant.rank ?? '');
    return (
        <Card elevated className="crop-card">
            <Stack gap="sm">
                <h3>Classification</h3>
                {plant.classification.length > 0 ? (
                    <TaxonLadder classification={plant.classification} name={written} inatId={plant.inat_id} authorship={plant.authorship} gbifKey={plant.gbif_key} />
                ) : (
                    <p className="muted">Added by name only, so its classification isn't recorded.</p>
                )}
                <Link
                    to={`/h/${householdId}/plants/library/${plant.inat_id ?? encodeURIComponent(plant.scientific_name)}`}
                    className="link"
                >
                    More about <i>{written}</i> in the library
                </Link>
            </Stack>
        </Card>
    );
}
