import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { createHousehold } from './householdApi';

interface CreateHouseholdFormProps {
    onCreated: (householdId: string) => void;
}

export function CreateHouseholdForm({ onCreated }: CreateHouseholdFormProps) {
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;

        setBusy(true);
        setError(null);
        try {
            const id = await createHousehold(trimmed);
            onCreated(id);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading center">
                    <p className="eyebrow">First steps</p>
                    <h2>Create your household</h2>
                    <p className="muted">
                        Name it after your home, or whatever the people in it call it.
                    </p>
                </header>

                <Alert tone="info">
                    As the host, you can connect a Google calendar later. Every event on that calendar
                    will be visible to everyone in the household, so choose one you don't mind sharing.
                </Alert>

                {error && <Alert tone="error">{error}</Alert>}

                <form onSubmit={handleSubmit}>
                    <Stack gap="md">
                        <FormField label="Household name" htmlFor="householdName">
                            <Input
                                id="householdName"
                                required
                                maxLength={80}
                                placeholder="The Maple Street House"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                        </FormField>
                        <Button type="submit" fullWidth loading={busy}>
                            Create household
                        </Button>
                    </Stack>
                </form>
            </Stack>
        </Card>
    );
}
