import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshIcon } from '../../components/icons';
import { Alert, Button, Card, IconButton, NoticeBar, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { pageVariants, staggerContainer, staggerItem } from '../../lib/motion';
import { useTimedNotice, type Notice } from '../../lib/useTimedNotice';
import { AddEventForm } from './AddEventForm';
import { deleteEvent, syncMyGoogleCalendar, type PullResult } from './calendarApi';
import { fetchCalendarStatus, type CalendarStatus } from './calendarSyncApi';
import {
    dayKey,
    formatDayLabel,
    formatTimeRange,
    groupEventsByDay,
    startOfMonth,
} from './calendarUtils';
import { DisconnectCalendarButton } from './DisconnectCalendarButton';
import { EventShareMenu } from './EventShareMenu';
import { HostCalendarBar } from './HostCalendarBar';
import { MonthGrid } from './MonthGrid';
import { useEvents } from './useEvents';

const NO_SHARES = new Set<string>();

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
    return parts.length ? `Calendar updated: ${parts.join(', ')}.` : 'Calendar is up to date.';
}

export function CalendarPanel({ householdId }: CalendarPanelProps) {
    const {
        events,
        shares,
        members,
        myPersonId,
        isAdmin,
        canManageContent,
        loading,
        error,
        refresh,
    } = useEvents(householdId);

    const [searchParams, setSearchParams] = useSearchParams();
    const connectMessage = useTimedNotice(5000);
    const syncMessage = useTimedNotice(3000);

    const [status, setStatus] = useState<CalendarStatus | null>(null);
    const [syncing, setSyncing] = useState(false);

    const [today] = useState(() => new Date());
    const todayKey = dayKey(today);
    const [month, setMonth] = useState(() => startOfMonth(today));
    const [selectedDate, setSelectedDate] = useState(() => today);
    const selectedKey = dayKey(selectedDate);

    const [showForm, setShowForm] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const eventsByDay = useMemo(() => groupEventsByDay(events), [events]);
    const selectedEvents = eventsByDay.get(selectedKey) ?? [];
    const connected = status !== null;

    // Map each event id to the set of person ids it's shared with
    const sharedByEvent = useMemo(() => {
        const map = new Map<string, Set<string>>();
        for (const share of shares) {
            const set = map.get(share.event_id) ?? new Set<string>();
            set.add(share.person_id);
            map.set(share.event_id, set);
        }
        return map;
    }, [shares]);

    const loadStatus = useCallback(async () => {
        try {
            setStatus(await fetchCalendarStatus());
        } catch {
            setStatus(null);
        }
    }, []);

    /**
     * Pulls the connected Google calendar, then reloads events.
     * Automatic runs stay quiet on success. Manual runs confirm briefly.
     */
    const runSync = useCallback(
        async (manual: boolean) => {
            setSyncing(true);
            try {
                if (connected) {
                    const result = await syncMyGoogleCalendar();
                    if (manual) syncMessage.show({ tone: 'success', text: summarizePull(result) });
                } else if (manual) {
                    syncMessage.show({ tone: 'info', text: 'Events are up to date.' });
                }
                await refresh();
            } catch (err) {
                syncMessage.show({ tone: 'error', text: getErrorMessage(err) });
            } finally {
                setSyncing(false);
            }
        },
        [connected, refresh, syncMessage.show],
    );

    // Check the connection when the calendar opens
    useEffect(() => {
        void loadStatus();
    }, [loadStatus]);

    // Sync silently once the connection is known
    useEffect(() => {
        if (connected) void runSync(false);
    }, [connected, runSync]);

    // Show the Google redirect result, then clear it from the URL
    useEffect(() => {
        const outcome = searchParams.get('calendar');
        if (!outcome) return;

        connectMessage.show(connectNotices[outcome] ?? connectNotices.error);

        const next = new URLSearchParams(searchParams);
        next.delete('calendar');
        setSearchParams(next, { replace: true });
        // Runs once on mount, so the message isn't reset by later renders
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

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

    async function handleCreated() {
        setShowForm(false);
        await refresh();
    }

    return (
        <Card elevated className="calendar-section">
            <Stack gap="lg">
                <header className="page-heading">
                    <p className="eyebrow">Shared calendar</p>
                    <h2>Household calendar</h2>
                </header>

                <div className="calendar-actions">
                    <IconButton
                        label="Refresh calendar"
                        size="md"
                        icon={<RefreshIcon />}
                        spinning={syncing}
                        disabled={syncing}
                        onClick={() => runSync(true)}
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
                </div>

                {isAdmin && <HostCalendarBar status={status} />}

                <AnimatePresence initial={false}>
                    {showForm && (
                        <motion.div
                            key="event-form"
                            variants={pageVariants}
                            initial="initial"
                            animate="animate"
                            exit="exit"
                        >
                            <AddEventForm householdId={householdId} onCreated={handleCreated} />
                        </motion.div>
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
                    onMonthChange={setMonth}
                    onSelect={handleSelect}
                    onToday={() => handleSelect(today)}
                />

                <section className="day-panel" aria-label="Events on the selected day">
                    <h3 className="day-panel__title">{formatDayLabel(selectedDate)}</h3>

                    {actionError && <Alert tone="error">{actionError}</Alert>}

                    {loading ? (
                        <div className="center">
                            <Spinner />
                        </div>
                    ) : selectedEvents.length === 0 ? (
                        <p className="muted">Nothing on this day.</p>
                    ) : (
                        <motion.ul
                            className="day-events list-reset"
                            variants={staggerContainer}
                            initial="initial"
                            animate="animate"
                        >
                            {selectedEvents.map((event) => {
                                const fromGoogle = event.source === 'google';

                                return (
                                    <motion.li key={event.id} className="event-item" variants={staggerItem}>
                                        <div className="event-item__body">
                                            <span className="event-item__title">{event.title}</span>
                                            <span className="event-item__time">
                        {formatTimeRange(event.starts_at, event.ends_at)}
                      </span>
                                        </div>

                                        <div className="event-item__actions">
                                            {isAdmin && !fromGoogle && (
                                                <EventShareMenu
                                                    event={event}
                                                    members={members}
                                                    sharedPersonIds={sharedByEvent.get(event.id) ?? NO_SHARES}
                                                    myPersonId={myPersonId}
                                                    onChanged={refresh}
                                                />
                                            )}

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
                                        </div>
                                    </motion.li>
                                );
                            })}
                        </motion.ul>
                    )}
                </section>
            </Stack>
        </Card>
    );
}
