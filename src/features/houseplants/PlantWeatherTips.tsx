import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { useForecast, useWeatherPlace } from '../weather/weatherApi';
import { useHouseplants } from './houseplantApi';
import { careGuide, guideFor } from './houseplantCare';
import { plantName } from './houseplantMath';
import { namesText, plantWeatherTips, type PlantTip } from './plantWeather';
import { localDay } from '../../lib/dates';

/** Weather advice for the household's growing houseplants, from the forecast at the household's place. */
function usePlantWeather(householdId: string): { tips: PlantTip[]; hasPlace: boolean; place: string | null } {
    const { plants, care } = useHouseplants(householdId);
    const where = useWeatherPlace(householdId);
    const growing = useMemo(() => plants.filter((p) => p.status === 'growing'), [plants]);
    const lat = growing.length ? (where.data?.lat ?? null) : null;
    const lon = growing.length ? (where.data?.lon ?? null) : null;
    const { periods, place } = useForecast(lat, lon);
    const today = localDay();
    const tips = useMemo(() => {
        const watering = new Set(care.filter((c) => c.kind === 'water' && c.active).map((c) => c.plant_id));
        const list = growing.map((p) => ({
            id: p.id,
            name: plantName(p),
            guide: careGuide(p.care_key) ?? guideFor(p.classification),
            waters: watering.has(p.id),
        }));
        return plantWeatherTips(periods, list, today);
    }, [growing, care, periods, today]);
    return { tips, hasPlace: lat !== null, place };
}

interface Props {
    householdId: string;
    /** Only the advice about this plant, without naming it. */
    plantId?: string;
    /** On the overview: warnings only, one line each. */
    compact?: boolean;
}

/** "Plant weather": advice from the forecast for the household's houseplants. */
export function PlantWeatherTips({ householdId, plantId, compact = false }: Props) {
    const { tips, hasPlace, place } = usePlantWeather(householdId);
    const shown = tips.filter((t) => (!plantId || t.plantIds.includes(plantId)) && (!compact || t.tone === 'warn'));

    if (compact) {
        if (!shown.length) return null;
        return (
            <ul className="list-reset plant-weather plant-weather--compact" aria-label="Weather for your houseplants">
                {shown.map((t) => (
                    <li key={t.key} className="plant-weather__tip plant-weather__tip--warn">
                        <strong>{t.title}.</strong> {t.key === 'freeze' ? 'Move houseplants back from cold windows' : t.key === 'heat' ? 'Check thirsty houseplants early' : 'Bring in houseplants that are outside'}:{' '}
                        {namesText(t.plantNames.slice(0, 3))}
                        {t.plantNames.length > 3 ? ` and ${t.plantNames.length - 3} more` : ''}.{' '}
                        <Link to={`/h/${householdId}/plants`} className="link">
                            More
                        </Link>
                    </li>
                ))}
            </ul>
        );
    }

    return (
        <section className="today-section plant-weather-section" aria-labelledby={plantId ? 'plant-weather-one' : 'plant-weather'}>
            <div className="today-section__head">
                <h3
                    id={plantId ? 'plant-weather-one' : 'plant-weather'}
                    className="today-section__title"
                    // Named as written: the section points at this heading, and the drawn
                    // capitals would otherwise be its name.
                    aria-label="Plant weather"
                >
                    Plant weather
                </h3>
                {place && <span className="muted plant-weather__place">Forecast for {place}</span>}
            </div>
            {!hasPlace ? (
                <p className="muted">
                    Add the household's ZIP code in{' '}
                    <Link className="link" to="/account?tab=household">
                        your profile
                    </Link>{' '}
                    (Hosts) for advice from the forecast: cold nights, heat, dry air and grey spells.
                </p>
            ) : shown.length === 0 ? (
                <p className="muted">Nothing in the forecast to change {plantId ? "this plant's" : 'their'} care for the next couple of days.</p>
            ) : (
                <ul className="list-reset plant-weather">
                    {shown.map((t) => (
                        <li key={t.key} className={cn('plant-weather__tip', t.tone === 'warn' && 'plant-weather__tip--warn')}>
                            <strong className="plant-weather__title">{t.title}</strong>
                            <span>{t.body}</span>
                            {!plantId && <span className="plant-weather__plants">{namesText(t.plantNames)}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
