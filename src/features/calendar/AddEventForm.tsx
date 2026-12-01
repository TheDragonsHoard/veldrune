import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { createEvent, type PushResult } from './calendarApi';
import { localInputToIso } from './calendarUtils';

interface AddEventFormProps {
    householdId: string;
    /** Called once the event is saved, with the result of sending it to Google. */
    onCreated: (push: PushResult) => void;
}

export function AddEventForm({ householdId, onCreated }: AddEventFormProps) {
    const [title, setTitle] = useState('');
    const [startsAt, setStartsAt] = useState('');
    const [endsAt, setEndsAt] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);

        if (endsAt && new Date(endsAt) < new Date(startsAt)) {
            setError('The end time must come after the start time.');
            return;
        }

        setBusy(true);
        try {
            const push = await createEvent({
                householdId,
                title: title.trim(),
                startsAt: localInputToIso(startsAt),
                endsAt: endsAt ? localInputToIso(endsAt) : null,
            });
            setTitle('');
            setStartsAt('');
            setEndsAt('');
            onCreated(push);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="event-form" onSubmit={handleSubmit}>
            <Stack gap="md">
                {error && <Alert tone="error">{error}</Alert>}

                <FormField label="What's happening?" htmlFor="eventTitle">
                    <Input
                        id="eventTitle"
                        required
                        maxLength={120}
                        placeholder="Dentist, dinner, soccer practice"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                    />
                </FormField>

                <div className="event-form__row">
                    <FormField label="Starts" htmlFor="eventStart">
                        <Input
                            id="eventStart"
                            type="datetime-local"
                            required
                            value={startsAt}
                            onChange={(e) => setStartsAt(e.target.value)}
                        />
                    </FormField>

                    <FormField label="Ends (optional)" htmlFor="eventEnd">
                        <Input
                            id="eventEnd"
                            type="datetime-local"
                            value={endsAt}
                            onChange={(e) => setEndsAt(e.target.value)}
                        />
                    </FormField>
                </div>

                <Button type="submit" loading={busy}>
                    Save event
                </Button>
            </Stack>
        </form>
    );
}
