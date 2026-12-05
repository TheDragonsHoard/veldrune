import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Card, DialogCloseButton, FormField, Input, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import {
    addCrop,
    addPlanting,
    deleteBed,
    deletePlanting,
    refreshGarden,
    removeCrop,
    saveBed,
    setPlantingStatus,
    type GardenBed,
    type GardenData,
    type Planting,
} from './gardenApi';
import { dateRange, localToday, shortDate } from './gardenText';
import { CROPS, cropByKey, expectedHarvest, type Crop, type PlantingMethod } from './guide';
import { useVarieties } from './library/varieties';

const METHOD_LABELS: Record<PlantingMethod, string> = {
    seeded_indoors: 'Seeds started indoors',
    direct_sown: 'Sown outside',
    transplanted: 'Transplanted or planted',
};

/** The ways a crop can go in, from the guide. */
function methodsFor(crop: Crop): PlantingMethod[] {
    const methods: PlantingMethod[] = [];
    if (crop.indoor) methods.push('seeded_indoors');
    if (crop.transplant || crop.plant) methods.push('transplanted');
    if (crop.sow || crop.fall) methods.push('direct_sown');
    return methods.length ? methods : ['direct_sown'];
}

interface GardenTrackerProps {
    householdId: string;
    data: GardenData;
}

/** "Our garden": the crops you grow, your beds, and what's planted where. */
export function GardenTracker({ householdId, data }: GardenTrackerProps) {
    const [error, setError] = useState<string | null>(null);

    async function run(action: () => Promise<unknown>) {
        setError(null);
        try {
            await action();
            await refreshGarden(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    const unbedded = data.plantings.filter((p) => !p.bed_id || !data.beds.some((b) => b.id === p.bed_id));

    return (
        <Stack gap="lg">
            {error && <Alert tone="error">{error}</Alert>}

            <Card elevated>
                <Stack gap="sm">
                    <h3>Crops we grow</h3>
                    <p className="muted">These decide the jobs on This month and the garden reminders. Tap to add or remove.</p>
                    <ul className="list-reset garden-crops" aria-label="Crops">
                        {CROPS.map((crop) => {
                            const ours = data.crops.includes(crop.key);
                            return (
                                <li key={crop.key}>
                                    <button
                                        type="button"
                                        className={cn('garden-crop', ours && 'garden-crop--ours')}
                                        aria-pressed={ours}
                                        onClick={() => void run(() => (ours ? removeCrop(householdId, crop.key) : addCrop(householdId, crop.key)))}
                                    >
                                        {crop.name}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </Stack>
            </Card>

            <div className="garden-card-head">
                <h3 className="deals-section__title">Beds and plantings</h3>
                <PlantingDialog householdId={householdId} data={data} />
            </div>

            <div className="garden-beds">
                {data.beds.map((bed) => (
                    <BedCard
                        key={bed.id}
                        householdId={householdId}
                        bed={bed}
                        plantings={data.plantings.filter((p) => p.bed_id === bed.id)}
                        onRemoveBed={() => run(() => deleteBed(bed.id))}
                        run={run}
                    />
                ))}
                {unbedded.length > 0 && (
                    <BedCard householdId={householdId} bed={null} plantings={unbedded} run={run} />
                )}
                <NewBed onAdd={(name) => run(() => saveBed(householdId, name))} />
            </div>
        </Stack>
    );
}

interface BedCardProps {
    householdId: string;
    bed: GardenBed | null;
    plantings: Planting[];
    onRemoveBed?: () => Promise<void>;
    run: (action: () => Promise<unknown>) => Promise<void>;
}

function BedCard({ householdId, bed, plantings, onRemoveBed, run }: BedCardProps) {
    const confirm = useConfirm();
    const today = localToday();

    async function removeBed() {
        if (!(await confirm(`Remove ${bed!.name}? Its plantings stay, listed as not in a bed.`))) return;
        await onRemoveBed?.();
    }

    async function removePlanting(p: Planting) {
        const name = cropByKey(p.crop_key)?.name ?? p.crop_key;
        if (!(await confirm(`Remove ${name} from the garden log?`))) return;
        await run(() => deletePlanting(p.id));
    }

    return (
        <section className="garden-bed" aria-label={bed?.name ?? 'Not in a bed'}>
            <div className="garden-bed__head">
                <h4>{bed?.name ?? 'Not in a bed'}</h4>
                {bed && (
                    <Button size="sm" variant="ghost" onClick={() => void removeBed()}>
                        Remove bed
                    </Button>
                )}
            </div>
            {plantings.length === 0 ? (
                <p className="muted">Nothing planted here yet.</p>
            ) : (
                <ul className="list-reset garden-plantings">
                    {plantings.map((p) => {
                        const crop = cropByKey(p.crop_key);
                        const ready = p.status === 'growing' && p.harvest_from && p.harvest_from <= today;
                        return (
                            <li key={p.id} className={cn('garden-planting', p.status === 'harvested' && 'garden-planting--done')}>
                                <span className="garden-planting__name">
                                    <Link to={`/h/${householdId}/garden/${p.crop_key}`} className="link">
                                        {crop?.name ?? p.crop_key}
                                    </Link>
                                    {p.variety ? ` · ${p.variety}` : ''}
                                    {p.quantity ? <span className="muted"> · {p.quantity}</span> : null}
                                </span>
                                <span className="muted garden-planting__meta">
                                    {METHOD_LABELS[p.method]} {shortDate(p.planted_on)}
                                    {p.status === 'harvested' && p.harvested_on
                                        ? ` · Harvested ${shortDate(p.harvested_on)}`
                                        : p.harvest_from && p.harvest_to
                                          ? ` · Harvest ${dateRange(p.harvest_from, p.harvest_to)}`
                                          : ''}
                                </span>
                                {p.notes && <span className="muted garden-planting__meta">{p.notes}</span>}
                                <span className="garden-planting__actions">
                                    {p.status === 'growing' && (
                                        <Button
                                            size="sm"
                                            variant={ready ? 'primary' : 'secondary'}
                                            onClick={() => void run(() => setPlantingStatus(p.id, 'harvested', today))}
                                        >
                                            Harvested
                                        </Button>
                                    )}
                                    {p.status === 'harvested' && (
                                        <Button size="sm" variant="ghost" onClick={() => void run(() => setPlantingStatus(p.id, 'growing', null))}>
                                            Still growing
                                        </Button>
                                    )}
                                    <Button size="sm" variant="ghost" onClick={() => void removePlanting(p)}>
                                        Remove
                                    </Button>
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

function NewBed({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
    const [name, setName] = useState('');
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return;
        await onAdd(name);
        setName('');
    }
    return (
        <form className="garden-bed garden-bed--new deals-zip" onSubmit={(e) => void submit(e)}>
            <FormField label="Add a bed or container" htmlFor="gardenBedName">
                <Input id="gardenBedName" value={name} maxLength={60} placeholder="Raised bed 1, patio pots…" onChange={(e) => setName(e.target.value)} />
            </FormField>
            <Button type="submit" variant="secondary">
                Add
            </Button>
        </form>
    );
}

function PlantingDialog({ householdId, data }: GardenTrackerProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button>Log a planting</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Log a planting</Dialog.Title>
                    <Dialog.Description className="dialog__description">What went in, where and when. The harvest estimate comes from the crop guide.</Dialog.Description>
                    {open && <PlantingForm householdId={householdId} data={data} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function PlantingForm({ householdId, data, onDone }: GardenTrackerProps & { onDone: () => void }) {
    const ours = CROPS.filter((c) => data.crops.includes(c.key));
    const others = CROPS.filter((c) => !data.crops.includes(c.key));
    const [cropKey, setCropKey] = useState((ours[0] ?? CROPS[0]).key);
    const crop = cropByKey(cropKey)!;
    const methods = methodsFor(crop);
    const [method, setMethod] = useState<PlantingMethod>(methods[0]);
    const chosenMethod = methods.includes(method) ? method : methods[0];
    const [plantedOn, setPlantedOn] = useState(localToday());
    const [bedId, setBedId] = useState(data.beds[0]?.id ?? '');
    const [variety, setVariety] = useState('');
    const [quantity, setQuantity] = useState('');
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const frost =
        data.settings?.last_frost && data.settings.first_frost
            ? { lastSpring: data.settings.last_frost, firstFall: data.settings.first_frost }
            : null;
    const harvest = plantedOn ? expectedHarvest(crop, chosenMethod, plantedOn, frost) : null;
    const curated = useVarieties(cropKey).varieties;
    const varietyNames = [...new Set([...data.varieties.filter((v) => v.crop_key === cropKey).map((v) => v.name), ...curated.map((v) => v.name)])];

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await addPlanting(householdId, {
                bedId: bedId || null,
                cropKey,
                variety,
                method: chosenMethod,
                plantedOn,
                quantity,
                harvestFrom: harvest?.from ?? null,
                harvestTo: harvest?.to ?? null,
                notes,
            });
            // Logging a crop also counts it as one you grow
            if (!data.crops.includes(cropKey)) await addCrop(householdId, cropKey);
            await refreshGarden(householdId);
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
                    <FormField label="Crop" htmlFor="plantingCrop">
                        <select id="plantingCrop" className="input" value={cropKey} onChange={(e) => setCropKey(e.target.value)}>
                            {ours.length > 0 && (
                                <optgroup label="Our crops">
                                    {ours.map((c) => (
                                        <option key={c.key} value={c.key}>
                                            {c.name}
                                        </option>
                                    ))}
                                </optgroup>
                            )}
                            <optgroup label={ours.length ? 'Others' : 'Crops'}>
                                {others.map((c) => (
                                    <option key={c.key} value={c.key}>
                                        {c.name}
                                    </option>
                                ))}
                            </optgroup>
                        </select>
                    </FormField>
                    <FormField label="Variety" htmlFor="plantingVariety" hint="Optional">
                        <Input
                            id="plantingVariety"
                            value={variety}
                            maxLength={60}
                            placeholder="Cherokee Purple"
                            list="plantingVarietyNames"
                            autoComplete="off"
                            onChange={(e) => setVariety(e.target.value)}
                        />
                        {/* Suggestions: the household's own varieties first, then the curated list */}
                        <datalist id="plantingVarietyNames">
                            {varietyNames.map((n) => (
                                <option key={n} value={n} />
                            ))}
                        </datalist>
                    </FormField>
                </div>
                <div className="chore-form__grid">
                    <FormField label="How" htmlFor="plantingMethod">
                        <select id="plantingMethod" className="input" value={chosenMethod} onChange={(e) => setMethod(e.target.value as PlantingMethod)}>
                            {methods.map((m) => (
                                <option key={m} value={m}>
                                    {METHOD_LABELS[m]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="When" htmlFor="plantingDate">
                        <Input id="plantingDate" type="date" value={plantedOn} required onChange={(e) => setPlantedOn(e.target.value)} />
                    </FormField>
                    <FormField label="Where" htmlFor="plantingBed">
                        <select id="plantingBed" className="input" value={bedId} onChange={(e) => setBedId(e.target.value)}>
                            <option value="">Not in a bed</option>
                            {data.beds.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>
                <div className="chore-form__grid">
                    <FormField label="How many" htmlFor="plantingQty" hint="Optional">
                        <Input id="plantingQty" value={quantity} maxLength={40} placeholder="6 plants, one row…" onChange={(e) => setQuantity(e.target.value)} />
                    </FormField>
                    <FormField label="Notes" htmlFor="plantingNotes" hint="Optional">
                        <Input id="plantingNotes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
                    </FormField>
                </div>
                <p className="garden-place__text">
                    {harvest ? (
                        <>
                            {crop.season ? 'First real harvest' : 'Expected harvest'}: <strong>{dateRange(harvest.from, harvest.to)}</strong>
                            {crop.season && crop.firstHarvestYears ? ` (${crop.firstHarvestYears} year${crop.firstHarvestYears === 1 ? '' : 's'} after planting)` : ''}.{' '}
                        </>
                    ) : null}
                    {crop.tip}
                </p>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button type="button" variant="secondary">
                            Cancel
                        </Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
