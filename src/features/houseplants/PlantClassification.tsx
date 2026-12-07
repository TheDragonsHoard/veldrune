import { Link } from 'react-router-dom';
import { Stack } from '../../components/ui';
import { botanicalName } from '../garden/taxonomy/plantTaxa';
import { TaxonLadder } from '../garden/taxonomy/TaxonLadder';
import type { Houseplant } from './houseplantApi';

/** The plant's full classification, and a link to its species page. */
export function ClassificationCard({ householdId, plant }: { householdId: string; plant: Houseplant }) {
    const written = botanicalName(plant.scientific_name, plant.rank ?? '');
    return (
        <section className="section crop-card">
            <div className="section-head">
                <h2 className="section-head__title">Classification</h2>
            </div>
            <Stack gap="sm">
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
        </section>
    );
}
