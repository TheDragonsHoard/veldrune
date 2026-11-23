import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { todayIso } from './choreUtils';
import { pushOneOff } from './oneOffApi';
import type { ChoreBoard } from './useChoreBoard';

/** Common one-off requests. Tapping one fills in the name, which can still be edited. */
const PRESETS = [
    'Change the dog pads',
    'Take the dog out',
    'Scoop the litter box',
    'Refill the water bowls',
    'Take out the trash',
];

interface PushChoreFormProps {
    householdId: string;
    board: ChoreBoard;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function PushChoreForm({ householdId, board }: PushChoreFormProps) {
    const [title, setTitle] = useState('');
    const [notes, setNotes] = useState('');
    const [personId, setPersonId] = useState('');
    const [dueOn, setDueOn] = useState(todayIso());
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setNotice(null);

        if (!title.trim()) {
            setNotice({ tone: 'error', text: 'Name the chore first.' });
            return;
        }
        if (!personId) {
            setNotice({ tone: 'error', text: 'Choose who it\'s for.' });
            return;
        }

        setBusy(true);
        try {
            await pushOneOff({
                householdId,
                personId,
                title: title.trim(),
                notes: notes.trim(),
                dueOn,
            });

            const name = board.members.find((m) => m.person_id === personId)?.display_name ?? 'them';
            const sent = personId === board.myPersonId ? 'Added to your list.' : `Sent to ${name}, who has been notified.`;
            setNotice({ tone: 'success', text: `${title.trim()} is on the list. ${sent}` });

            setTitle('');
            setNotes('');
            await board.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="push-chore" onSubmit={handleSubmit}>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Urgent</p>
                    <h3>Push a chore</h3>
                    <p className="muted">
                        For something that needs doing outside the schedule. It goes straight to that person
                        and is not sent for approval.
                    </p>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                <div className="push-presets" role="group" aria-label="Common chores">
                    {PRESETS.map((preset) => (
                        <Button
                            key={preset}
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setTitle(preset)}
                        >
                            {preset}
                        </Button>
                    ))}
                </div>

                <div className="chore-form__grid">
                    <FormField label="Chore" htmlFor="pushTitle">
                        <Input
                            id="pushTitle"
                            required
                            maxLength={120}
                            placeholder="Change the dog pads"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </FormField>

                    <FormField label="For" htmlFor="pushPerson">
                        <select
                            id="pushPerson"
                            className="input"
                            value={personId}
                            onChange={(e) => setPersonId(e.target.value)}
                        >
                            <option value="">Choose someone</option>
                            {board.members.map((m) => (
                                <option key={m.person_id} value={m.person_id}>
                                    {m.display_name}
                                    {m.person_id === board.myPersonId ? ' (you)' : ''}
                                </option>
                            ))}
                        </select>
                    </FormField>

                    <FormField label="Day" htmlFor="pushDay">
                        <Input
                            id="pushDay"
                            type="date"
                            min={todayIso()}
                            value={dueOn}
                            onChange={(e) => setDueOn(e.target.value)}
                        />
                    </FormField>
                </div>

                <FormField label="Notes" htmlFor="pushNotes" hint="Optional. Shown to the person it's for.">
                    <Input
                        id="pushNotes"
                        maxLength={500}
                        placeholder="Pads are in the hall closet"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </FormField>

                <div>
                    <Button type="submit" loading={busy}>
                        Push chore
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
