import { useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { startGoogleConnect, type CalendarStatus } from './calendarSyncApi';
import { GOOGLE_TESTING_MODE, syncAge } from './syncStatus';

interface HostCalendarBarProps {
    status: CalendarStatus | null;
}

export function HostCalendarBar({ status }: HostCalendarBarProps) {
    const [acknowledged, setAcknowledged] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleConnect() {
        setBusy(true);
        setError(null);
        try {
            window.location.href = await startGoogleConnect(); // leaves for Google, then returns
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    if (status) {
        const age = syncAge(status.last_synced_at);
        // "Dec 8, 3:45 PM", for the sentence that names the last sync
        const when = age.text.replace(/^Last synced /, '').replace(/\.$/, '');
        // Silence is the fault, not the date: the calendar syncs whenever anyone
        // opens this tab, so a few days without one means the connection is not
        // working, and Google's testing tokens are the usual reason.
        const problem = age.stale
            ? `Syncing has stopped: the last sync was ${when}. Google signs a testing connection out after seven days, so this one needs reconnecting. Reconnect to start it again; what is already in Veldrune stays.`
            : `The calendar has not synced since ${when}, and Veldrune syncs it whenever anyone opens this tab. Reconnect to start it again; what is already in Veldrune stays.`;
        return (
            <div className="host-bar host-bar--connected">
                <p className="host-bar__text muted">
                    Connected as {status.google_email}. {age.text}{' '}
                    {!age.behind && GOOGLE_TESTING_MODE && (
                        <>Google sign-ins in testing expire about every seven days, so use Reconnect if
                        syncing stops.</>
                    )}
                </p>
                <Button variant={age.behind ? 'primary' : 'secondary'} size="sm" loading={busy} onClick={handleConnect}>
                    Reconnect
                </Button>
                {age.behind && (
                    <div className="host-bar__alert">
                        <Alert tone="error">{problem}</Alert>
                    </div>
                )}
                {error && <Alert tone="error">{error}</Alert>}
            </div>
        );
    }

    return (
        <div className="host-bar host-bar--notice">
            <p className="host-bar__text">
                As the household host, you can connect a Google calendar. <strong>Every event on that
                calendar will be visible to everyone in this household.</strong> Use one you don't mind
                sharing. Events the household adds in Veldrune will be added to it too.
            </p>

            <label className="share-option">
                <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                />
                <span>I understand these events will be shared with the household.</span>
            </label>

            <Button size="sm" disabled={!acknowledged} loading={busy} onClick={handleConnect}>
                Connect Google Calendar
            </Button>

            {error && <Alert tone="error">{error}</Alert>}
        </div>
    );
}
