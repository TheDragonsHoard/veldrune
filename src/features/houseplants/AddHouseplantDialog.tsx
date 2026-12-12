import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Select, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { botanicalName, fullClassification, type Taxon } from '../garden/taxonomy/plantTaxa';
import { useGbifName, useTaxon } from '../garden/taxonomy/plantTaxaApi';
import { TaxonLadder } from '../garden/taxonomy/TaxonLadder';
import { TaxonSearch } from '../garden/taxonomy/TaxonSearch';
import { addHouseplant, usePlantPeople } from './houseplantApi';
import { guideFor, LIGHT_LABELS, startingRoutines, type Light, type RoutineDraft } from './houseplantCare';
import { addDays, CARE_LABELS, describeEveryDays } from './houseplantMath';
import { localDay } from '../../lib/dates';

interface Props {
    householdId: string;
    /** Start from this iNaturalist taxon (a library page's Add button). */
    taxonId?: number;
    triggerLabel?: string;
    onAdded: (name: string, id: string) => void;
}

/** Adding a houseplant: find exactly what it is, then where it lives and how it's looked after. */
export function AddHouseplantDialog({ householdId, taxonId, triggerLabel = 'Add a houseplant', onAdded }: Props) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button>{triggerLabel}</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Add a houseplant</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Find it as exactly as you can, down to the species, subspecies or variety. Names come from iNaturalist and GBIF.
                    </Dialog.Description>
                    {open && (
                        <AddFlow
                            householdId={householdId}
                            startId={taxonId ?? null}
                            onDone={(name, id) => {
                                setOpen(false);
                                onAdded(name, id);
                            }}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function AddFlow({ householdId, startId, onDone }: { householdId: string; startId: number | null; onDone: (name: string, id: string) => void }) {
    const [pickedId, setPickedId] = useState<number | null>(startId);
    const [manual, setManual] = useState(false);
    if (pickedId) return <PlantForm householdId={householdId} taxonId={pickedId} onBack={startId ? null : () => setPickedId(null)} onDone={onDone} />;
    if (manual) return <PlantForm householdId={householdId} taxonId={null} onBack={() => setManual(false)} onDone={onDone} />;
    return (
        <Stack gap="md">
            <TaxonSearch
                id="plantSearch"
                label="What is it?"
                action={(t: Taxon) => (
                    <Button size="sm" variant="secondary" onClick={() => setPickedId(t.inatId)} aria-label={`Choose ${t.name}`}>
                        Choose
                    </Button>
                )}
            />
            <p className="muted">
                Not sure?{' '}
                <Button variant="ghost" size="sm" onClick={() => setManual(true)}>
                    Add it by name only
                </Button>
            </p>
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="ghost">Cancel</Button>
                </Dialog.Close>
            </div>
        </Stack>
    );
}

interface Draft extends RoutineDraft {
    on: boolean;
    firstDue: string;
}

function PlantForm({
    householdId,
    taxonId,
    onBack,
    onDone,
}: {
    householdId: string;
    taxonId: number | null;
    onBack: (() => void) | null;
    onDone: (name: string, id: string) => void;
}) {
    const taxon = useTaxon(taxonId);
    if (taxonId && taxon.loading && !taxon.data) return <Spinner />;
    if (taxonId && !taxon.data) return <Alert tone="error">{taxon.error ?? "iNaturalist didn't return that plant."}</Alert>;
    return <PlantDetails key={taxonId ?? 'manual'} householdId={householdId} taxon={taxon.data ?? null} onBack={onBack} onDone={onDone} />;
}

function PlantDetails({
    householdId,
    taxon,
    onBack,
    onDone,
}: {
    householdId: string;
    taxon: Taxon | null;
    onBack: (() => void) | null;
    onDone: (name: string, id: string) => void;
}) {
    const today = localDay();
    const people = usePlantPeople(householdId);
    const classification = taxon ? fullClassification(taxon) : [];
    const written = taxon ? botanicalName(taxon.name, taxon.rank) : '';
    const gbif = useGbifName(taxon ? written : null);
    const [manualName, setManualName] = useState('');
    const [manualError, setManualError] = useState<string | null>(null);
    const guide = guideFor(classification.length ? classification : [{ rank: 'genus', name: manualName.trim().split(/\s+/)[0] ?? '' }]);
    const [nickname, setNickname] = useState('');
    const [cultivar, setCultivar] = useState('');
    const [room, setRoom] = useState('');
    const [light, setLight] = useState<Light | ''>('');
    const [pot, setPot] = useState('');
    const [acquired, setAcquired] = useState('');
    const [notes, setNotes] = useState('');
    const [who, setWho] = useState('');
    const [drafts, setDrafts] = useState<Draft[]>(() =>
        startingRoutines(guide).map((r) => ({
            ...r,
            on: r.kind !== 'repot',
            firstDue: r.kind === 'water' || r.kind === 'mist' ? today : addDays(today, Math.min(r.everyDays, 60)),
        })),
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function change(i: number, patch: Partial<Draft>) {
        setDrafts((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        const name = taxon ? written : manualName.trim();
        if (!name) return setManualError('What is it called? A common name is fine.');
        setManualError(null);
        setBusy(true);
        setError(null);
        try {
            const id = await addHouseplant(
                householdId,
                {
                    nickname,
                    scientificName: name,
                    authorship: gbif.data?.authorship ?? null,
                    rank: taxon?.rank ?? null,
                    commonName: taxon?.commonName ?? null,
                    cultivar,
                    inatId: taxon?.inatId ?? null,
                    gbifKey: gbif.data?.key ?? null,
                    classification,
                    careKey: guide?.key ?? null,
                    room,
                    lightSpot: light || null,
                    pot,
                    acquiredOn: acquired || null,
                    photoUrl: taxon?.photo?.url ?? null,
                    photoCredit: taxon?.photo?.credit ?? null,
                    notes,
                },
                drafts.filter((d) => d.on && d.everyDays > 0).map((d) => ({ ...d, assignedTo: who || null })),
            );
            onDone(nickname.trim() || taxon?.commonName || name, id);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(e) => void submit(e)}>
            <Stack gap="md">
                {taxon ? (
                    <div className="plant-picked">
                        {taxon.photo && (
                            <figure className="plant-picked__photo">
                                <img src={taxon.photo.url} alt="" />
                                <figcaption>{taxon.photo.credit}</figcaption>
                            </figure>
                        )}
                        <div>
                            <p className="plant-picked__name">
                                <i>{written}</i> {gbif.data?.authorship && <span className="muted">{gbif.data.authorship}</span>}
                            </p>
                            {taxon.commonName && <p className="muted">{taxon.commonName}</p>}
                            <details className="plant-picked__ladder">
                                <summary>Full classification</summary>
                                <TaxonLadder classification={classification} name={written} inatId={taxon.inatId} authorship={gbif.data?.authorship ?? null} gbifKey={gbif.data?.key ?? null} />
                            </details>
                        </div>
                    </div>
                ) : (
                    <FormField
                        label="What is it called?"
                        htmlFor="plantManual"
                        hint="A botanical or common name; you can identify it exactly later"
                        error={manualError ?? undefined}
                    >
                        <Input
                            id="plantManual"
                            value={manualName}
                            onChange={(e) => {
                                setManualName(e.target.value);
                                setManualError(null);
                            }}
                            maxLength={200}
                            required
                        />
                    </FormField>
                )}

                <p className="muted">{guide ? `Care from the guide for ${guide.name.toLowerCase()}.` : 'Not in the care guide yet, so these are general starting routines; adjust them to suit.'}</p>

                <div className="chore-form__grid">
                    <FormField label="Nickname" htmlFor="plantNick" hint="Optional">
                        <Input id="plantNick" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={80} />
                    </FormField>
                    <FormField label="Cultivar or trade name" htmlFor="plantCultivar" hint="Optional, like 'Thai Constellation'">
                        <Input id="plantCultivar" value={cultivar} onChange={(e) => setCultivar(e.target.value)} maxLength={120} />
                    </FormField>
                    <FormField label="Room" htmlFor="plantRoom">
                        <Input id="plantRoom" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={60} placeholder="Living room" />
                    </FormField>
                    <FormField label="Light where it sits" htmlFor="plantLight" hint={guide ? `It likes ${LIGHT_LABELS[guide.light].toLowerCase()}` : undefined}>
                        <Select id="plantLight" value={light} onChange={(e) => setLight(e.target.value as Light | '')}>
                            <option value="">Not sure</option>
                            {Object.entries(LIGHT_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>
                                    {v}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="Pot" htmlFor="plantPot" hint="Optional, like '6 in terracotta'">
                        <Input id="plantPot" value={pot} onChange={(e) => setPot(e.target.value)} maxLength={120} />
                    </FormField>
                    <FormField label="Since" htmlFor="plantSince" hint="Optional">
                        <Input id="plantSince" type="date" max={today} value={acquired} onChange={(e) => setAcquired(e.target.value)} />
                    </FormField>
                </div>

                <fieldset className="med-fieldset">
                    <legend>Care routines</legend>
                    <ul className="list-reset plant-drafts">
                        {drafts.map((d, i) => (
                            <li key={d.kind} className="plant-draft">
                                <label className="med-check">
                                    <input type="checkbox" checked={d.on} onChange={(e) => change(i, { on: e.target.checked })} />
                                    {CARE_LABELS[d.kind]}
                                </label>
                                <span className="plant-draft__fields">
                                    <label className="plant-draft__field">
                                        Every
                                        <Input
                                            type="number"
                                            min={1}
                                            max={1095}
                                            inputMode="numeric"
                                            aria-label={`${CARE_LABELS[d.kind]}: days between`}
                                            value={d.everyDays}
                                            onChange={(e) => change(i, { everyDays: Number(e.target.value) })}
                                            disabled={!d.on}
                                        />
                                        days
                                    </label>
                                    <label className="plant-draft__field">
                                        First
                                        <Input type="date" aria-label={`${CARE_LABELS[d.kind]}: first due`} value={d.firstDue} onChange={(e) => change(i, { firstDue: e.target.value })} disabled={!d.on} />
                                    </label>
                                </span>
                                <span className="muted plant-draft__hint">
                                    {describeEveryDays(d.everyDays || 1)}
                                    {d.winterSlower ? ', slower in winter' : ''}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <FormField label="Who looks after it" htmlFor="plantWho" hint="They get a reminder on the days it needs them">
                        <Select id="plantWho" value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="">Anyone (no reminders)</option>
                            {people.map((p) => (
                                <option key={p.person_id} value={p.person_id}>
                                    {p.display_name}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                </fieldset>

                <FormField label="Notes" htmlFor="plantNotes">
                    <textarea id="plantNotes" className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
                </FormField>

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    {onBack ? (
                        <Button variant="ghost" onClick={onBack}>
                            Back
                        </Button>
                    ) : (
                        <Dialog.Close asChild>
                            <Button variant="ghost">Cancel</Button>
                        </Dialog.Close>
                    )}
                    <Button type="submit" loading={busy}>
                        Add it
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
