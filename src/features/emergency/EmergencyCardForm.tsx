import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { saveEmergencyCard, type EmergencyPerson } from './emergencyApi';
import { BLOOD_TYPES, cardProblem, cleanCard, EMPTY_CARD, MAX_PEOPLE, type BloodType, type CardPerson, type EmergencyCard } from './emergencyMath';
import { localDay } from '../../lib/dates';

const todayIso = () => {
    const d = new Date();
    return localDay(d);
};

/** Edit button and dialog for one person's card (Emergency page). */
export function EmergencyCardDialog({ person }: { person: EmergencyPerson }) {
    const [open, setOpen] = useState(false);
    const blank = !person.card;
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" variant={blank ? 'primary' : 'secondary'}>
                    {blank ? 'Fill in' : 'Edit'}
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    {/* The form is long: closing shouldn't mean scrolling to its end */}
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{`${person.display_name}'s emergency card`}</Dialog.Title>
                    <Dialog.Description className="dialog__description">Fill in what would help in an emergency. Leave out anything you'd rather not say.</Dialog.Description>
                    {open && <EmergencyCardForm person={person} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/**
 * Every field of one person's card. In a dialog from the Emergency tab, or
 * inline on Your profile, where `self` reads the card as "my".
 */
export function EmergencyCardForm({
    person,
    onDone,
    inline = false,
    self = false,
}: {
    person: EmergencyPerson;
    onDone: () => void;
    inline?: boolean;
    self?: boolean;
}) {
    const [card, setCard] = useState<EmergencyCard>(person.card ?? EMPTY_CARD);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const id = (field: string) => `emergency-${field}-${person.person_id}`;
    const theirs = self ? 'my' : `${person.display_name}'s`;
    const set = <K extends keyof EmergencyCard>(key: K, value: EmergencyCard[K]) => setCard((c) => ({ ...c, [key]: value }));
    const text = (key: keyof EmergencyCard) => (card[key] as string | null) ?? '';

    async function save() {
        const clean = cleanCard(card);
        const problem = cardProblem(clean, todayIso());
        if (problem) {
            setError(problem);
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await saveEmergencyCard(person.person_id, clean);
            setCard(clean);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Stack gap="md">
            <fieldset className="emergency-form__group">
                <legend className="field__label">Who can read it</legend>
                <label className="share-option">
                    <input type="radio" name={id('visibility')} checked={card.visibility === 'household'} onChange={() => set('visibility', 'household')} />
                    <span>Everyone in the household, so anyone can help (best for emergencies)</span>
                </label>
                <label className="share-option">
                    <input type="radio" name={id('visibility')} checked={card.visibility === 'private'} onChange={() => set('visibility', 'private')} />
                    <span>
                        {self
                            ? 'Only me'
                            : person.has_login
                              ? `Only ${person.display_name}`
                              : `Only ${person.display_name}, and people who manage members`}
                    </span>
                </label>
            </fieldset>

            <fieldset className="emergency-form__group">
                <legend className="field__label">Also on the card</legend>
                <label className="share-option">
                    <input type="checkbox" checked={card.show_meds} onChange={(e) => set('show_meds', e.target.checked)} />
                    <span>Show {theirs} medicines on the card</span>
                </label>
                <label className="share-option">
                    <input type="checkbox" checked={card.show_conditions} onChange={(e) => set('show_conditions', e.target.checked)} />
                    <span>Show {theirs} health conditions on the card</span>
                </label>
                <p className="muted emergency-form__hint">Allergies always show. Medicines come from the Meds tab, and health conditions from Diet and health.</p>
            </fieldset>

            <div className="emergency-form__grid">
                <FormField label="Pronouns" htmlFor={id('pronouns')}>
                    <Input id={id('pronouns')} value={text('pronouns')} maxLength={40} placeholder="she/her, he/him, they/them" onChange={(e) => set('pronouns', e.target.value)} />
                </FormField>
                <FormField label="Date of birth" htmlFor={id('dob')}>
                    <Input id={id('dob')} type="date" max={todayIso()} value={text('date_of_birth')} onChange={(e) => set('date_of_birth', e.target.value || null)} />
                </FormField>
                <FormField label="Blood type" htmlFor={id('blood')}>
                    <select id={id('blood')} className="input" value={card.blood_type ?? ''} onChange={(e) => set('blood_type', (e.target.value || null) as BloodType | null)}>
                        <option value="">Not known</option>
                        {BLOOD_TYPES.map((b) => (
                            <option key={b} value={b}>
                                {b}
                            </option>
                        ))}
                    </select>
                </FormField>
                <FormField label="Organ donor" htmlFor={id('donor')}>
                    <select
                        id={id('donor')}
                        className="input"
                        value={card.organ_donor === null ? '' : card.organ_donor ? 'yes' : 'no'}
                        onChange={(e) => set('organ_donor', e.target.value === '' ? null : e.target.value === 'yes')}
                    >
                        <option value="">Not said</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                    </select>
                </FormField>
            </div>

            <FormField label="Language" htmlFor={id('language')} hint="The language to speak, and whether an interpreter is needed">
                <Input id={id('language')} value={text('language')} maxLength={80} placeholder="Spanish; needs an interpreter" onChange={(e) => set('language', e.target.value)} />
            </FormField>
            <FormField label="Communication and support needs" htmlFor={id('communication')} hint="Hearing, sight, speech, autism, dementia, what helps them stay calm">
                <textarea
                    id={id('communication')}
                    className="input"
                    rows={2}
                    maxLength={500}
                    value={text('communication')}
                    placeholder="Nonverbal; uses a tablet to talk. Loud noises are distressing; a weighted blanket helps."
                    onChange={(e) => set('communication', e.target.value)}
                />
            </FormField>
            <FormField label="Medical notes" htmlFor={id('notes')} hint="Devices and implants, past surgery, anything a paramedic should know">
                <textarea
                    id={id('notes')}
                    className="input"
                    rows={3}
                    maxLength={1000}
                    value={text('medical_notes')}
                    placeholder="Pacemaker (2021). Carries an inhaler in the blue bag."
                    onChange={(e) => set('medical_notes', e.target.value)}
                />
            </FormField>
            <FormField label="Wishes and documents" htmlFor={id('wishes')} hint="For example where a living will or DNR order is kept">
                <Input id={id('wishes')} value={text('wishes')} maxLength={300} onChange={(e) => set('wishes', e.target.value)} />
            </FormField>

            <PeopleEditor
                legend="Emergency contacts"
                hint="Who to call, in order"
                people={card.contacts}
                phoneRequired
                idPrefix={id('contact')}
                relationLabel="Relationship"
                onChange={(next) => set('contacts', next)}
            />
            <PeopleEditor
                legend="Doctors"
                people={card.doctors}
                idPrefix={id('doctor')}
                relationLabel="Kind (family, heart...)"
                onChange={(next) => set('doctors', next)}
            />

            <div className="emergency-form__grid">
                <FormField label="Preferred hospital" htmlFor={id('hospital')}>
                    <Input id={id('hospital')} value={text('hospital')} maxLength={200} onChange={(e) => set('hospital', e.target.value)} />
                </FormField>
                <FormField label="Pharmacy" htmlFor={id('pharmacy')}>
                    <Input id={id('pharmacy')} value={text('pharmacy')} maxLength={200} onChange={(e) => set('pharmacy', e.target.value)} />
                </FormField>
                <FormField label="Health insurance" htmlFor={id('insurer')}>
                    <Input id={id('insurer')} value={text('insurance_provider')} maxLength={120} onChange={(e) => set('insurance_provider', e.target.value)} />
                </FormField>
                <FormField label="Member ID" htmlFor={id('member')}>
                    <Input id={id('member')} value={text('insurance_member_id')} maxLength={60} autoComplete="off" onChange={(e) => set('insurance_member_id', e.target.value)} />
                </FormField>
                <FormField label="Group number" htmlFor={id('group')}>
                    <Input id={id('group')} value={text('insurance_group')} maxLength={60} autoComplete="off" onChange={(e) => set('insurance_group', e.target.value)} />
                </FormField>
            </div>

            {error && <Alert tone="error">{error}</Alert>}
            <div className={inline ? 'row' : 'dialog__actions'}>
                {!inline && (
                    <Dialog.Close asChild>
                        <Button variant="secondary">Cancel</Button>
                    </Dialog.Close>
                )}
                <Button loading={busy} onClick={() => void save()}>
                    Save
                </Button>
            </div>
        </Stack>
    );
}

function PeopleEditor({
    legend,
    hint,
    people,
    phoneRequired = false,
    idPrefix,
    relationLabel,
    onChange,
}: {
    legend: string;
    hint?: string;
    people: CardPerson[];
    phoneRequired?: boolean;
    idPrefix: string;
    relationLabel: string;
    onChange: (next: CardPerson[]) => void;
}) {
    const update = (i: number, patch: Partial<CardPerson>) => onChange(people.map((p, j) => (j === i ? { ...p, ...patch } : p)));
    return (
        <fieldset className="emergency-form__group">
            <legend className="field__label">{legend}</legend>
            {hint && <p className="muted emergency-form__hint">{hint}</p>}
            {people.map((p, i) => (
                <div key={i} className="emergency-person-row">
                    <FormField label="Name" htmlFor={`${idPrefix}-name-${i}`}>
                        <Input id={`${idPrefix}-name-${i}`} value={p.name} maxLength={120} onChange={(e) => update(i, { name: e.target.value })} />
                    </FormField>
                    <FormField label={relationLabel} htmlFor={`${idPrefix}-rel-${i}`}>
                        <Input id={`${idPrefix}-rel-${i}`} value={p.relation ?? ''} maxLength={60} onChange={(e) => update(i, { relation: e.target.value })} />
                    </FormField>
                    <FormField label={phoneRequired ? 'Phone' : 'Phone (optional)'} htmlFor={`${idPrefix}-phone-${i}`}>
                        <Input id={`${idPrefix}-phone-${i}`} type="tel" value={p.phone ?? ''} maxLength={40} onChange={(e) => update(i, { phone: e.target.value })} />
                    </FormField>
                    <Button size="sm" variant="ghost" onClick={() => onChange(people.filter((_, j) => j !== i))} aria-label={`Remove ${p.name || `${legend.toLowerCase()} ${i + 1}`}`}>
                        Remove
                    </Button>
                </div>
            ))}
            {people.length < MAX_PEOPLE && (
                <div>
                    <Button size="sm" variant="secondary" onClick={() => onChange([...people, { name: '', relation: '', phone: '' }])}>
                        Add {legend === 'Doctors' ? 'a doctor' : 'a contact'}
                    </Button>
                </div>
            )}
        </fieldset>
    );
}
