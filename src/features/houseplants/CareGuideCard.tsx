import { Alert, Stack } from '../../components/ui';
import type { HouseholdPet } from '../garden/gardenApi';
import { LIGHT_LABELS, type CareGuide } from './houseplantCare';
import { describeEveryDays } from './houseplantMath';

const SAFETY: Record<string, string> = { safe: 'Non-toxic', toxic: 'Toxic', unknown: 'Not listed' };
const HUMIDITY: Record<string, string> = { low: 'Dry air is fine', average: 'Ordinary room humidity', high: 'Likes humid air (50% or more)' };

/** The care guide for a plant, with a banner when it's harmful to the household's own pets. */
export function CareGuideCard({ guide, pets }: { guide: CareGuide; pets: HouseholdPet[] }) {
    const risky = pets.filter((p) => (p.species === 'dog' && guide.dogs === 'toxic') || (p.species === 'cat' && guide.cats === 'toxic'));
    return (
        <section className="section crop-card">
            <div className="section-head">
                <h2 className="section-head__title">Care guide: {guide.name}</h2>
            </div>
            <Stack gap="sm">
                {risky.length > 0 && (
                    <Alert tone="error">
                        <strong>Toxic for {risky.map((p) => p.name).join(' and ')}.</strong> {guide.petNote} If a pet eats some, call your vet or the ASPCA Animal Poison
                        Control Center at (888) 426-4435.
                    </Alert>
                )}
                <dl className="care-guide">
                    <div>
                        <dt>Light</dt>
                        <dd>
                            {LIGHT_LABELS[guide.light]}
                            {guide.tolerates ? `; manages in ${LIGHT_LABELS[guide.tolerates].toLowerCase()}` : ''}
                        </dd>
                    </div>
                    <div>
                        <dt>Water</dt>
                        <dd>
                            {guide.water} <span className="muted">(About {describeEveryDays(guide.waterDays).toLowerCase()} in summer; less in winter.)</span>
                        </dd>
                    </div>
                    <div>
                        <dt>Humidity</dt>
                        <dd>
                            {HUMIDITY[guide.humidity]}
                            {guide.mist ? '; mist it' : ''}
                        </dd>
                    </div>
                    <div>
                        <dt>Temperature</dt>
                        <dd>Keep above {guide.minTemp}°F</dd>
                    </div>
                    <div>
                        <dt>Feeding</dt>
                        <dd>{guide.feeding}</dd>
                    </div>
                    <div>
                        <dt>Potting</dt>
                        <dd>
                            {guide.soil}
                            {guide.repotYears > 0 ? ` Repot about every ${guide.repotYears === 1 ? 'year' : `${guide.repotYears} years`}.` : ''}
                        </dd>
                    </div>
                    <div>
                        <dt>Pests</dt>
                        <dd>{guide.pests}</dd>
                    </div>
                    <div>
                        <dt>Cats and dogs</dt>
                        <dd>
                            Cats: {SAFETY[guide.cats]} · Dogs: {SAFETY[guide.dogs]}
                            {guide.petNote ? `. ${guide.petNote}` : ''}
                        </dd>
                    </div>
                </dl>
                <p className="muted crop-tip">Tip: {guide.tip}</p>
            </Stack>
        </section>
    );
}
