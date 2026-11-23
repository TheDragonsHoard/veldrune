import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchChoreAssignments } from './choreApi';
import { shiftDays, todayIso } from './choreUtils';

export function ChoresTile({ householdId }: { householdId: string }) {
    const [count, setCount] = useState<number | null>(null);

    useEffect(() => {
        let active = true;

        Promise.all([fetchChoreAssignments(householdId), fetchMyPersonId()])
            .then(([assignments, me]) => {
                if (!active) return;
                const from = todayIso();
                const to = shiftDays(from, 6);
                const mine = assignments.filter(
                    (a) =>
                        a.person_id === me &&
                        a.status === 'scheduled' &&
                        (a.due_on === null || (a.due_on >= from && a.due_on <= to)),
                );
                setCount(mine.length);
            })
            .catch(() => {
                if (active) setCount(null);
            });

        return () => {
            active = false;
        };
    }, [householdId]);

    let line = 'Loading…';
    if (count === 0) line = 'Nothing on your list this week.';
    if (count !== null && count > 0) line = `${count} chore${count === 1 ? '' : 's'} for you this week.`;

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
