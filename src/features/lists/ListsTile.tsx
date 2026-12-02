import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { isPrivate } from './listsApi';
import { useLists } from './useLists';

/** How many lists the tile names before summarizing the rest. */
const TILE_LIMIT = 4;

export function ListsTile({ householdId }: { householdId: string }) {
    // Same cached data as the Lists page, so checking items off there updates this
    const { lists, items, loading, error } = useLists(householdId);

    const summaries = lists.map((list) => ({
        id: list.id,
        name: list.name,
        open: items.filter((i) => i.list_id === list.id && !i.checked_at).length,
        private: isPrivate(list),
    }));
    const shown = summaries.slice(0, TILE_LIMIT);
    const more = summaries.length - shown.length;

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Shared</p>
                <h3>Lists</h3>

                {error ? (
                    <p className="muted">Lists couldn't be loaded.</p>
                ) : loading ? (
                    <p className="muted">Loading…</p>
                ) : summaries.length === 0 ? (
                    <p className="muted">No lists yet. Make one for packing, errands, gift ideas, anything.</p>
                ) : (
                    <ul className="list-reset lists-tile">
                        {shown.map((list) => (
                            <li key={list.id} className="lists-tile__row">
                                <Link to={`/h/${householdId}/lists?list=${list.id}`} className="link">
                                    {list.name}
                                </Link>
                                {list.private && <span className="list-tab__private">private</span>}
                                <span className="muted">
                                    {list.open === 0 ? 'all done' : `${list.open} open`}
                                </span>
                            </li>
                        ))}
                        {more > 0 && <li className="muted">and {more} more</li>}
                    </ul>
                )}

                <Link to={`/h/${householdId}/lists`} className="link">
                    Open lists →
                </Link>
            </Stack>
        </Card>
    );
}
