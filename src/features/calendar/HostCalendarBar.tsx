import { useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { startGoogleConnect, type CalendarStatus } from './calendarSyncApi';

interface HostCalendarBarProps {
    status: CalendarStatus | null;
}

export function HostCalendarBar({ status }: HostCalendarBarProps) {
    const [acknowledged, setAcknowledged] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Once connected, the calendar's actions appear in the action row instead
    if (status) return null;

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

    return (
        <div className="host-bar host-bar--notice">
            <p className="host-bar__text">
                As the household host, you can connect a Google calendar. <strong>Every event on that
                calendar will be visible to everyone in this household.</strong> Use one you don't mind
                sharing.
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
