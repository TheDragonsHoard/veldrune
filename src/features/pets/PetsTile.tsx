import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { usePets } from './usePets';

export function PetsTile({ householdId }: { householdId: string }) {
    const data = usePets(householdId);

    const dow = new Date().getDay();
    const due = data.routines.filter(
        (r) => r.active && (r.frequency === 'daily' || (r.weekdays ?? []).includes(dow)),
    );
    const open = due.filter((r) => !data.logs.some((l) => l.routine_id === r.id)).length;

    let line = 'Loading…';
    if (!data.loading) {
        if (data.pets.length === 0) line = 'Set up your pets and their routines.';
        else if (open === 0) line = 'Everything for the pets is done today.';
        else line = `${open} pet task${open === 1 ? '' : 's'} left today.`;
    }

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Home</p>
                <h3>Pets</h3>
                <p className="muted">{line}</p>
                <Link to={`/h/${householdId}/pets`} className="link">
                    Open pets →
                </Link>
            </Stack>
        </Card>
    );
}
