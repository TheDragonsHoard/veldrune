import * as Popover from '@radix-ui/react-popover';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SettingsIcon } from '../../components/icons';
import { Alert, Card, IconButton, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { useAccess } from '../members';
import { logRoutine, TIME_LABELS } from '../pets/petsApi';
import { usePets } from '../pets/usePets';
import { setChoreDone } from './choreApi';
import { formatDue, shiftDays, todayIso } from './choreUtils';
import { saveChoreViewSettings, useChoreViewSettings, type ChoreViewSettings } from './choreViewApi';
import { cardItems, petTasksForDay, type CardItem } from './myChores';
import { setOneOffDone } from './oneOffApi';
import { useChoreBoard } from './useChoreBoard';

/** More than this and the rest are a link to the Chores page. */
const MAX_SHOWN = 7;

/**
 * The overview's chores card (owner, Dec 2, 2026): your chores for the week
 * and today's pet tasks nobody has been given yet, ticked off right here.
 * Everyone's chores are on the Chores page; the Host can choose to see them
 * here instead, and to be told when things are done.
 */
export function ChoresTile({ householdId }: { householdId: string }) {
    // The same cached data as the Chores and Pets pages, so ticking either place updates both
    const board = useChoreBoard(householdId);
    const pets = usePets(householdId);
    const access = useAccess(householdId);
    const isHost = access.can('manage_household');
    const view = useChoreViewSettings(householdId);
    const showAll = isHost && view.settings.showAll;

    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [justDone, setJustDone] = useState<string | null>(null);

    const today = todayIso();
    const titles = useMemo(() => new Map(board.definitions.map((d) => [d.id, d.title])), [board.definitions]);
    const names = useMemo(() => new Map(board.members.map((m) => [m.person_id, m.display_name])), [board.members]);

    const items = useMemo(() => {
        const petTasks = petTasksForDay(pets.routines, pets.pets, pets.logs, pets.pushedToday, new Date(`${today}T00:00:00`).getDay());
        return cardItems({
            assignments: board.assignments,
            oneOffs: board.oneOffs,
            titles,
            petTasks,
            routineTimes: new Map(pets.routines.map((r) => [r.id, r.time_of_day])),
            me: board.myPersonId,
            showAll,
            today,
            until: shiftDays(today, 6),
        });
    }, [board.assignments, board.oneOffs, board.myPersonId, titles, pets.routines, pets.pets, pets.logs, pets.pushedToday, showAll, today]);

    const nowItems = items.filter((i) => i.now);
    const laterItems = items.filter((i) => !i.now);
    const shownNow = nowItems.slice(0, MAX_SHOWN);
    const shownLater = laterItems.slice(0, Math.max(0, MAX_SHOWN - shownNow.length));
    const hidden = items.length - shownNow.length - shownLater.length;

    async function tick(item: CardItem) {
        setBusyKey(item.key);
        setError(null);
        try {
            if (item.kind === 'pet') await logRoutine(item.id, today, null, false);
            else if (item.kind === 'pushed') await setOneOffDone(item.id, true);
            else await setChoreDone(item.id, true);
            setJustDone(item.title);
            // A pet task done may finish a pushed chore, and the other way round
            await Promise.all([board.refresh(), pets.refresh()]);
        } catch (err) {
            const message = getErrorMessage(err);
            setError(message.includes('ALREADY_LOGGED') ? 'Someone already did that one today.' : message);
            await pets.refresh();
        } finally {
            setBusyKey(null);
        }
    }

    function whoFor(item: CardItem): string | null {
        if (item.personId === null) return 'Anyone';
        if (item.personId === board.myPersonId) return showAll ? 'You' : null;
        return names.get(item.personId) ?? 'Someone';
    }

    function renderItem(item: CardItem) {
        const who = whoFor(item);
        return (
            <li key={item.key} className={cn('my-chore', item.overdue && 'my-chore--overdue', item.kind === 'pet' && 'my-chore--pet')}>
                <label className="my-chore__main">
                    <input
                        type="checkbox"
                        // Ticked at once; the item leaves the list when the save is confirmed
                        checked={busyKey === item.key}
                        disabled={busyKey !== null}
                        onChange={() => void tick(item)}
                        aria-label={`Mark ${item.title} done`}
                    />
                    <span className="my-chore__text">
                        <span className="my-chore__title">{item.title}</span>
                        {item.overdue && <span className="my-chore__late">Late, from {formatDue(item.due)}</span>}
                        {(!item.now || (item.timeOfDay && item.timeOfDay !== 'anytime')) && (
                            <span className="muted my-chore__when">
                                {[!item.now ? formatDue(item.due) : null, item.timeOfDay && item.timeOfDay !== 'anytime' ? TIME_LABELS[item.timeOfDay] : null]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                        )}
                    </span>
                </label>
                {who && <span className="muted my-chore__who">{who}</span>}
            </li>
        );
    }

    const loading = board.loading || pets.loading;
    const loadError = board.error ?? pets.error;

    return (
        <Card elevated>
            <Stack gap="sm">
                <div className="my-chores__head">
                    <div>
                        <p className="eyebrow">{showAll ? 'Household' : 'Just for you'}</p>
                        <h3>{showAll ? "Everyone's chores" : 'Your chores'}</h3>
                    </div>
                    {isHost && <ChoreViewMenu householdId={householdId} settings={view.settings} onChange={(next) => view.setData(() => next)} onFailed={view.refresh} />}
                </div>

                {loadError ? (
                    <p className="muted">Chores couldn't be loaded.</p>
                ) : loading ? (
                    <p className="muted">Loading…</p>
                ) : items.length === 0 ? (
                    <p className="muted">{showAll ? "Nothing left on anyone's list this week." : 'Nothing on your list this week.'}</p>
                ) : (
                    <>
                        {shownNow.length > 0 && (
                            <section className="my-chores__group" aria-label="Today">
                                <h4 className="chore-group__label">Today</h4>
                                <ul className="list-reset my-chores__list">{shownNow.map(renderItem)}</ul>
                            </section>
                        )}
                        {shownLater.length > 0 && (
                            <section className="my-chores__group" aria-label="Later this week">
                                <h4 className="chore-group__label">Later this week</h4>
                                <ul className="list-reset my-chores__list">{shownLater.map(renderItem)}</ul>
                            </section>
                        )}
                        {hidden > 0 && <p className="muted">And {hidden} more on the Chores page.</p>}
                    </>
                )}

                {error && <Alert tone="error">{error}</Alert>}
                {justDone && !error && (
                    <p className="muted my-chores__done" role="status">
                        Done: {justDone}.
                    </p>
                )}

                <Link to={`/h/${householdId}/chores`} className="link">
                    {showAll ? 'Open chores →' : "Everyone's chores →"}
                </Link>
            </Stack>
        </Card>
    );
}

interface ChoreViewMenuProps {
    householdId: string;
    settings: ChoreViewSettings;
    /** Shows the choice at once, before it's saved. */
    onChange: (next: ChoreViewSettings) => void;
    /** Reloads the saved choice when saving fails. */
    onFailed: () => Promise<void>;
}

/** The Host's choices for this card, saved for them only. */
function ChoreViewMenu({ householdId, settings, onChange, onFailed }: ChoreViewMenuProps) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save(next: ChoreViewSettings) {
        setBusy(true);
        setError(null);
        onChange(next);
        try {
            await saveChoreViewSettings(householdId, next);
        } catch (err) {
            setError(getErrorMessage(err));
            await onFailed();
        } finally {
            setBusy(false);
        }
    }

    return (
        <Popover.Root>
            <Popover.Trigger asChild>
                <IconButton label="Chores card settings" icon={<SettingsIcon />} size="sm" />
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Content className="price-panel popover" aria-label="Chores card settings" align="end" sideOffset={6} collisionPadding={12}>
                    <Stack gap="sm">
                        <p className="field__label">Only you see these, as the Host.</p>
                        <fieldset className="my-chores__choice" disabled={busy}>
                            <legend className="sr-only">Show on this card</legend>
                            <label className="share-option">
                                <input
                                    type="radio"
                                    name="choreView"
                                    checked={!settings.showAll}
                                    onChange={() => void save({ ...settings, showAll: false })}
                                />
                                <span>Mine, and pet tasks nobody has yet</span>
                            </label>
                            <label className="share-option">
                                <input
                                    type="radio"
                                    name="choreView"
                                    checked={settings.showAll}
                                    onChange={() => void save({ ...settings, showAll: true })}
                                />
                                <span>Everyone's chores</span>
                            </label>
                        </fieldset>
                        <label className="share-option">
                            <input
                                type="checkbox"
                                checked={settings.notifyDone}
                                disabled={busy}
                                onChange={(e) => void save({ ...settings, notifyDone: e.target.checked })}
                            />
                            <span>Tell me when chores and pet tasks are done</span>
                        </label>
                        {error && <p className="field__error">{error}</p>}
                    </Stack>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
