import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { getPushState, turnOffPush, turnOnPush, type PushState } from './push';

const TEXT: Record<Exclude<PushState, 'unsupported'>, string> = {
    on: 'Phone notifications are on for this device.',
    off: 'Get these on this device too, even with Veldrune closed.',
    blocked: "Notifications are blocked for Veldrune. Allow them in this browser's site settings, then come back.",
    'needs-home-screen':
        'To get these on your iPhone, add Veldrune to your Home Screen (Share, then Add to Home Screen) and open it from there.',
};

/**
 * The top of the bell's panel: turn phone notifications on or off for this
 * device. Hidden where they can't work (development, or old browsers).
 */
export function PushSetting() {
    const [state, setState] = useState<PushState | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getPushState().then(
            (s) => !cancelled && setState(s),
            () => !cancelled && setState('unsupported'),
        );
        return () => {
            cancelled = true;
        };
    }, []);

    if (!state || state === 'unsupported') return null;

    async function change(action: () => Promise<PushState>) {
        setBusy(true);
        setError(null);
        try {
            setState(await action());
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="push-setting">
            <p className="push-setting__text">{TEXT[state]}</p>
            {state === 'off' && (
                <Button size="sm" loading={busy} onClick={() => void change(turnOnPush)}>
                    Turn on
                </Button>
            )}
            {state === 'on' && (
                <Button size="sm" variant="ghost" loading={busy} onClick={() => void change(turnOffPush)}>
                    Turn off
                </Button>
            )}
            {error && <p className="field__error">{error}</p>}
        </div>
    );
}
