import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, FormField, Input, Spinner } from '../../components/ui';
import { cn } from '../../lib/cn';
import { revealRow } from '../../lib/listReveal';
import { useHouseholdPets } from './gardenApi';
import { CROPS, GROUP_LABELS, type CropGroup } from './guide';
import { useLibrary } from './library';
import { useProfiles } from '../health/healthApi';
import { householdGardenNotes } from '../health/tailor';

const GROUPS: (CropGroup | 'all')[] = ['all', 'vegetable', 'fruit', 'herb'];

/**
 * The garden library: every crop in the guide, searchable by name, botanical
 * name or flavor, filtered by group (?group=) and, for households with pets,
 * to plants safe for them.
 */
export function LibraryView({ householdId, ours }: { householdId: string; ours: string[] }) {
    const { library, loading } = useLibrary();
    const pets = useHouseholdPets(householdId);
    const [params, setParams] = useSearchParams();
    const group = (GROUPS.find((g) => g === params.get('group')) ?? 'all') as CropGroup | 'all';
    const [query, setQuery] = useState('');
    const [petSafe, setPetSafe] = useState(false);
    const [healthy, setHealthy] = useState(false);
    // Crops that suit (or need care with) the health conditions the viewer can see
    const { profiles } = useProfiles(householdId);
    const healthNotes = householdGardenNotes(profiles);
    const nameOf = (p: { name: string; isSelf?: boolean }) => (p.isSelf ? 'you' : p.name);

    const hasDogs = pets.some((p) => p.species === 'dog');
    const hasCats = pets.some((p) => p.species === 'cat');
    const q = query.trim().toLowerCase();

    const crops = CROPS.filter((crop) => {
        if (group !== 'all' && crop.group !== group) return false;
        const info = library?.[crop.key];
        if (petSafe && info && ((hasDogs && info.animals.dogs !== 'safe') || (hasCats && info.animals.cats !== 'safe'))) return false;
        if (healthy && !healthNotes.get(crop.key)?.some((n) => n.kind === 'helpful')) return false;
        if (!q) return true;
        return [crop.name, info?.botanical, info?.flavor, info?.family].some((text) => text?.toLowerCase().includes(q));
    }).sort((a, b) => a.name.localeCompare(b.name));

    function chooseGroup(next: CropGroup | 'all') {
        const nextParams = new URLSearchParams(params);
        if (next === 'all') nextParams.delete('group');
        else nextParams.set('group', next);
        setParams(nextParams, { replace: true });
    }

    return (
        <>
            <section className="section">
                <div className="section-head">
                    <h2 className="section-head__title">Garden library</h2>
                    <span className="section-head__figure">{CROPS.length} kinds</span>
                </div>
                <p className="section__note">Vegetables, fruits and herbs: when to plant them here, how to grow them, and how to use them.</p>
                <div className="library-tools">
                        <FormField label="Search" htmlFor="librarySearch">
                            <Input id="librarySearch" value={query} placeholder="Tomato, citrusy, Allium…" onChange={(e) => setQuery(e.target.value)} />
                        </FormField>
                        <div className="row" role="group" aria-label="Show">
                            {GROUPS.map((g) => (
                                <Button key={g} size="sm" variant={group === g ? 'primary' : 'ghost'} aria-pressed={group === g} onClick={() => chooseGroup(g)}>
                                    {g === 'all' ? 'Everything' : GROUP_LABELS[g]}
                                </Button>
                            ))}
                        </div>
                        {healthNotes.size > 0 && (
                            <label className="share-option">
                                <input type="checkbox" checked={healthy} onChange={(e) => setHealthy(e.target.checked)} />
                                <span>Only crops good for our health</span>
                            </label>
                        )}
                    {(hasDogs || hasCats) && (
                        <label className="share-option">
                            <input type="checkbox" checked={petSafe} onChange={(e) => setPetSafe(e.target.checked)} />
                            <span>Only plants safe for our {hasDogs && hasCats ? 'dogs and cats' : hasDogs ? 'dogs' : 'cats'}</span>
                        </label>
                    )}
                </div>
            </section>

            {loading ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : crops.length === 0 ? (
                <p className="empty-line">Nothing matches.</p>
            ) : (
                <ul className="list-reset library-grid">
                    {crops.map((crop) => {
                        const info = library?.[crop.key];
                        const warn = info && ((hasDogs && info.animals.dogs === 'toxic') || (hasCats && info.animals.cats === 'toxic'));
                        const notes = healthNotes.get(crop.key) ?? [];
                        const goodFor = [...new Set(notes.filter((n) => n.kind === 'helpful').map((n) => nameOf(n.person)))];
                        const careFor = [...new Set(notes.filter((n) => n.kind === 'caution').map((n) => nameOf(n.person)))];
                        return (
                            <li key={crop.key}>
                                <Link
                                    ref={revealRow}
                                    to={`/h/${householdId}/garden/${crop.key}`}
                                    className={cn('library-card', ours.includes(crop.key) && 'library-card--ours')}
                                >
                                    <span className="library-card__name">{crop.name}</span>
                                    {info && <span className="library-card__botanical">{info.botanical}</span>}
                                    <span className="library-card__meta">
                                        {GROUP_LABELS[crop.group]}
                                        {ours.includes(crop.key) ? ' · We grow this' : ''}
                                    </span>
                                    {warn && <span className="crop-badge crop-badge--toxic">Toxic to our pets</span>}
                                    {goodFor.length > 0 && <span className="fit-badge fit-badge--fits">Good for {goodFor.join(', ')}</span>}
                                    {careFor.length > 0 && <span className="fit-badge fit-badge--caution">Care for {careFor.join(', ')}</span>}
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </>
    );
}
