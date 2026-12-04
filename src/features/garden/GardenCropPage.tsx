import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeftIcon } from '../../components/icons';
import { Alert, Button, Card, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import { addCrop, refreshGarden, removeCrop, useGarden, useHouseholdPets, useRecipesUsing, type HouseholdPet } from './gardenApi';
import { dateRange, localToday } from './gardenText';
import { cropByKey, cropTasks, GROUP_LABELS, survivesZone, TASK_LABELS, type Crop } from './guide';
import { useLibrary, type AnimalSafety, type CropInfo, type Evidence } from './library';
import { VarietiesSection } from './VarietiesSection';
import { GardenHealthNote } from '../health/GardenHealthNote';
import { CropClassification } from './taxonomy/CropClassification';

const EVIDENCE_LABELS: Record<Evidence, string> = {
    good: 'Good evidence',
    some: 'Some evidence',
    little: 'Little evidence',
    traditional: 'Traditional use',
};

const SAFETY_LABELS: Record<AnimalSafety, string> = { safe: 'Safe', caution: 'Caution', toxic: 'Toxic' };

export function GardenCropPage() {
    return <HouseholdShell>{(household) => <CropPage householdId={household.id} />}</HouseholdShell>;
}

/**
 * One crop's page in the garden library (owner, Dec 3, 2026: highly
 * educational and useful): when to plant here, how to grow it, companions and
 * pests, harvest and storage, the kitchen, health, and safety for pets.
 */
function CropPage({ householdId }: { householdId: string }) {
    const { cropKey = '' } = useParams();
    const crop = cropByKey(cropKey);
    const { library, loading, error } = useLibrary();
    const garden = useGarden(householdId);
    const pets = useHouseholdPets(householdId);

    const back = (
        <Link to={`/h/${householdId}/garden?tab=library`} className="link garden-back">
            <ChevronLeftIcon /> Garden library
        </Link>
    );

    if (!crop) {
        return (
            <Stack gap="md">
                {back}
                <Alert tone="error">That crop isn't in the garden guide.</Alert>
            </Stack>
        );
    }
    if (loading || garden.loading) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    const info = library?.[crop.key];
    if (error || !info) return <Alert tone="error">{error ?? "This crop's page couldn't be loaded."}</Alert>;

    return (
        <Stack gap="lg">
            {back}
            <CropHeader householdId={householdId} crop={crop} info={info} ours={garden.data?.crops.includes(crop.key) ?? false} zone={garden.data?.settings?.zone ?? null} />
            <PetWarning info={info} pets={pets} />
            <GardenHealthNote householdId={householdId} cropKey={crop.key} />
            <VarietiesSection householdId={householdId} crop={crop} info={info} own={garden.data?.varieties ?? []} />
            <div className="crop-grid">
                <WhenCard crop={crop} settings={garden.data?.settings ?? null} />
                <GrowCard info={info} />
                <NeighborsCard info={info} />
                <HarvestCard info={info} />
                <KitchenCard householdId={householdId} info={info} />
                <HealthCard info={info} />
                <AnimalsCard info={info} />
                <CropClassification householdId={householdId} botanical={info.botanical} />
            </div>
        </Stack>
    );
}

function CropHeader({ householdId, crop, info, ours, zone }: { householdId: string; crop: Crop; info: CropInfo; ours: boolean; zone: string | null }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const survives = survivesZone(crop, zone);

    async function toggle() {
        setBusy(true);
        setError(null);
        try {
            if (ours) await removeCrop(householdId, crop.key);
            else await addCrop(householdId, crop.key);
            await refreshGarden(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">{GROUP_LABELS[crop.group]} · {info.family}</p>
                <div className="garden-card-head">
                    <div>
                        <h2 className="crop-title">{crop.name}</h2>
                        <p className="crop-botanical">{info.botanical}</p>
                    </div>
                    <Button variant={ours ? 'secondary' : 'primary'} loading={busy} aria-pressed={ours} onClick={() => void toggle()}>
                        {ours ? 'We grow this' : 'Add to our crops'}
                    </Button>
                </div>
                <p>{info.about}</p>
                {crop.zones && (
                    <p className={cn('crop-zone', survives === false && 'crop-zone--no')}>
                        Lives through winter in zones {crop.zones[0]}–{crop.zones[1]}
                        {survives === true && ` · fine in your zone (${zone})`}
                        {survives === false &&
                            (Number.parseInt(zone ?? '0', 10) < crop.zones[0]
                                ? ` · too cold in your zone (${zone}): grow it in a pot and bring it in for winter, or protect it well`
                                : ` · your zone (${zone}) may be too warm for it to rest properly in winter`)}
                    </p>
                )}
                <p className="muted crop-tip">Tip: {crop.tip}</p>
                {error && <Alert tone="error">{error}</Alert>}
            </Stack>
        </Card>
    );
}

/** A banner when the plant is harmful to a kind of pet the household has. */
function PetWarning({ info, pets }: { info: CropInfo; pets: HouseholdPet[] }) {
    const risky = pets.filter((p) => (p.species === 'dog' && info.animals.dogs !== 'safe') || (p.species === 'cat' && info.animals.cats !== 'safe'));
    if (risky.length === 0) return null;
    const toxic = risky.some((p) => (p.species === 'dog' ? info.animals.dogs : info.animals.cats) === 'toxic');
    return (
        <Alert tone={toxic ? 'error' : 'info'}>
            <strong>{toxic ? 'Toxic' : 'Use caution'} for {risky.map((p) => p.name).join(' and ')}.</strong> {info.animals.note} If a pet eats some, call your vet or the
            ASPCA Animal Poison Control Center at (888) 426-4435.
        </Alert>
    );
}

function WhenCard({ crop, settings }: { crop: Crop; settings: { last_frost: string | null; first_frost: string | null } | null }) {
    const year = Number(localToday().slice(0, 4));
    const frost = settings?.last_frost && settings.first_frost ? { lastSpring: settings.last_frost, firstFall: settings.first_frost } : null;
    const tasks = frost ? cropTasks(crop, frost, year) : [];
    return (
        <Card elevated className="crop-card">
            <Stack gap="sm">
                <h3>When, where you live</h3>
                {!settings ? (
                    <p className="muted">Set the garden location on the Garden tab to see dates for your area.</p>
                ) : !frost ? (
                    <p className="muted">Frost is rare here, so frost-timed dates don't apply.</p>
                ) : (
                    <ul className="list-reset crop-list">
                        {tasks.map((t) => (
                            <li key={`${t.kind}-${t.from}`}>
                                <strong>{TASK_LABELS[t.kind]}:</strong> {dateRange(t.from, t.to)}
                            </li>
                        ))}
                    </ul>
                )}
                {crop.days && <p className="muted">Ready about {crop.days[0]}–{crop.days[1]} days after sowing outside or setting out plants.</p>}
                {crop.firstHarvestYears && (
                    <p className="muted">
                        First real harvest {crop.firstHarvestYears} year{crop.firstHarvestYears === 1 ? '' : 's'} after planting.
                    </p>
                )}
                {crop.tender && <p className="muted">Frost-tender: wait until after your last frost, and cover it on cold nights.</p>}
            </Stack>
        </Card>
    );
}

function GrowCard({ info }: { info: CropInfo }) {
    const g = info.grow;
    return (
        <Card className="crop-card">
            <Stack gap="sm">
                <h3>Growing guide</h3>
                <dl className="crop-facts">
                    <dt>Sun</dt>
                    <dd>{g.sun}</dd>
                    <dt>Spacing</dt>
                    <dd>{g.spacing}</dd>
                    <dt>Water</dt>
                    <dd>{g.water}</dd>
                    <dt>Soil</dt>
                    <dd>
                        {g.soil}; pH {g.ph[0]}–{g.ph[1]}
                    </dd>
                    <dt>Feeding</dt>
                    <dd>{g.feed}</dd>
                    {g.support && (
                        <>
                            <dt>Support</dt>
                            <dd>{g.support}</dd>
                        </>
                    )}
                </dl>
            </Stack>
        </Card>
    );
}

function NeighborsCard({ info }: { info: CropInfo }) {
    return (
        <Card className="crop-card">
            <Stack gap="sm">
                <h3>Companions, pests and diseases</h3>
                {info.companions.good.length > 0 && (
                    <p>
                        <strong>Good neighbors:</strong> {info.companions.good.join(', ')}
                    </p>
                )}
                {info.companions.avoid.length > 0 && (
                    <p>
                        <strong>Keep apart from:</strong> {info.companions.avoid.join(', ')}
                    </p>
                )}
                <h4 className="chore-group__label">Pests</h4>
                <ul className="crop-bullets">
                    {info.pests.map((p) => (
                        <li key={p}>{p}</li>
                    ))}
                </ul>
                <h4 className="chore-group__label">Diseases and problems</h4>
                <ul className="crop-bullets">
                    {info.diseases.map((d) => (
                        <li key={d}>{d}</li>
                    ))}
                </ul>
            </Stack>
        </Card>
    );
}

function HarvestCard({ info }: { info: CropInfo }) {
    return (
        <Card className="crop-card">
            <Stack gap="sm">
                <h3>Harvest, storage and seed</h3>
                <dl className="crop-facts">
                    <dt>Harvest</dt>
                    <dd>{info.harvest}</dd>
                    <dt>Storing</dt>
                    <dd>{info.storage}</dd>
                    <dt>Preserving</dt>
                    <dd>{info.preserve}</dd>
                    <dt>Saving seed</dt>
                    <dd>{info.seed}</dd>
                </dl>
            </Stack>
        </Card>
    );
}

function KitchenCard({ householdId, info }: { householdId: string; info: CropInfo }) {
    const recipes = useRecipesUsing(householdId, info.recipeWords);
    return (
        <Card className="crop-card">
            <Stack gap="sm">
                <h3>In the kitchen</h3>
                <p>
                    <strong>Flavor:</strong> {info.flavor}
                </p>
                <p>{info.cooking}</p>
                {info.pairs.length > 0 && (
                    <ul className="list-reset crop-chips" aria-label="Goes well with">
                        {info.pairs.map((p) => (
                            <li key={p} className="crop-chip">
                                {p}
                            </li>
                        ))}
                    </ul>
                )}
                {info.recipeWords.length > 0 && (
                    <>
                        <h4 className="chore-group__label">From your recipe book</h4>
                        {recipes.length === 0 ? (
                            <p className="muted">No recipes in your book use it yet.</p>
                        ) : (
                            <ul className="list-reset crop-list">
                                {recipes.slice(0, 8).map((r) => (
                                    <li key={r.id}>
                                        <Link to={`/h/${householdId}/kitchen/${r.id}`} className="link">
                                            {r.title}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </Stack>
        </Card>
    );
}

function HealthCard({ info }: { info: CropInfo }) {
    return (
        <Card className="crop-card">
            <Stack gap="sm">
                <h3>Health</h3>
                <p>
                    <strong>Nutrition:</strong> {info.nutrition}
                </p>
                {info.traditional.length > 0 && (
                    <>
                        <h4 className="chore-group__label">Uses and what the evidence says</h4>
                        <ul className="list-reset crop-list">
                            {info.traditional.map((t) => (
                                <li key={t.use} className="crop-use">
                                    <span className={cn('crop-badge', `crop-badge--${t.evidence}`)}>{EVIDENCE_LABELS[t.evidence]}</span> {t.use}
                                    {t.note && <span className="muted"> ({t.note})</span>}
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                {info.cautions.length > 0 && (
                    <>
                        <h4 className="chore-group__label">Cautions</h4>
                        <ul className="crop-bullets">
                            {info.cautions.map((c) => (
                                <li key={c}>{c}</li>
                            ))}
                        </ul>
                    </>
                )}
                <p className="muted crop-disclaimer">
                    General information to learn from, not medical advice. Ask a doctor or pharmacist before using plants as medicine, especially if you're
                    pregnant, nursing or take medication.
                </p>
            </Stack>
        </Card>
    );
}

function AnimalsCard({ info }: { info: CropInfo }) {
    const rows: [string, AnimalSafety | undefined][] = [
        ['Dogs', info.animals.dogs],
        ['Cats', info.animals.cats],
        ['Horses', info.animals.horses],
        ['Birds', info.animals.birds],
    ];
    return (
        <Card className="crop-card">
            <Stack gap="sm">
                <h3>Pets and animals</h3>
                <ul className="list-reset crop-animals">
                    {rows
                        .filter(([, safety]) => safety)
                        .map(([animal, safety]) => (
                            <li key={animal}>
                                <span className="crop-animals__name">{animal}</span>
                                <span className={cn('crop-badge', `crop-badge--${safety}`)}>{SAFETY_LABELS[safety!]}</span>
                            </li>
                        ))}
                </ul>
                <p>{info.animals.note}</p>
                <p className="muted crop-disclaimer">
                    From the ASPCA's toxic plant lists and common veterinary guidance. If a pet eats a plant, call your vet or ASPCA Animal Poison Control at
                    (888) 426-4435.
                </p>
            </Stack>
        </Card>
    );
}
