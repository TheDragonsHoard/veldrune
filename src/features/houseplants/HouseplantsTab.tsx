import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Spinner, Stack } from '../../components/ui';
import { botanicalName } from '../garden/taxonomy/plantTaxa';
import { TaxonSearch } from '../garden/taxonomy/TaxonSearch';
import { AddHouseplantDialog } from './AddHouseplantDialog';
import { CareToday } from './CareToday';
import { PlantWeatherTips } from './PlantWeatherTips';
import { coverPaths, useHouseplants, type Houseplant } from './houseplantApi';
import { CARE_GUIDES, GROUPS, LIGHT_LABELS } from './houseplantCare';
import { careLabel, dueText, plantName } from './houseplantMath';
import { usePlantPhotoLinks } from './plantPhotosApi';

function localDay(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Garden > Houseplants (owner, Dec 4, 2026): what needs care today, the
 * household's indoor plants, and the houseplant library (any plant on
 * iNaturalist, plus the care guide by group). The room filter lives in ?room=.
 */
export function HouseplantsTab({ householdId }: { householdId: string }) {
    const { plants, care, photos, loading, error } = useHouseplants(householdId);
    const covers = useMemo(() => coverPaths(plants, photos), [plants, photos]);
    const coverLinks = usePlantPhotoLinks([...covers.values()]);
    const photoOf = (p: Houseplant) => {
        const path = covers.get(p.id);
        return path ? (coverLinks.get(path) ?? null) : p.photo_url;
    };
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const [notice, setNotice] = useState<string | null>(null);
    const room = params.get('room');
    const showGone = params.get('gone') === '1';
    const today = localDay();

    const rooms = useMemo(() => [...new Set(plants.filter((p) => p.status === 'growing' && p.room).map((p) => p.room!))].sort(), [plants]);
    const shown = plants
        .filter((p) => (showGone ? p.status === 'gone' : p.status === 'growing'))
        .filter((p) => !room || p.room === room)
        .sort((a, b) => plantName(a).localeCompare(plantName(b)));
    const goneCount = plants.filter((p) => p.status === 'gone').length;

    function setParam(key: string, value: string | null) {
        const next = new URLSearchParams(params);
        if (value === null) next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    }

    function nextCare(p: Houseplant): string | null {
        const mine = care.filter((c) => c.plant_id === p.id && c.active).sort((a, b) => a.next_due.localeCompare(b.next_due));
        const first = mine[0];
        return first ? `${careLabel(first)}: ${dueText(first.next_due, today)}` : null;
    }

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Indoors</p>
                        <h2>Houseplants</h2>
                        <p className="muted">
                            Every plant identified exactly, its care on its own schedule, and reminders for whoever looks after it.
                        </p>
                    </header>
                    <div className="row">
                        <AddHouseplantDialog
                            householdId={householdId}
                            onAdded={(name, id) => {
                                setNotice(`${name} added.`);
                                navigate(`/h/${householdId}/plants/${id}`);
                            }}
                        />
                    </div>
                    {notice && <Alert tone="success">{notice}</Alert>}
                    {error && <Alert tone="error">{error}</Alert>}
                    <CareToday householdId={householdId} />
                    {plants.some((p) => p.status === 'growing') && <PlantWeatherTips householdId={householdId} />}
                </Stack>
            </Card>

            <Card elevated>
                <Stack gap="md">
                    <div className="today-section__head">
                        <h3 className="today-section__title">{showGone ? 'Plants we used to have' : 'Our houseplants'}</h3>
                        {goneCount > 0 && (
                            <Button variant="ghost" size="sm" aria-pressed={showGone} onClick={() => setParam('gone', showGone ? null : '1')}>
                                {showGone ? 'Show current plants' : `Past plants (${goneCount})`}
                            </Button>
                        )}
                    </div>
                    {rooms.length > 1 && !showGone && (
                        <div className="cook-now__filter" role="group" aria-label="Room">
                            <Button size="sm" variant={room ? 'ghost' : 'primary'} aria-pressed={!room} onClick={() => setParam('room', null)}>
                                Every room
                            </Button>
                            {rooms.map((r) => (
                                <Button key={r} size="sm" variant={room === r ? 'primary' : 'ghost'} aria-pressed={room === r} onClick={() => setParam('room', r)}>
                                    {r}
                                </Button>
                            ))}
                        </div>
                    )}
                    {loading && plants.length === 0 ? (
                        <Spinner />
                    ) : shown.length === 0 ? (
                        <p className="muted">{plants.length ? 'None here.' : 'No houseplants yet. Add your first one above.'}</p>
                    ) : (
                        <ul className="list-reset plant-grid">
                            {shown.map((p) => (
                                <li key={p.id}>
                                    <Link to={`/h/${householdId}/plants/${p.id}`} className="plant-card">
                                        {photoOf(p) ? <img src={photoOf(p)!} alt="" className="plant-card__photo" loading="lazy" /> : <span className="plant-card__photo plant-card__photo--empty" aria-hidden="true" />}
                                        <span className="plant-card__text">
                                            <span className="plant-card__name">{plantName(p)}</span>
                                            <span className="plant-card__botanical">
                                                <i>{botanicalName(p.scientific_name, p.rank ?? '')}</i>
                                                {p.cultivar ? ` '${p.cultivar}'` : ''}
                                            </span>
                                            <span className="plant-card__meta">
                                                {[p.room, p.light_spot ? LIGHT_LABELS[p.light_spot] : null].filter(Boolean).join(' · ')}
                                            </span>
                                            {p.status === 'growing' && nextCare(p) && <span className="plant-card__meta">{nextCare(p)}</span>}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </Stack>
            </Card>

            <HouseplantLibrary householdId={householdId} />
        </Stack>
    );
}

/** Any plant on iNaturalist, and the care guide by group. */
function HouseplantLibrary({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const group = params.get('group');
    const shownGroup = GROUPS.find((g) => g === group) ?? null;

    return (
        <Card elevated>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Library</p>
                    <h3>Houseplant library</h3>
                    <p className="muted">
                        Look up any plant, with its full classification, photos, its subspecies and varieties, and how to care for it. Plant names come from iNaturalist and
                        GBIF; care comes from Veldrune's guide.
                    </p>
                </header>
                <TaxonSearch
                    id="libraryPlantSearch"
                    label="Look up a plant"
                    action={(t) => (
                        <Link to={`/h/${householdId}/plants/library/${t.inatId}`} className="btn btn--ghost btn--sm" aria-label={`Open ${t.name}`}>
                            Open
                        </Link>
                    )}
                />
                <div className="cook-now__filter" role="group" aria-label="Care guide group">
                    <span className="cook-now__filter-label">Care guide</span>
                    {GROUPS.map((g) => (
                        <Button
                            key={g}
                            size="sm"
                            variant={shownGroup === g ? 'primary' : 'ghost'}
                            aria-pressed={shownGroup === g}
                            onClick={() => {
                                const next = new URLSearchParams(params);
                                if (shownGroup === g) next.delete('group');
                                else next.set('group', g);
                                setParams(next, { replace: true });
                            }}
                        >
                            {g}
                        </Button>
                    ))}
                </div>
                {shownGroup && (
                    <ul className="list-reset guide-list">
                        {CARE_GUIDES.filter((g) => g.group === shownGroup).map((g) => (
                            <li key={g.key} className="guide-item">
                                <strong>{g.name}</strong>
                                <span className="guide-item__genera">
                                    {g.genera.map((name, i) => (
                                        <span key={name}>
                                            {i > 0 && ', '}
                                            <Link to={`/h/${householdId}/plants/library/${encodeURIComponent(name)}`} className="link">
                                                <i>{name}</i>
                                            </Link>
                                        </span>
                                    ))}
                                </span>
                                <span className="muted guide-item__meta">
                                    {LIGHT_LABELS[g.light]} · water about every {g.waterDays} days · cats {g.cats === 'safe' ? 'non-toxic' : g.cats === 'toxic' ? 'toxic' : 'not listed'}, dogs{' '}
                                    {g.dogs === 'safe' ? 'non-toxic' : g.dogs === 'toxic' ? 'toxic' : 'not listed'}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </Stack>
        </Card>
    );
}
