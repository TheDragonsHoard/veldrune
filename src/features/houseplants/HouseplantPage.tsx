import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeftIcon } from '../../components/icons';
import { Alert, Card, Spinner, Stack } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useHouseholdPets } from '../garden/gardenApi';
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
            <Stack gap="md">
                {back}
                <Alert tone="error">{error ?? "That houseplant isn't here. It may have been deleted."}</Alert>
            </Stack>
        );
    }

    const guide = careGuide(plant.care_key) ?? guideFor(plant.classification);
    const routines = care.filter((c) => c.plant_id === plant.id).sort((a, b) => a.next_due.localeCompare(b.next_due));
    const history = log.filter((l) => l.plant_id === plant.id);

    return (
        <Stack gap="lg">
            {back}
            <PlantHeader householdId={householdId} plant={plant} photos={photos} links={links} />
            <PlantPhotos householdId={householdId} plant={plant} photos={photos} links={links} />
            <div className="crop-grid">
                <RoutinesCard householdId={householdId} plant={plant} routines={routines} />
                {plant.status === 'growing' && (
                    <Card elevated className="crop-card">
                        <PlantWeatherTips householdId={householdId} plantId={plant.id} />
                    </Card>
                )}
                <ClassificationCard householdId={householdId} plant={plant} />
                <HistoryCard householdId={householdId} plant={plant} history={history} routines={routines} />
                {guide ? (
                    <CareGuideCard guide={guide} pets={pets} />
                ) : (
                    <Card elevated className="crop-card">
                        <Stack gap="sm">
                            <h3>Care guide</h3>
                            <p className="muted">Veldrune's care guide doesn't cover this plant yet. Its routines can still be set to suit it.</p>
                        </Stack>
                    </Card>
                )}
            </div>
        </Stack>
    );
}
