import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { fetchListItems, fetchLists, isPrivate } from './listsApi';

/** How many lists the tile names before summarizing the rest. */
const TILE_LIMIT = 4;

interface ListSummary {
    id: string;
    name: string;
    open: number;
    private: boolean;
}

export function ListsTile({ householdId }: { householdId: string }) {
    const [summaries, setSummaries] = useState<ListSummary[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            const lists = await fetchLists(householdId);
            const items = await fetchListItems(lists.map((l) => l.id));
            return lists.map((list) => ({
                id: list.id,
                name: list.name,
                open: items.filter((i) => i.list_id === list.id && !i.checked_at).length,
                private: isPrivate(list),
            }));
        })()
            .then((rows) => {
                if (active) setSummaries(rows);
            })
            .catch(() => {
                if (active) setFailed(true);
            });
        return () => {
            active = false;
        };
    }, [householdId]);

    const shown = summaries?.slice(0, TILE_LIMIT) ?? [];
    const more = summaries ? summaries.length - shown.length : 0;

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Shared</p>
                <h3>Lists</h3>

                {failed ? (
                    <p className="muted">Lists couldn't be loaded.</p>
                ) : summaries === null ? (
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
