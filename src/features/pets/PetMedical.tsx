import { useState, type FormEvent } from 'react';
import { Alert, Button, Caps, FormField, Input, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import type { HouseholdMember } from '../members/memberApi';
import {
    deletePetCondition,
    deletePetMedication,
    savePetCondition,
    savePetMedication,
    setPetCaregivers,
    type PetCaregiver,
    type PetCondition,
    type PetMedication,
} from './petMedicalApi';
import type { Pet } from './petsApi';

interface PetMedicalProps {
    householdId: string;
    pet: Pet;
    conditions: PetCondition[];
    medications: PetMedication[];
    caregivers: PetCaregiver[];
    members: HouseholdMember[];
    myPersonId: string | null;
    canManage: boolean;
}

type Editing = { kind: 'condition'; id: string } | { kind: 'medication'; id: string } | null;

/**
 * One pet's medical information (pet_medical_phase58): the conditions and
 * medicines the owner, chosen caregivers and managers can see, and the owner's
 * choice of who else may see them. Everyone else sees nothing.
 */
export function PetMedicalSection({
    householdId,
    pet,
    conditions,
    medications,
    caregivers,
    members,
    myPersonId,
    canManage,
}: PetMedicalProps) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Editing>(null);
    const mine = caregivers.filter((c) => c.pet_id === pet.id);
    const canEdit = canManage || (pet.owner_id !== null && pet.owner_id === myPersonId);
    const visible = canEdit || mine.some((c) => c.person_id === myPersonId);
    const isCaregiver = mine.some((c) => c.person_id === myPersonId);

    if (!visible) return null;

    async function run(key: string, action: () => Promise<unknown>) {
        setBusy(key);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function removeCondition(condition: PetCondition) {
        if (!(await confirm(`Remove ${condition.name} from ${pet.name}'s conditions?`))) return;
        void run(`condition-${condition.id}`, () => deletePetCondition(householdId, condition.id));
    }

    async function removeMedication(medication: PetMedication) {
        if (!(await confirm(`Remove ${medication.name} from ${pet.name}'s medicines?`))) return;
        void run(`medication-${medication.id}`, () => deletePetMedication(householdId, medication.id));
    }

    return (
        <section className="pet-group pet-medical" aria-label={`${pet.name}'s medical information`}>
            <Caps as="h3" className="pet-label">Medical</Caps>
            {!canEdit && isCaregiver && (
                <p className="muted">You are one of {pet.name}'s caregivers, so you can see this.</p>
            )}
            {error && <Alert tone="error">{error}</Alert>}

            <div className="pet-medical__lists">
                <div>
                    <Caps as="h4" className="pet-label">Conditions</Caps>
                    {conditions.length === 0 ? (
                        <p className="muted">None recorded.</p>
                    ) : (
                        <ul className="list-reset routine-list">
                            {conditions.map((condition) =>
                                editing?.kind === 'condition' && editing.id === condition.id ? (
                                    <li key={condition.id} className="routine-row">
                                        <ConditionForm
                                            inline
                                            title="Edit condition"
                                            submitLabel="Save condition"
                                            initialName={condition.name}
                                            initialNotes={condition.notes ?? ''}
                                            busy={busy === `condition-${condition.id}`}
                                            onSave={(name, notes) =>
                                                run(`condition-${condition.id}`, async () => {
                                                    await savePetCondition(householdId, pet.id, condition.id, name, notes);
                                                    setEditing(null);
                                                })
                                            }
                                        />
                                    </li>
                                ) : (
                                    <li key={condition.id} className="routine-row">
                                        <div className="routine-row__body">
                                            <span className="routine-row__title">{condition.name}</span>
                                            {condition.notes && (
                                                <span className="muted routine-row__detail">{condition.notes}</span>
                                            )}
                                        </div>
                                        {canEdit && (
                                            <div className="routine-row__actions">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setEditing({ kind: 'condition', id: condition.id })}
                                                >
                                                    Edit
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    loading={busy === `condition-${condition.id}`}
                                                    onClick={() => void removeCondition(condition)}
                                                >
                                                    Remove
                                                </Button>
                                            </div>
                                        )}
                                    </li>
                                ),
                            )}
                        </ul>
                    )}
                    {canEdit && (
                        <ConditionForm
                            title="Add a condition"
                            submitLabel="Add condition"
                            busy={busy === 'new-condition'}
                            onSave={(name, notes) =>
                                run('new-condition', () => savePetCondition(householdId, pet.id, null, name, notes))
                            }
                        />
                    )}
                </div>

                <div>
                    <Caps as="h4" className="pet-label">Medicines</Caps>
                    {medications.length === 0 ? (
                        <p className="muted">None recorded.</p>
                    ) : (
                        <ul className="list-reset routine-list">
                            {medications.map((medication) =>
                                editing?.kind === 'medication' && editing.id === medication.id ? (
                                    <li key={medication.id} className="routine-row">
                                        <MedicationForm
                                            inline
                                            title="Edit medicine"
                                            submitLabel="Save medicine"
                                            initialName={medication.name}
                                            initialDose={medication.dose ?? ''}
                                            initialSchedule={medication.schedule ?? ''}
                                            initialInstructions={medication.instructions ?? ''}
                                            busy={busy === `medication-${medication.id}`}
                                            onSave={(name, dose, schedule, instructions) =>
                                                run(`medication-${medication.id}`, async () => {
                                                    await savePetMedication(
                                                        householdId,
                                                        pet.id,
                                                        medication.id,
                                                        name,
                                                        dose,
                                                        instructions,
                                                        schedule,
                                                    );
                                                    setEditing(null);
                                                })
                                            }
                                        />
                                    </li>
                                ) : (
                                    <li key={medication.id} className="routine-row">
                                        <div className="routine-row__body">
                                            <span className="routine-row__title">
                                                {medication.name}
                                                {medication.dose && <span className="muted"> · {medication.dose}</span>}
                                            </span>
                                            {medication.schedule && (
                                                <span className="muted routine-row__detail">{medication.schedule}</span>
                                            )}
                                            {medication.instructions && (
                                                <span className="muted routine-row__detail">
                                                    {medication.instructions}
                                                </span>
                                            )}
                                        </div>
                                        {canEdit && (
                                            <div className="routine-row__actions">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setEditing({ kind: 'medication', id: medication.id })}
                                                >
                                                    Edit
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    loading={busy === `medication-${medication.id}`}
                                                    onClick={() => void removeMedication(medication)}
                                                >
                                                    Remove
                                                </Button>
                                            </div>
                                        )}
                                    </li>
                                ),
                            )}
                        </ul>
                    )}
                    {canEdit && (
                        <MedicationForm
                            title="Add a medicine"
                            submitLabel="Add medicine"
                            busy={busy === 'new-medication'}
                            onSave={(name, dose, schedule, instructions) =>
                                run('new-medication', () =>
                                    savePetMedication(householdId, pet.id, null, name, dose, instructions, schedule),
                                )
                            }
                        />
                    )}
                </div>
            </div>

            {canEdit && (
                <CaregiversForm
                    petName={pet.name}
                    members={members}
                    chosen={mine.map((c) => c.person_id)}
                    busy={busy === 'caregivers'}
                    onSave={(ids) => run('caregivers', () => setPetCaregivers(householdId, pet.id, ids))}
                />
            )}
        </section>
    );
}

function ConditionForm({
    title,
    submitLabel,
    initialName = '',
    initialNotes = '',
    inline = false,
    busy,
    onSave,
}: {
    title: string;
    submitLabel: string;
    initialName?: string;
    initialNotes?: string;
    inline?: boolean;
    busy: boolean;
    onSave: (name: string, notes: string) => Promise<void>;
}) {
    const [name, setName] = useState(initialName);
    const [notes, setNotes] = useState(initialNotes);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!name.trim()) return;
        await onSave(name.trim(), notes.trim());
    }

    const form = (
        <form onSubmit={(e) => void submit(e)}>
            <div className="chore-form__grid">
                <FormField label="Condition" htmlFor="petConditionName">
                    <Input
                        id="petConditionName"
                        maxLength={120}
                        placeholder="Arthritis"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </FormField>
                <FormField label="Notes" htmlFor="petConditionNotes" hint="Optional">
                    <Input
                        id="petConditionNotes"
                        maxLength={500}
                        placeholder="Stiff in the mornings"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </FormField>
            </div>
            <Button type="submit" variant="secondary" size="sm" loading={busy} disabled={!name.trim()}>
                {submitLabel}
            </Button>
        </form>
    );

    if (inline) return form;

    return (
        <details className="pet-medical__add">
            <summary>{title}</summary>
            {form}
        </details>
    );
}

function MedicationForm({
    title,
    submitLabel,
    initialName = '',
    initialDose = '',
    initialSchedule = '',
    initialInstructions = '',
    inline = false,
    busy,
    onSave,
}: {
    title: string;
    submitLabel: string;
    initialName?: string;
    initialDose?: string;
    initialSchedule?: string;
    initialInstructions?: string;
    inline?: boolean;
    busy: boolean;
    onSave: (name: string, dose: string, schedule: string, instructions: string) => Promise<void>;
}) {
    const [name, setName] = useState(initialName);
    const [dose, setDose] = useState(initialDose);
    const [schedule, setSchedule] = useState(initialSchedule);
    const [instructions, setInstructions] = useState(initialInstructions);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!name.trim()) return;
        await onSave(name.trim(), dose.trim(), schedule.trim(), instructions.trim());
    }

    const form = (
        <form onSubmit={(e) => void submit(e)}>
            <div className="chore-form__grid">
                <FormField label="Medicine" htmlFor="petMedName">
                    <Input
                        id="petMedName"
                        maxLength={120}
                        placeholder="Carprofen"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </FormField>
                <FormField label="Dose" htmlFor="petMedDose" hint="As the label or your vet says">
                    <Input
                        id="petMedDose"
                        maxLength={120}
                        placeholder="25 mg"
                        value={dose}
                        onChange={(e) => setDose(e.target.value)}
                    />
                </FormField>
                <FormField label="When" htmlFor="petMedSchedule" hint="Optional">
                    <Input
                        id="petMedSchedule"
                        maxLength={200}
                        placeholder="Every morning with food"
                        value={schedule}
                        onChange={(e) => setSchedule(e.target.value)}
                    />
                </FormField>
                <FormField label="Instructions" htmlFor="petMedInstructions" hint="Optional">
                    <Input
                        id="petMedInstructions"
                        maxLength={500}
                        placeholder="Give with a meal; watch for stomach upset"
                        value={instructions}
                        onChange={(e) => setInstructions(e.target.value)}
                    />
                </FormField>
            </div>
            <Button type="submit" variant="secondary" size="sm" loading={busy} disabled={!name.trim()}>
                {submitLabel}
            </Button>
        </form>
    );

    if (inline) return form;

    return (
        <details className="pet-medical__add">
            <summary>{title}</summary>
            {form}
        </details>
    );
}

function CaregiversForm({
    petName,
    members,
    chosen,
    busy,
    onSave,
}: {
    petName: string;
    members: HouseholdMember[];
    chosen: string[];
    busy: boolean;
    onSave: (ids: string[]) => Promise<void>;
}) {
    const [picked, setPicked] = useState<string[]>(chosen);

    function toggle(personId: string, checked: boolean) {
        setPicked((prev) => (checked ? [...new Set([...prev, personId])] : prev.filter((id) => id !== personId)));
    }

    return (
        <details className="pet-medical__add">
            <summary>Caregivers</summary>
            <p className="muted">Besides you and managers, who may see {petName}'s medical information?</p>
            <div className="pet-medical__caregivers">
                {members.map((member) => (
                    <label key={member.person_id} className="share-option">
                        <input
                            type="checkbox"
                            checked={picked.includes(member.person_id)}
                            onChange={(e) => toggle(member.person_id, e.target.checked)}
                        />
                        <span>{member.display_name}</span>
                    </label>
                ))}
            </div>
            <Button variant="secondary" size="sm" loading={busy} onClick={() => void onSave(picked)}>
                Save caregivers
            </Button>
        </details>
    );
}
