import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeftIcon } from '../../components/icons';
import { Alert, Page, Spinner } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useHouseholdPets } from '../garden/gardenApi';
import { botanicalName, rankLabel } from '../garden/taxonomy/plantTaxa';
import { CareGuideCard } from './CareGuideCard';
import { ClassificationCard } from './PlantClassification';
import { HistoryCard } from './PlantHistory';
import { PlantHeader } from './PlantHeader';
import { PlantPhotos } from './PlantPhotos';
import { PlantWeatherTips } from './PlantWeatherTips';
import { RoutinesCard } from './PlantRoutines';
import { usePlantPhotoLinks } from './plantPhotosApi';
import { useHouseplants } from './houseplantApi';
import { careGuide, guideFor } from './houseplantCare';
import { plantName } from './houseplantMath';

export function HouseplantPage() {
    return <HouseholdShell>{(household) => <PlantPage householdId={household.id} />}</HouseholdShell>;
}

/**
 * One houseplant (/h/:id/plants/:plantId): what exactly it is, its
 * care routines with Done and the history, the care guide, and its details.
 */
function PlantPage({ householdId }: { householdId: string }) {
    const { plantId = '' } = useParams();
    const { plants, care, log, photos: allPhotos, loading, error } = useHouseplants(householdId);
    const pets = useHouseholdPets(householdId);
    const plant = plants.find((p) => p.id === plantId);
    const photos = useMemo(() => allPhotos.filter((p) => p.plant_id === plantId), [allPhotos, plantId]);
    const links = usePlantPhotoLinks(photos.map((p) => p.storage_path));

    const back = (
        <Link to={`/h/${householdId}/plants`} className="link garden-back">
            <ChevronLeftIcon /> Houseplants
        </Link>
    );

    if (loading && !plant) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (!plant) {
        return (
            <div className="page">
                {back}
                <Alert tone="error">{error ?? "That houseplant isn't here. It may have been deleted."}</Alert>
            </div>
        );
    }

    const guide = careGuide(plant.care_key) ?? guideFor(plant.classification);
    const routines = care.filter((c) => c.plant_id === plant.id).sort((a, b) => a.next_due.localeCompare(b.next_due));
    const history = log.filter((l) => l.plant_id === plant.id);
    const written = botanicalName(plant.scientific_name, plant.rank ?? '');

    return (
        <Page
            eyebrow={`Houseplant${plant.status === 'gone' ? ' · no longer with us' : ''}${plant.rank ? ` · ${rankLabel(plant.rank)}` : ''}`}
            title={plantName(plant)}
            purpose={
                <>
                    <i>{written}</i>
                    {plant.cultivar ? ` '${plant.cultivar}'` : ''}
                    {plant.authorship ? <span className="muted"> {plant.authorship}</span> : null}
                </>
            }
        >
            {back}
            <PlantHeader householdId={householdId} plant={plant} photos={photos} links={links} />
            <PlantPhotos householdId={householdId} plant={plant} photos={photos} links={links} />
            <div className="crop-grid plant-sections">
                <RoutinesCard householdId={householdId} plant={plant} routines={routines} />
                {plant.status === 'growing' && (
                    <section className="section crop-card">
                        <div className="section-head">
                            <h2 className="section-head__title">Weather</h2>
                        </div>
                        <PlantWeatherTips householdId={householdId} plantId={plant.id} />
                    </section>
                )}
                <ClassificationCard householdId={householdId} plant={plant} />
                <HistoryCard householdId={householdId} plant={plant} history={history} routines={routines} />
                {guide ? (
                    <CareGuideCard guide={guide} pets={pets} />
                ) : (
                    <section className="section crop-card">
                        <div className="section-head">
                            <h2 className="section-head__title">Care guide</h2>
                        </div>
                        <p className="muted">Veldrune's care guide doesn't cover this plant yet. Its routines can still be set to suit it.</p>
                    </section>
                )}
            </div>
        </Page>
    );
}
