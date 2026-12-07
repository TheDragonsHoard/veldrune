import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeftIcon, ExternalLinkIcon } from '../../components/icons';
import { Alert, Page, Spinner, Stack } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useHouseholdPets } from '../garden/gardenApi';
import { botanicalName, fullClassification, italicRank, rankLabel, type Taxon } from '../garden/taxonomy/plantTaxa';
import { useTaxon, useTaxonByName } from '../garden/taxonomy/plantTaxaApi';
import { TaxonLadder } from '../garden/taxonomy/TaxonLadder';
import { AddHouseplantDialog } from './AddHouseplantDialog';
import { CareGuideCard } from './CareGuideCard';
import { useHouseplants } from './houseplantApi';
import { guideFor } from './houseplantCare';
import { plantName } from './houseplantMath';

export function SpeciesPage() {
    return <HouseholdShell>{(household) => <Species householdId={household.id} />}</HouseholdShell>;
}

/**
 * A plant in the library (/h/:id/plants/library/:taxon, an iNaturalist id or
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
        <Link to={`/h/${householdId}/plants`} className="link garden-back">
            <ChevronLeftIcon /> Houseplants
        </Link>
    );

    if (q.loading && !q.data) {
        return (
            <div className="page">
                {back}
                <div className="center">
                    <Spinner />
                </div>
            </div>
        );
    }
    if (!q.data) {
        return (
            <div className="page">
                {back}
                <Alert tone="error">{q.error ?? "iNaturalist doesn't know that plant. Try the library search."}</Alert>
            </div>
        );
    }
    return (
        <div className="page">
            {back}
            <SpeciesBody householdId={householdId} taxon={q.data} />
        </div>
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
        <Page
            eyebrow={`Plant library · ${rankLabel(taxon.rank)}`}
            title={italicRank(taxon.rank) ? <i>{written}</i> : written}
            purpose={taxon.commonName}
            actions={
                <AddHouseplantDialog
                    householdId={householdId}
                    taxonId={taxon.inatId}
                    triggerLabel="Add to our houseplants"
                    onAdded={(name, newId) => {
                        setNotice(`${name} added.`);
                        navigate(`/h/${householdId}/plants/${newId}`);
                    }}
                />
            }
        >
            {notice && <Alert tone="success">{notice}</Alert>}
            {!taxon.active && <Alert tone="info">iNaturalist no longer uses this name; it has been merged into another.</Alert>}

            <section className="section">
                <div className="plant-head">
                    {taxon.photo && (
                        <figure className="plant-head__photo">
                            <img src={taxon.photo.url} alt={`${taxon.commonName ?? taxon.name}`} />
                            <figcaption>{taxon.photo.credit}</figcaption>
                        </figure>
                    )}
                    <Stack gap="sm">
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
                        {ours.length > 0 && (
                            <p className="muted">
                                Ours:{' '}
                                {ours.map((p, i) => (
                                    <span key={p.id}>
                                        {i > 0 && ', '}
                                        <Link to={`/h/${householdId}/plants/${p.id}`} className="link">
                                            {plantName(p)}
                                        </Link>
                                    </span>
                                ))}
                            </p>
                        )}
                    </Stack>
                </div>
            </section>

            <div className="crop-grid">
                <section className="section crop-card">
                    <div className="section-head">
                        <h2 className="section-head__title">Classification</h2>
                    </div>
                    <TaxonLadder classification={classification} name={written} inatId={taxon.inatId} />
                </section>
                {children.length > 0 && (
                    <section className="section crop-card">
                        <div className="section-head">
                            <h2 className="section-head__title">Under {italicRank(taxon.rank) ? <i>{written}</i> : written}</h2>
                            <span className="section-head__figure">{children.length}</span>
                        </div>
                        <ul className="list-reset taxon-children">
                            {children.map((c) => (
                                <li key={c.inatId}>
                                    <Link to={`/h/${householdId}/plants/library/${c.inatId}`} className="link">
                                        {italicRank(c.rank) ? <i>{botanicalName(c.name, c.rank)}</i> : c.name}
                                    </Link>{' '}
                                    <span className="muted">
                                        {rankLabel(c.rank)}
                                        {c.commonName ? ` · ${c.commonName}` : ''}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                {guide ? (
                    <CareGuideCard guide={guide} pets={pets} />
                ) : (
                    <section className="section crop-card">
                        <div className="section-head">
                            <h2 className="section-head__title">Care guide</h2>
                        </div>
                        <p className="muted">Veldrune's care guide doesn't cover this plant yet.</p>
                    </section>
                )}
            </div>
        </Page>
    );
}
