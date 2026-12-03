import { Alert } from '../../components/ui';
import { useProfiles } from './healthApi';
import { householdGardenNotes } from './tailor';

/**
 * On a crop page: what this crop means for the household's health, from the
 * conditions the viewer may see (their own, and ones others have shared).
 */
export function GardenHealthNote({ householdId, cropKey }: { householdId: string; cropKey: string }) {
    const { profiles } = useProfiles(householdId);
    const notes = householdGardenNotes(profiles).get(cropKey) ?? [];
    if (notes.length === 0) return null;
    const caution = notes.some((n) => n.kind === 'caution');
    return (
        <Alert tone={caution ? 'info' : 'success'}>
            <span className="garden-health">
                <strong>For your household's health</strong>
                {notes.map((n) => (
                    <span key={`${n.person.personId}-${n.condition}`}>
                        {n.person.isSelf ? 'You' : n.person.name} ({n.condition.toLowerCase()}): {n.kind === 'caution' ? 'take care. ' : 'a good choice. '}
                        {n.why}.
                    </span>
                ))}
                <span className="muted">General guidance, not medical advice.</span>
            </span>
        </Alert>
    );
}
