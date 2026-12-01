import { useState } from 'react';
import { Button, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { disconnectCalendar } from './calendarSyncApi';

interface DisconnectCalendarButtonProps {
    onDisconnected: () => Promise<void>;
    onError: (message: string) => void;
}

export function DisconnectCalendarButton({
                                             onDisconnected,
                                             onError,
                                         }: DisconnectCalendarButtonProps) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState(false);

    async function handleClick() {
        const confirmed = await confirm(
            'Disconnect this calendar? Its events will be removed from the household calendar.',
        );
        if (!confirmed) return;

        setBusy(true);
        try {
            await disconnectCalendar();
            await onDisconnected();
        } catch (err) {
            onError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Button
            variant="secondary"
            size="sm"
            className="calendar-actions__end"
            loading={busy}
            onClick={handleClick}
        >
            Disconnect
        </Button>
    );
}
