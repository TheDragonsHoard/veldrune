import { Link } from 'react-router-dom';
import { Spinner, Stack } from '../../../components/ui';
import { botanicalName, botanicalNames, fullClassification, italicRank } from './plantTaxa';
import { useTaxonByName } from './plantTaxaApi';
import { TaxonLadder } from './TaxonLadder';

/**
 * A garden crop's full classification (owner, Dec 4, 2026: a very precise
 * library), looked up on iNaturalist from the guide's botanical name, with
 * the author and status from GBIF. Crops naming several species show each.
 */
export function CropClassification({ householdId, botanical }: { householdId: string; botanical: string }) {
    const names = botanicalNames(botanical).slice(0, 4);
    return (
        <section className="section crop-card">
            <div className="section-head">
                <h2 className="section-head__title">Classification</h2>
            </div>
            <Stack gap="sm">
                {names.map((name) => (
                    <OneName key={name} householdId={householdId} name={name} several={names.length > 1} />
                ))}
            </Stack>
        </section>
    );
}

function OneName({ householdId, name, several }: { householdId: string; name: string; several: boolean }) {
    const q = useTaxonByName(name);
    if (q.loading && !q.data) return <Spinner size="sm" />;
    if (!q.data) {
        return (
            <p className="muted">
                <i>{name}</i>: {q.error ? "iNaturalist couldn't be reached." : "iNaturalist doesn't list this exact name."}
            </p>
        );
    }
    const t = q.data;
    const written = botanicalName(t.name, t.rank);
    const title = italicRank(t.rank) ? <i>{written}</i> : written;
    const ladder = <TaxonLadder classification={fullClassification(t)} name={written} inatId={t.inatId} />;
    return (
        <div className="crop-taxon">
            {several ? (
                <details>
                    <summary>
                        {title}
                        {t.commonName ? <span className="muted"> · {t.commonName}</span> : null}
                    </summary>
                    {ladder}
                </details>
            ) : (
                ladder
            )}
            <Link to={`/h/${householdId}/plants/library/${t.inatId}`} className="link">
                {t.children.length > 0 ? 'Subspecies, varieties and photos' : 'Photos and more'} for {title}
            </Link>
        </div>
    );
}
