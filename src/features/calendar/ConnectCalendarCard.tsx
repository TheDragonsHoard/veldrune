import { useEffect, useState } from 'react';
import { Alert, Button, Card, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime } from '../../lib/dates';
import {
    fetchCalendarStatus,
    startGoogleConnect,
    type CalendarStatus,
} from './calendarSyncApi';

export function ConnectCalendarCard() {
    const [status, setStatus] = useState<CalendarStatus | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetchCalendarStatus()
            .then(setStatus)
            .catch((err) => setError(getErrorMessage(err)))
            .finally(() => setLoading(false));
    }, []);

    async function handleConnect() {
        setBusy(true);
        setError(null);
        try {
            const url = await startGoogleConnect();
            window.location.href = url; // leaves for Google, then returns to /app
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Card>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Google Calendar</p>
                    <h3>Your calendar sync</h3>
                </header>

                {error && <Alert tone="error">{error}</Alert>}

                {loading ? (
                    <Spinner />
                ) : status ? (
                    <>
                        <Alert tone="success">Connected as {status.google_email}.</Alert>
                        <div className="row row-between">
                            <p className="muted">
                                {status.last_synced_at
                                    ? `Last synced ${formatMomentDateTime(status.last_synced_at)}`
                                    : 'Not synced yet. Syncing turns on in a later step.'}
                            </p>
                            <Button variant="secondary" size="sm" onClick={handleConnect} loading={busy}>
                                Reconnect
                            </Button>
                        </div>
                    </>
                ) : (
                    <>
                        <p className="muted">
                            Connect your Google calendar so events you're invited to can appear here, and
                            events you add here can appear in Google.
                        </p>
                        <Button onClick={handleConnect} loading={busy}>
                            Connect Google Calendar
                        </Button>
                    </>
                )}
            </Stack>
        </Card>
    );
}
