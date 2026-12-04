import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { getPushState, turnOffPush, turnOnPush, type PushState } from './push';
import { PUSH_KINDS, savePushMuted, usePushMuted } from './pushPreferences';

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
            {state === 'on' && <PushKinds />}
        </div>
    );
}

/**
 * What buzzes the phone (push_prefs_phase37.sql), for all of this person's
 * devices. The bell keeps showing everything.
 */
export function PushKinds({ alwaysOpen = false }: { alwaysOpen?: boolean }) {
    const [opened, setOpen] = useState(false);
    const open = alwaysOpen || opened;
    const { muted, setData, refresh } = usePushMuted();
    const [error, setError] = useState<string | null>(null);

    async function toggle(key: string, send: boolean) {
        const next = send ? muted.filter((k) => k !== key) : [...muted, key];
        setError(null);
        // Shown at once; put back if saving fails
        setData(() => next);
        try {
            await savePushMuted(next);
        } catch (err) {
            setError(getErrorMessage(err));
            await refresh();
        }
    }

    return (
        <div className="push-kinds">
            {!alwaysOpen && (
                <button type="button" className="push-kinds__toggle link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                    {open ? 'Hide choices' : 'Choose what buzzes your phone'}
                </button>
            )}
            {open && (
                <fieldset className="push-kinds__list">
                    <legend className="sr-only">Send to my phone</legend>
                    {PUSH_KINDS.map((kind) => (
                        <label key={kind.key} className="share-option">
                            <input
                                type="checkbox"
                                checked={!muted.includes(kind.key)}
                                onChange={(e) => void toggle(kind.key, e.target.checked)}
                            />
                            <span>{kind.label}</span>
                        </label>
                    ))}
                    <p className="muted push-kinds__note">For all your devices. The bell still shows everything.</p>
                </fieldset>
            )}
            {error && <p className="field__error">{error}</p>}
        </div>
    );
}
