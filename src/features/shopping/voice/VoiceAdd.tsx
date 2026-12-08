import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MicIcon, StopIcon } from '../../../components/icons';
import { Alert, Button, DialogCloseButton, FormField, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import type { Store } from '../shoppingApi';
import { readSpokenList, sameItem, type SpokenItem } from './spokenList';
import { storeChoices } from '../stores/storeMath';

/*
  Voice quick-add (Dec 4, 2026): say the list ("two pounds of chicken, milk and
  a dozen eggs"), check what was heard, and add it in one go. Uses the
  browser's own speech recognition (free; Chrome and Edge send the audio to
  their maker's servers to turn it into text, Safari may do it on the device),
  so the button only shows where the browser has it.
*/

interface Recognition {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    start(): void;
    stop(): void;
    abort(): void;
    onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onend: (() => void) | null;
}

type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
    if (typeof window === 'undefined') return null;
    const w = window as Window & { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
    'not-allowed': "Veldrune isn't allowed to use the microphone. Allow it in the browser's settings for this site, then try again.",
    'service-not-allowed': "This browser won't do speech recognition here. Type the items instead.",
    'no-speech': "Didn't hear anything. Press Listen and try again.",
    'audio-capture': 'No microphone was found.',
    network: 'Speech recognition needs an internet connection.',
};

interface Props {
    stores: Store[];
    /** Names already waiting on the list (unchecked), so repeats start unticked. */
    onList: string[];
    onAdd: (items: SpokenItem[], storeId: string | null) => Promise<void>;
}

export function VoiceAdd({ stores, onList, onAdd }: Props) {
    const [open, setOpen] = useState(false);
    if (!recognitionClass()) return null;
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button variant="secondary" className="voice-add">
                    <MicIcon /> Say it
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Say what you need</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Like “two pounds of chicken, milk and a dozen eggs”. Check what was heard, then add it.
                    </Dialog.Description>
                    {open && <VoiceFlow stores={stores} onList={onList} onAdd={onAdd} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function VoiceFlow({ stores, onList, onAdd, onDone }: Props & { onDone: () => void }) {
    const [listening, setListening] = useState(false);
    const [heard, setHeard] = useState('');
    const [interim, setInterim] = useState('');
    const [skipped, setSkipped] = useState<Set<string>>(new Set());
    const [ticked, setTicked] = useState<Set<string>>(new Set());
    const [storeId, setStoreId] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const recognition = useRef<Recognition | null>(null);

    const items = useMemo(() => readSpokenList(heard), [heard]);
    const already = (item: SpokenItem) => onList.some((n) => sameItem(n, item.name));
    // Ticked by default unless it's already on the list; a tick or untick by hand wins
    const isOn = (item: SpokenItem) => (ticked.has(item.name) ? true : skipped.has(item.name) ? false : !already(item));
    const chosen = items.filter(isOn);

    function listen() {
        const Class = recognitionClass();
        if (!Class) return;
        setError(null);
        const r = new Class();
        r.lang = navigator.language || 'en-US';
        r.continuous = true;
        r.interimResults = true;
        r.onresult = (e) => {
            let final = '';
            let partial = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
                const result = e.results[i];
                if (result.isFinal) final += `${result[0].transcript} `;
                else partial += result[0].transcript;
            }
            if (final.trim()) setHeard((h) => [h.trim(), final.trim()].filter(Boolean).join(', '));
            setInterim(partial);
        };
        r.onerror = (e) => {
            if (e.error !== 'aborted') setError(ERRORS[e.error] ?? `Speech recognition stopped (${e.error}).`);
        };
        r.onend = () => {
            setListening(false);
            setInterim('');
            recognition.current = null;
        };
        recognition.current = r;
        try {
            r.start();
            setListening(true);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    function stop() {
        recognition.current?.stop();
    }

    // Stop listening when the dialog closes
    useEffect(() => () => recognition.current?.abort(), []);

    function toggle(item: SpokenItem, on: boolean) {
        const t = new Set(ticked);
        const s = new Set(skipped);
        t.delete(item.name);
        s.delete(item.name);
        if (on) t.add(item.name);
        else s.add(item.name);
        setTicked(t);
        setSkipped(s);
    }

    async function add() {
        if (chosen.length === 0) return;
        stop();
        setBusy(true);
        setError(null);
        try {
            await onAdd(chosen, storeId || null);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Stack gap="md">
            <div className="voice-listen">
                {listening ? (
                    <Button variant="primary" onClick={stop}>
                        <StopIcon /> Stop
                    </Button>
                ) : (
                    <Button variant="primary" onClick={listen}>
                        <MicIcon /> {heard ? 'Listen for more' : 'Listen'}
                    </Button>
                )}
                <span className="muted voice-listen__status" role="status">
                    {listening ? (interim ? `Hearing: ${interim}` : 'Listening…') : heard ? '' : 'Press Listen and speak.'}
                </span>
            </div>

            <FormField label="What was heard" htmlFor="voiceHeard" hint="Fix anything it got wrong; commas separate items">
                <textarea id="voiceHeard" className="input" rows={3} value={heard} onChange={(e) => setHeard(e.target.value)} maxLength={1000} />
            </FormField>

            {items.length > 0 && (
                <fieldset className="med-fieldset">
                    <legend>Add these</legend>
                    <ul className="list-reset voice-items">
                        {items.map((item) => (
                            <li key={item.name}>
                                <label className="med-check">
                                    <input type="checkbox" checked={isOn(item)} onChange={(e) => toggle(item, e.target.checked)} />
                                    <span>
                                        {item.name}
                                        {item.quantity ? <span className="muted"> · {item.quantity}</span> : null}
                                        {already(item) ? <span className="muted"> · already on the list</span> : null}
                                    </span>
                                </label>
                            </li>
                        ))}
                    </ul>
                </fieldset>
            )}

            {storeChoices(stores, storeId).length > 0 && (
                <FormField label="Store" htmlFor="voiceStore">
                    <select id="voiceStore" className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                        <option value="">No store</option>
                        {storeChoices(stores, storeId).map((s) => (
                            <option key={s.id} value={s.id}>
                                {s.name}
                            </option>
                        ))}
                    </select>
                </FormField>
            )}

            {error && <Alert tone="error">{error}</Alert>}
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="ghost">Cancel</Button>
                </Dialog.Close>
                <Button onClick={() => void add()} loading={busy} disabled={chosen.length === 0}>
                    {chosen.length === 1 ? 'Add 1 to the list' : `Add ${chosen.length} to the list`}
                </Button>
            </div>
        </Stack>
    );
}
