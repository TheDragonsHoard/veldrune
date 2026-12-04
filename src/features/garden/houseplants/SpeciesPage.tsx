import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeftIcon, ExternalLinkIcon } from '../../../components/icons';
import { Alert, Card, Spinner, Stack } from '../../../components/ui';
import { HouseholdShell } from '../../households/HouseholdShell';
import { useHouseholdPets } from '../gardenApi';
import { botanicalName, fullClassification, italicRank, rankLabel, type Taxon } from '../taxonomy/plantTaxa';
import { useTaxon, useTaxonByName } from '../taxonomy/plantTaxaApi';
import { TaxonLadder } from '../taxonomy/TaxonLadder';
import { AddHouseplantDialog } from './AddHouseplantDialog';
import { CareGuideCard } from './CareGuideCard';
import { useHouseplants } from './houseplantApi';
import { guideFor } from './houseplantCare';
import { plantName } from './houseplantMath';

export function SpeciesPage() {
    return <HouseholdShell>{(household) => <Species householdId={household.id} />}</HouseholdShell>;
}

/**
 * A plant in the library (/h/:id/garden/species/:taxon, an iNaturalist id or
 * a name): its photo, full classification, what's under it (species,
 * subspecies, varieties), care from the guide, and Add to our houseplants.
 */
function Species({ householdId }: { householdId: string }) {
    const { taxon: param = '' } = useParams();
    const id = /^\d+$/.test(param) ? Number(param) : null;
    const byId = useTaxon(id);
    const byName = useTaxonByName(id ? null : decodeURIComponent(param));
    const q = id ? byId : byName;

    const back = (
        <Link to={`/h/${householdId}/garden?tab=plants`} className="link garden-back">
            <ChevronLeftIcon /> Houseplants
        </Link>
    );

    if (q.loading && !q.data) {
        return (
            <Stack gap="md">
                {back}
                <div className="center">
                    <Spinner />
                </div>
            </Stack>
        );
    }
    if (!q.data) {
        return (
            <Stack gap="md">
                {back}
                <Alert tone="error">{q.error ?? "iNaturalist doesn't know that plant. Try the library search."}</Alert>
            </Stack>
        );
    }
    return (
        <Stack gap="lg">
            {back}
            <SpeciesBody householdId={householdId} taxon={q.data} />
        </Stack>
    );
}

function SpeciesBody({ householdId, taxon }: { householdId: string; taxon: Taxon }) {
    const navigate = useNavigate();
    const pets = useHouseholdPets(householdId);
    const { plants } = useHouseplants(householdId);
    const [notice, setNotice] = useState<string | null>(null);
    const classification = fullClassification(taxon);
    const written = botanicalName(taxon.name, taxon.rank);
    const guide = guideFor(classification);
    const ours = plants.filter((p) => p.status === 'growing' && p.classification.some((c) => c.rank === taxon.rank && c.name === taxon.name));
    const children = [...taxon.children].sort((a, b) => a.name.localeCompare(b.name));

    return (
        <>
            <Card elevated>
                <div className="plant-head">
                    {taxon.photo && (
                        <figure className="plant-head__photo">
                            <img src={taxon.photo.url} alt={`${taxon.commonName ?? taxon.name}`} />
                            <figcaption>{taxon.photo.credit}</figcaption>
                        </figure>
                    )}
                    <Stack gap="sm">
                        <p className="eyebrow">Plant library · {rankLabel(taxon.rank)}</p>
                        <h2 className="crop-title">{italicRank(taxon.rank) ? <i>{written}</i> : written}</h2>
                        {taxon.commonName && <p className="crop-botanical">{taxon.commonName}</p>}
                        {!taxon.active && <Alert tone="info">iNaturalist no longer uses this name; it has been merged into another.</Alert>}
                        {taxon.summary && (
                            <p>
                                {taxon.summary}{' '}
                                {taxon.wikipediaUrl && (
                                    <a className="link" href={taxon.wikipediaUrl} target="_blank" rel="noreferrer">
                                        Wikipedia <ExternalLinkIcon />
                                    </a>
                                )}
                            </p>
                        )}
                        <div className="row">
                            <AddHouseplantDialog
                                householdId={householdId}
                                taxonId={taxon.inatId}
                                triggerLabel="Add to our houseplants"
                                onAdded={(name, newId) => {
                                    setNotice(`${name} added.`);
                                    navigate(`/h/${householdId}/garden/houseplants/${newId}`);
                                }}
                            />
                        </div>
                        {notice && <Alert tone="success">{notice}</Alert>}
                        {ours.length > 0 && (
                            <p className="muted">
                                Ours:{' '}
                                {ours.map((p, i) => (
                                    <span key={p.id}>
                                        {i > 0 && ', '}
                                        <Link to={`/h/${householdId}/garden/houseplants/${p.id}`} className="link">
                                            {plantName(p)}
                                        </Link>
                                    </span>
                                ))}
                            </p>
                        )}
                    </Stack>
                </div>
            </Card>

            <div className="crop-grid">
                <Card elevated className="crop-card">
                    <Stack gap="sm">
                        <h3>Classification</h3>
                        <TaxonLadder classification={classification} name={written} inatId={taxon.inatId} />
                    </Stack>
                </Card>
                {children.length > 0 && (
                    <Card elevated className="crop-card">
                        <Stack gap="sm">
                            <h3>Under {italicRank(taxon.rank) ? <i>{written}</i> : written}</h3>
                            <p className="muted">
                                {children.length} {children.length === 1 ? 'kind' : 'kinds'} on iNaturalist
                            </p>
                            <ul className="list-reset taxon-children">
                                {children.map((c) => (
                                    <li key={c.inatId}>
                                        <Link to={`/h/${householdId}/garden/species/${c.inatId}`} className="link">
                                            {italicRank(c.rank) ? <i>{botanicalName(c.name, c.rank)}</i> : c.name}
                                        </Link>{' '}
                                        <span className="muted">
                                            {rankLabel(c.rank)}
                                            {c.commonName ? ` · ${c.commonName}` : ''}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </Stack>
                    </Card>
                )}
                {guide ? (
                    <CareGuideCard guide={guide} pets={pets} />
                ) : (
                    <Card elevated className="crop-card">
                        <Stack gap="sm">
                            <h3>Care guide</h3>
                            <p className="muted">Veldrune's care guide doesn't cover this plant yet.</p>
                        </Stack>
                    </Card>
                )}
            </div>
        </>
    );
}
