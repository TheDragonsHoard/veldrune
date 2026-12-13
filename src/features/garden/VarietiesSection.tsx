import { useState, type FormEvent } from 'react';
import { CloseIcon, ExternalLinkIcon } from '../../components/icons';
import { Alert, Button, Caps, FormField, IconButton, Input, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { addVariety, deleteVariety, refreshGarden, type OwnVariety } from './gardenApi';
import type { Crop } from './guide';
import type { CropInfo, Variety } from './library';
import { RESISTANCE_CODES } from './library/varieties/codes';
import { hasCuratedVarieties, useVarieties } from './library/varieties';
import { useWikidataVarieties, wikidataLink } from './library/wikidata';

const KIND_LABELS: Record<Variety['kind'], string> = {
    heirloom: 'Heirloom',
    'open-pollinated': 'Open-pollinated',
    hybrid: 'Hybrid',
    modern: 'Named variety',
};

interface VarietiesSectionProps {
    householdId: string;
    crop: Crop;
    info: CropInfo;
    own: OwnVariety[];
}

/**
 * Varieties (owner, Dec 3, 2026: every kind of each crop): the curated list,
 * the household's own, and more names from Wikidata that can be added to it.
 */
export function VarietiesSection({ householdId, crop, info, own }: VarietiesSectionProps) {
    const { varieties, loading } = useVarieties(crop.key);
    const [type, setType] = useState<string | null>(null);
    const [searching, setSearching] = useState(false);
    const types = [...new Set(varieties.map((v) => v.type.split(',')[0]))];
    const shown = type ? varieties.filter((v) => v.type.startsWith(type)) : varieties;

    return (
        <section className="section varieties">
            <div className="section-head">
                <h2 className="section-head__title">Varieties</h2>
                {varieties.length > 0 && <span className="section-head__figure">{varieties.length} kinds</span>}
            </div>
            <Stack gap="md">

                {loading ? (
                    <Spinner />
                ) : varieties.length === 0 ? (
                    <p className="muted">
                        {hasCuratedVarieties(crop.key)
                            ? 'No varieties listed yet.'
                            : 'The curated list for this crop is on its way. Meanwhile, search Wikidata below or add the ones you grow.'}
                    </p>
                ) : (
                    <>
                        {types.length > 1 && (
                            <div className="row" role="group" aria-label="Kind">
                                <Button size="sm" variant={type === null ? 'primary' : 'ghost'} aria-pressed={type === null} onClick={() => setType(null)}>
                                    All
                                </Button>
                                {types.map((t) => (
                                    <Button key={t} size="sm" variant={type === t ? 'primary' : 'ghost'} aria-pressed={type === t} onClick={() => setType(t)}>
                                        {t}
                                    </Button>
                                ))}
                            </div>
                        )}
                        <ul className="list-reset variety-grid">
                            {shown.map((v) => (
                                <li key={v.name} className="variety">
                                    <div className="variety__head">
                                        <span className="variety__name">{v.name}</span>
                                        <span className={cn('variety__kind', `variety__kind--${v.kind}`)}>{KIND_LABELS[v.kind]}</span>
                                    </div>
                                    <span className="muted variety__meta">
                                        {[v.type, v.days ? `${v.days} days` : null, v.color].filter(Boolean).join(' · ')}
                                    </span>
                                    {v.heat && <span className="variety__heat">{v.heat} Scoville</span>}
                                    <span className="variety__text">{v.flavor}</span>
                                    <span className="muted variety__text">Best for: {v.use}</span>
                                    {v.resistance && (
                                        <span className="muted variety__text" title={describeResistance(v.resistance)}>
                                            Resists: {v.resistance}
                                        </span>
                                    )}
                                    {v.note && <span className="muted variety__text">{v.note}</span>}
                                </li>
                            ))}
                        </ul>
                        {varieties.some((v) => v.resistance) && (
                            <p className="muted variety__legend">
                                Seed-packet codes: {Object.entries(RESISTANCE_CODES).map(([code, meaning]) => `${code} ${meaning}`).join(' · ')}.
                            </p>
                        )}
                    </>
                )}

                <OwnVarieties householdId={householdId} crop={crop} own={own} />

                {searching ? (
                    <WikidataResults householdId={householdId} crop={crop} info={info} own={own} />
                ) : (
                    <div className="row">
                        <Button variant="secondary" onClick={() => setSearching(true)}>
                            Find more on Wikidata
                        </Button>
                    </div>
                )}
            </Stack>
        </section>
    );
}

function describeResistance(codes: string): string {
    return Object.entries(RESISTANCE_CODES)
        .filter(([code]) => codes.includes(code))
        .map(([code, meaning]) => `${code}: ${meaning}`)
        .join('; ');
}

function OwnVarieties({ householdId, crop, own }: { householdId: string; crop: Crop; own: OwnVariety[] }) {
    const [name, setName] = useState('');
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const mine = own.filter((v) => v.crop_key === crop.key);

    async function add(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        setError(null);
        try {
            await addVariety(householdId, { cropKey: crop.key, name, notes });
            setName('');
            setNotes('');
            await refreshGarden(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove(id: string) {
        setError(null);
        try {
            await deleteVariety(id);
            await refreshGarden(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <section className="own-varieties" aria-label="Our varieties">
            <Caps as="h4" className="chore-group__label">Our varieties</Caps>
            {mine.length > 0 && (
                <ul className="list-reset own-varieties__list">
                    {mine.map((v) => (
                        <li key={v.id} className="own-variety">
                            <span>
                                <strong>{v.name}</strong>
                                {v.days ? <span className="muted"> · {v.days} days</span> : null}
                                {v.notes ? <span className="muted"> · {v.notes}</span> : null}
                                {v.wikidata_id && (
                                    <>
                                        {' '}
                                        <a className="link" href={wikidataLink(v.wikidata_id)} target="_blank" rel="noopener noreferrer">
                                            Wikidata <ExternalLinkIcon />
                                        </a>
                                    </>
                                )}
                            </span>
                            <IconButton label={`Remove ${v.name}`} icon={<CloseIcon />} size="sm" onClick={() => void remove(v.id)} />
                        </li>
                    ))}
                </ul>
            )}
            <form className="deals-zip" onSubmit={(e) => void add(e)}>
                <FormField label="Variety you grow" htmlFor="ownVarietyName">
                    <Input
                        id="ownVarietyName"
                        value={name}
                        maxLength={80}
                        placeholder="e.g. Brandywine"
                        onChange={(e) => setName(e.target.value)}
                    />
                </FormField>
                <FormField label="Notes (optional)" htmlFor="ownVarietyNotes">
                    <Input id="ownVarietyNotes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
                </FormField>
                <Button type="submit" variant="secondary" loading={busy}>
                    Add
                </Button>
            </form>
            {error && <p className="field__error">{error}</p>}
        </section>
    );
}

/** How many Wikidata names to show before "Show more". */
const PAGE = 40;

function WikidataResults({ householdId, crop, info, own }: VarietiesSectionProps) {
    const { data, loading, error } = useWikidataVarieties(crop.key, info.botanical);
    const [filter, setFilter] = useState('');
    const [limit, setLimit] = useState(PAGE);
    const [addError, setAddError] = useState<string | null>(null);
    const ownIds = new Set(own.map((v) => v.wikidata_id).filter(Boolean));

    if (loading) {
        return (
            <div className="row" role="status">
                <Spinner /> <span className="muted">Asking Wikidata…</span>
            </div>
        );
    }
    if (error) return <Alert tone="error">{error}</Alert>;
    const all = data ?? [];
    const q = filter.trim().toLowerCase();
    const matches = q ? all.filter((v) => v.name.toLowerCase().includes(q)) : all;

    async function add(id: string, name: string, description: string | null) {
        setAddError(null);
        try {
            await addVariety(householdId, { cropKey: crop.key, name, notes: description, wikidataId: id });
            await refreshGarden(householdId);
        } catch (err) {
            setAddError(getErrorMessage(err));
        }
    }

    return (
        <section className="wikidata" aria-label="More varieties from Wikidata">
            <Caps as="h4" className="chore-group__label">From Wikidata ({all.length})</Caps>
            {all.length === 0 ? (
                <p className="muted">Wikidata doesn't list varieties for this crop yet.</p>
            ) : (
                <>
                    <p className="muted wikidata__note">
                        Names from Wikidata's open database, with whatever short description it has. Add any you grow to your varieties.
                    </p>
                    {all.length > 10 && (
                        <FormField label="Filter" htmlFor="wikidataFilter">
                            <Input id="wikidataFilter" value={filter} onChange={(e) => setFilter(e.target.value)} />
                        </FormField>
                    )}
                    <ul className="list-reset wikidata__list">
                        {matches.slice(0, limit).map((v) => (
                            <li key={v.id} className="wikidata__item">
                                <span className="wikidata__text">
                                    <a className="link" href={wikidataLink(v.id)} target="_blank" rel="noopener noreferrer">
                                        {v.name}
                                    </a>
                                    {v.description && <span className="muted"> · {v.description}</span>}
                                </span>
                                <Button size="sm" variant="ghost" disabled={ownIds.has(v.id)} onClick={() => void add(v.id, v.name, v.description)}>
                                    {ownIds.has(v.id) ? 'Added' : 'Add'}
                                </Button>
                            </li>
                        ))}
                    </ul>
                    {matches.length > limit && (
                        <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + PAGE)}>
                            Show more ({matches.length - limit} left)
                        </Button>
                    )}
                </>
            )}
            {addError && <p className="field__error">{addError}</p>}
        </section>
    );
}
