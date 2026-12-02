import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { shiftDays, todayIso } from './choreUtils';
import { useChoreBoard } from './useChoreBoard';

export function ChoresTile({ householdId }: { householdId: string }) {
    // Same cached data as the Chores page, so marking a chore done there updates this
    const board = useChoreBoard(householdId);
    const me = board.myPersonId;

    const from = todayIso();
    const to = shiftDays(from, 6);
    const inWindow = (due: string | null) => due === null || (due >= from && due <= to);

    const scheduled = board.assignments.filter(
        (a) => a.person_id === me && a.status === 'scheduled' && inWindow(a.due_on),
    ).length;
    const urgent = board.oneOffs.filter(
        (o) => o.assigned_to === me && o.status === 'open' && inWindow(o.due_on),
    ).length;
    const count = scheduled + urgent;

    let line = 'Loading…';
    if (board.error) line = "Chores couldn't be loaded.";
    else if (!board.loading) {
        line = count === 0 ? 'Nothing on your list this week.' : `${count} chore${count === 1 ? '' : 's'} for you this week.`;
    }

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Household</p>
                <h3>Chores</h3>
                <p className="muted">{line}</p>
                <Link to={`/h/${householdId}/chores`} className="link">
                    Open chores →
                </Link>
            </Stack>
        </Card>
    );
}
