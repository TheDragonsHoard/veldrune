import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShareDialog } from '../messages/ShareDialog';
import { RefreshIcon } from '../../components/icons';
import { Alert, Button, IconButton, NoticeBar, Page, Row, RowList, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { disclosureVariants } from '../../lib/motion';
import { useTimedNotice, type Notice } from '../../lib/useTimedNotice';
import { AddEventForm } from './AddEventForm';
import {
    deleteEvent,
    syncMyGoogleCalendar,
    type PullResult,
    type PushResult,
} from './calendarApi';
import { fetchCalendarStatus, type CalendarStatus } from './calendarSyncApi';
import {
    dayKey,
    formatDayLabel,
    formatEventTime,
    getMonthCells,
    groupEventsByDay,
    startOfMonth,
} from './calendarUtils';
import { DisconnectCalendarButton } from './DisconnectCalendarButton';
import { HostCalendarBar } from './HostCalendarBar';
import { calendarLines, MEAL_LABELS } from '../meals/mealMath';
import { useMeals } from '../meals/mealsApi';
import { MonthGrid } from './MonthGrid';
import { useEvents } from './useEvents';
import { useForecast, useWeatherPlace } from '../weather/weatherApi';
import { dailyForecast } from '../weather/weatherMath';

interface CalendarPanelProps {
    householdId: string;
}

const connectNotices: Record<string, Notice> = {
    connected: { tone: 'success', text: 'Google Calendar connected. Its events will appear shortly.' },
    denied: { tone: 'info', text: 'Connection cancelled. Nothing was changed.' },
    error: { tone: 'error', text: "The connection didn't complete. Please try again." },
};

function summarizePull(result: PullResult): string {
    const parts: string[] = [];
    if (result.created) parts.push(`${result.created} new`);
    if (result.updated) parts.push(`${result.updated} updated`);
    if (result.removed) parts.push(`${result.removed} removed`);
    if (result.pushed) parts.push(`${result.pushed} sent to Google`);
    return parts.length ? `Calendar updated: ${parts.join(', ')}.` : 'Calendar is up to date.';
}

export function CalendarPanel({ householdId }: CalendarPanelProps) {
    const {
        events,
        myPersonId,
        isAdmin,
        canManageContent,
        loading,
        error,
        refresh,
    } = useEvents(householdId);

    const [searchParams, setSearchParams] = useSearchParams();
    const connectMessage = useTimedNotice(5000);
    const showConnectMessage = connectMessage.show;
    const syncMessage = useTimedNotice(3000);

    // The signed-in user's Google connection, or null. A failed check counts as not connected.
    const { data: status, refresh: loadStatus } = useAsyncData<CalendarStatus | null>(['calendar-status'], fetchCalendarStatus);
    const [syncing, setSyncing] = useState(false);
    const showSyncMessage = syncMessage.show;

    const [today] = useState(() => new Date());
    const todayKey = dayKey(today);
    const [month, setMonth] = useState(() => startOfMonth(today));
    const [selectedDate, setSelectedDate] = useState(() => today);
    const selectedKey = dayKey(selectedDate);

    // A shared event card opens /h/:id/calendar?event=: show the day it's on
    const eventParam = searchParams.get('event');
    const [shownEvent, setShownEvent] = useState<string | null>(null);
    if (eventParam && eventParam !== shownEvent) {
        const found = events.find((e) => e.id === eventParam);
        if (found) {
            setShownEvent(eventParam);
            const day = new Date(found.starts_at);
            const at = found.all_day ? new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) : day;
            setSelectedDate(at);
            setMonth(startOfMonth(at));
        }
    }

    const [showForm, setShowForm] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const eventsByDay = useMemo(() => groupEventsByDay(events), [events]);

    // Planned meals (meals_phase36.sql) for the days the month grid shows. They're
    // not events, so they're never sent to Google.
    const cells = getMonthCells(month);
    const { meals } = useMeals(householdId, cells[0].key, cells[cells.length - 1].key);
    const mealDays = useMemo(() => new Set(meals.map((m) => m.day)), [meals]);

    // The household's weather for the days the grid shows (the garden's place)
    const weatherPlace = useWeatherPlace(householdId);
    const { periods: forecastPeriods } = useForecast(
        weatherPlace.data?.lat ?? null,
        weatherPlace.data?.lon ?? null,
    );
    const weatherByDay = useMemo(
        () => new Map(dailyForecast(forecastPeriods).map((day) => [day.key, day])),
        [forecastPeriods],
    );
    const selectedMeals = calendarLines(meals, selectedKey);
    const selectedEvents = eventsByDay.get(selectedKey) ?? [];
    const connected = status !== null;

    /** The Refresh button: pulls the connected Google calendar, reloads events, and confirms briefly. */
    async function syncNow() {
        setSyncing(true);
        try {
            if (connected) {
                const result = await syncMyGoogleCalendar();
                showSyncMessage({ tone: 'success', text: summarizePull(result) });
                // The Host bar's "Last synced" line is this same pull
                await loadStatus();
            } else {
                showSyncMessage({ tone: 'info', text: 'Events are up to date.' });
            }
            await refresh();
        } catch (err) {
            showSyncMessage({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setSyncing(false);
        }
    }

    // Sync quietly once the connection is known. Only a failure is shown.
    useEffect(() => {
        if (!connected) return;
        let active = true;
        syncMyGoogleCalendar()
            .then(async () => {
                if (!active) return;
                // Snapshot first, then reload: the bar's "Last synced" line moves with the pull
                await loadStatus();
                if (active) await refresh();
            })
            .catch((err: unknown) => {
                if (active) showSyncMessage({ tone: 'error', text: getErrorMessage(err) });
            });
        return () => {
            active = false;
        };
    }, [connected, loadStatus, refresh, showSyncMessage]);

    // Show the Google redirect result, then clear it from the URL
    useEffect(() => {
        const outcome = searchParams.get('calendar');
        if (!outcome) return;

        showConnectMessage(connectNotices[outcome] ?? connectNotices.error);

        const next = new URLSearchParams(searchParams);
        next.delete('calendar');
        setSearchParams(next, { replace: true });
    }, [searchParams, setSearchParams, showConnectMessage]);

    function handleSelect(date: Date) {
        setSelectedDate(date);
        setMonth(startOfMonth(date));
    }

    async function handleCalendarChanged() {
        await loadStatus();
        await refresh();
    }

    async function handleDelete(id: string) {
        setDeletingId(id);
        setActionError(null);
        try {
            await deleteEvent(id);
            await refresh();
        } catch (err) {
            setActionError(getErrorMessage(err));
            await refresh();
        } finally {
            setDeletingId(null);
        }
    }

    async function handleCreated(push: PushResult) {
        setShowForm(false);
        if (push.status === 'synced') {
            syncMessage.show({ tone: 'success', text: 'Event saved and added to Google Calendar.' });
        } else if (push.status === 'error') {
            syncMessage.show({
                tone: 'info',
                text: "Event saved. It couldn't reach Google Calendar yet and will be sent on the next sync.",
            });
        }
        await refresh();
    }

    return (
        <Page
            eyebrow="Shared calendar"
            title="Calendar"
            purpose="Everything the household has planned, and the days ahead."
            frame="read"
            actions={
                <>
                    <IconButton
                        label="Refresh calendar"
                        size="md"
                        icon={<RefreshIcon />}
                        spinning={syncing}
                        disabled={syncing}
                        onClick={() => void syncNow()}
                    />

                    <Button variant="secondary" size="sm" onClick={() => setShowForm((open) => !open)}>
                        {showForm ? 'Close' : 'Add event'}
                    </Button>

                    {isAdmin && connected && (
                        <DisconnectCalendarButton
                            onDisconnected={handleCalendarChanged}
                            onError={(text) => syncMessage.show({ tone: 'error', text })}
                        />
                    )}
                </>
            }
        >
            {isAdmin && <HostCalendarBar status={status} />}

                <AnimatePresence initial={false}>
                    {showForm && (
                        <m.div
                            key="event-form"
                            className="section"
                            variants={disclosureVariants}
                            initial="initial"
                            animate="animate"
                            exit="exit"
                        >
                            <div className="section-head">
                                <h2 className="section-head__title">Add an event</h2>
                                <span className="section-head__figure">New</span>
                            </div>
                            <AddEventForm householdId={householdId} onCreated={handleCreated} />
                        </m.div>
                    )}
                </AnimatePresence>

                <NoticeBar notice={connectMessage.notice} onDismiss={connectMessage.clear} />
                <NoticeBar notice={syncMessage.notice} onDismiss={syncMessage.clear} />
                {error && <Alert tone="error">{error}</Alert>}

                <MonthGrid
                    month={month}
                    selectedKey={selectedKey}
                    todayKey={todayKey}
                    eventsByDay={eventsByDay}
                    mealDays={mealDays}
                    weatherByDay={weatherByDay}
                    onMonthChange={setMonth}
                    onSelect={handleSelect}
                    onToday={() => handleSelect(today)}
                />
                <p className="muted section__note">Weather in the grid from the National Weather Service.</p>

                <section className="section day-panel" aria-label="Events on the selected day">
                    <div className="section-head">
                        <h2 className="section-head__title">{formatDayLabel(selectedDate)}</h2>
                    </div>

                    {actionError && <Alert tone="error">{actionError}</Alert>}

                    {selectedMeals.length > 0 && (
                        <RowList label="Meals planned">
                            {selectedMeals.map(({ meal, item }) => (
                                <Row
                                    key={item.id}
                                    title={
                                        item.recipe_id ? (
                                            <Link to={`/h/${householdId}/kitchen/${item.recipe_id}`} className="link">
                                                {item.title}
                                            </Link>
                                        ) : (
                                            <Link to={`/h/${householdId}/kitchen?tab=meals&week=${selectedKey}`} className="link">
                                                {item.title}
                                            </Link>
                                        )
                                    }
                                    meta={MEAL_LABELS[meal]}
                                />
                            ))}
                        </RowList>
                    )}

                    {loading ? (
                        <div className="center">
                            <Spinner />
                        </div>
                    ) : selectedEvents.length === 0 ? (
                        selectedMeals.length > 0 ? null : (
                            <p className="muted">Nothing on this day.</p>
                        )
                    ) : (
                        <RowList label="Events">
                            {selectedEvents.map((event) => (
                                <Row
                                    key={event.id}
                                    className={event.id === eventParam ? 'ledger-row--current' : undefined}
                                    title={event.title}
                                    meta={formatEventTime(event)}
                                    actions={
                                        <>
                                            <ShareDialog kind="event" id={event.id} title={event.title} />
                                            {(event.created_by === myPersonId || canManageContent) && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    loading={deletingId === event.id}
                                                    onClick={() => handleDelete(event.id)}
                                                >
                                                    Delete
                                                </Button>
                                            )}
                                        </>
                                    }
                                />
                            ))}
                        </RowList>
                    )}
                </section>
        </Page>
    );
}
