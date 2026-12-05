import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { messageOf, savePet, SPECIES_LABELS, type Pet, type PetSpecies } from './petsApi';
import type { HouseholdMember } from '../members/memberApi';

const SPECIES = Object.keys(SPECIES_LABELS) as PetSpecies[];

interface PetFormProps {
    householdId: string;
    members: HouseholdMember[];
    /** Only the Host chooses who a pet belongs to (pet_owner_phase57). */
    canSetOwner: boolean;
    initial: Pet | null;
    onSaved: (message: string) => Promise<void>;
    onCancel: () => void;
}

/** Add or edit a pet: its name, species, notes, and who it belongs to. */
export function PetForm({ householdId, members, canSetOwner, initial, onSaved, onCancel }: PetFormProps) {
    const [name, setName] = useState(initial?.name ?? '');
    const [species, setSpecies] = useState<PetSpecies>(initial?.species ?? 'dog');
    const [notes, setNotes] = useState(initial?.notes ?? '');
    const [ownerId, setOwnerId] = useState(initial?.owner_id ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            await savePet(householdId, {
                id: initial?.id ?? null,
                name: name.trim(),
                species,
                notes: notes.trim(),
                ownerId: canSetOwner ? ownerId || null : null,
            });
            await onSaved(initial ? `Saved ${name.trim()}.` : `Added ${name.trim()}.`);
        } catch (err) {
            setError(messageOf(err));
            setBusy(false);
        }
    }

    return (
        <form className="chore-form" onSubmit={handleSubmit}>
            <Stack gap="md">
                {error && <Alert tone="error">{error}</Alert>}

                <div className="chore-form__grid">
                    <FormField label="Name" htmlFor="petName">
                        <Input
                            id="petName"
                            required
                            maxLength={60}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Species" htmlFor="petSpecies">
                        <select
                            id="petSpecies"
                            className="input"
                            value={species}
                            onChange={(e) => setSpecies(e.target.value as PetSpecies)}
                        >
                            {SPECIES.map((s) => (
                                <option key={s} value={s}>
                                    {SPECIES_LABELS[s]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    {canSetOwner && (
                        <FormField
                            label="Belongs to"
                            htmlFor="petOwner"
                            hint="A chore for this pet goes to them unless you pick someone else."
                        >
                            <select
                                id="petOwner"
                                className="input"
                                value={ownerId}
                                onChange={(e) => setOwnerId(e.target.value)}
                            >
                                <option value="">Nobody set</option>
                                {members.map((m) => (
                                    <option key={m.person_id} value={m.person_id}>
                                        {m.display_name}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                    )}
                </div>

                <FormField label="Notes" htmlFor="petNotes" hint="Optional">
                    <Input
                        id="petNotes"
                        maxLength={1000}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </FormField>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {initial ? 'Save changes' : 'Add pet'}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
