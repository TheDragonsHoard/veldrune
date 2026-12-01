import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { createConversation, type Candidate, type ConversationKind } from './messagesApi';

interface NewConversationFormProps {
    households: { id: string; name: string }[];
    candidates: Candidate[];
    onCreated: (conversationId: string) => Promise<void>;
    onCancel: () => void;
}

const KINDS: { key: ConversationKind; label: string; blurb: string }[] = [
    { key: 'direct', label: 'Direct', blurb: 'One other person.' },
    { key: 'group', label: 'Group', blurb: 'Choose any members, such as three of five.' },
    { key: 'household', label: 'Household channel', blurb: 'Everyone in one household.' },
];

export function NewConversationForm({
                                        households,
                                        candidates,
                                        onCreated,
                                        onCancel,
                                    }: NewConversationFormProps) {
    const [kind, setKind] = useState<ConversationKind>('direct');
    const [selected, setSelected] = useState<string[]>([]);
    const [title, setTitle] = useState('');
    const [householdId, setHouseholdId] = useState(households[0]?.id ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function chooseKind(next: ConversationKind) {
        setKind(next);
        setSelected([]);
        setError(null);
    }

    function togglePerson(personId: string, checked: boolean) {
        if (kind === 'direct') {
            setSelected(checked ? [personId] : []);
            return;
        }
        setSelected((prev) =>
            checked ? [...new Set([...prev, personId])] : prev.filter((id) => id !== personId),
        );
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);

        if (kind === 'household' && !householdId) {
            setError('Choose a household.');
            return;
        }
        if (kind === 'direct' && selected.length !== 1) {
            setError('Choose one person.');
            return;
        }
        if (kind === 'group' && selected.length < 2) {
            setError('A group needs at least two other people. For one person, use Direct.');
            return;
        }

        setBusy(true);
        try {
            const id = await createConversation({
                kind,
                title: kind === 'group' ? title.trim() : '',
                householdId: kind === 'household' ? householdId : null,
                memberIds: kind === 'household' ? [] : selected,
            });
            await onCreated(id);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    const kindInfo = KINDS.find((k) => k.key === kind);

    return (
        <Card elevated>
            <form onSubmit={handleSubmit}>
                <Stack gap="lg">
                    <header className="page-heading">
                        <p className="eyebrow">New conversation</p>
                        <h2>Start a conversation</h2>
                    </header>

                    <div className="tabs" role="tablist" aria-label="Conversation type">
                        {KINDS.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                role="tab"
                                aria-selected={kind === item.key}
                                className={cn('tabs__tab', kind === item.key && 'tabs__tab--active')}
                                onClick={() => chooseKind(item.key)}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                    <p className="muted">{kindInfo?.blurb}</p>

                    {error && <Alert tone="error">{error}</Alert>}

                    {kind === 'household' ? (
                        households.length === 0 ? (
                            <p className="muted">You aren't in a household yet.</p>
                        ) : (
                            <FormField label="Household" htmlFor="convoHousehold">
                                <select
                                    id="convoHousehold"
                                    className="input"
                                    value={householdId}
                                    onChange={(e) => setHouseholdId(e.target.value)}
                                >
                                    {households.map((h) => (
                                        <option key={h.id} value={h.id}>
                                            {h.name}
                                        </option>
                                    ))}
                                </select>
                            </FormField>
                        )
                    ) : (
                        <Stack gap="md">
                            {kind === 'group' && (
                                <FormField label="Name" htmlFor="convoTitle" hint="Optional">
                                    <Input
                                        id="convoTitle"
                                        maxLength={60}
                                        placeholder="Dinner plans"
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                    />
                                </FormField>
                            )}

                            {candidates.length === 0 ? (
                                <p className="muted">
                                    Nobody to message yet. Connect with someone on the Connections tab, or join a
                                    household.
                                </p>
                            ) : (
                                <fieldset className="convo-people">
                                    <legend className="field__label">
                                        {kind === 'direct' ? 'Who to message' : 'Who to include'}
                                    </legend>
                                    {candidates.map((person) => (
                                        <label key={person.person_id} className="share-option">
                                            <input
                                                type={kind === 'direct' ? 'radio' : 'checkbox'}
                                                name="recipients"
                                                checked={selected.includes(person.person_id)}
                                                onChange={(e) => togglePerson(person.person_id, e.target.checked)}
                                            />
                                            <span>{person.display_name}</span>
                                        </label>
                                    ))}
                                </fieldset>
                            )}
                        </Stack>
                    )}

                    <div className="row">
                        <Button
                            type="submit"
                            loading={busy}
                            disabled={kind === 'household' ? households.length === 0 : candidates.length === 0}
                        >
                            Start conversation
                        </Button>
                        <Button variant="ghost" onClick={onCancel}>
                            Cancel
                        </Button>
                    </div>
                </Stack>
            </form>
        </Card>
    );
}
