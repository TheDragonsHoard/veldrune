import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, Caps, DialogCloseButton, FormField, Input, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { ConditionSearch } from './ConditionSearch';
import { refreshAllProfiles, saveDiet, saveHealth, useProfiles, type MemberProfile } from './healthApi';
import { ALLERGY_OPTIONS, CONDITION_OPTIONS, DIET_OPTIONS, type CustomCondition, type NeedOption } from './rules';

const label = (options: readonly { key: string; label: string }[], key: string) => options.find((o) => o.key === key)?.label ?? key;

/**
 * Manage > Diet and health (owner, Dec 3, 2026): each person's diets and
 * allergies, which the household sees so whoever cooks can plan, and health
 * conditions, private unless the person shares them. Recipes, meal plans and
 * the garden are tailored to them. Since Dec 4, 2026 the lists are fuller, and
 * any condition can be looked up (ConditionSearch).
 */
export function DietHealthPanel({ householdId }: { householdId: string }) {
    const { profiles, loading, error } = useProfiles(householdId);

    return (
        <section className="section" aria-labelledby="manage-diet">
            <header className="section-head">
                <h2 id="manage-diet" className="section-head__title">Diet and health</h2>
                <span className="section-head__figure">
                    {profiles.length === 1 ? '1 person' : `${profiles.length} people`}
                </span>
            </header>
            <p className="section__note">
                Diets and allergies are shared with the household so whoever cooks can plan. Health conditions stay private unless you share
                them. They tailor recipes, the meal plan and the garden.
            </p>
            {error && <Alert tone="error">{error}</Alert>}
            {loading ? (
                <Spinner />
            ) : (
                <ul className="list-reset diet-people">
                    {profiles.map((p) => (
                        <li key={p.personId} className="diet-person">
                            <div className="diet-person__head">
                                <strong>
                                    {p.name}
                                    {p.isSelf ? ' (you)' : ''}
                                </strong>
                                {p.canEdit && <ProfileDialog profile={p} />}
                            </div>
                            <Summary profile={p} />
                        </li>
                    ))}
                </ul>
            )}
            <p className="muted diet-disclaimer">
                Veldrune reads ingredient names, so it can miss what only a label shows (gluten in a broth, say). For allergies and medical diets,
                check labels, and follow your doctor or dietitian.
            </p>
        </section>
    );
}

export function Summary({ profile: p }: { profile: MemberProfile }) {
    const parts = [
        ...p.diets.map((d) => label(DIET_OPTIONS, d)),
        ...p.allergies.map((a) => `Allergic to ${label(ALLERGY_OPTIONS, a).toLowerCase()}`),
        ...p.avoid.map((a) => `Avoids ${a}`),
    ];
    const health = [...p.conditions.map((c) => label(CONDITION_OPTIONS, c)), ...(p.custom ?? []).map((c) => c.name)];
    return (
        <div className="diet-person__summary">
            {parts.length ? (
                <ul className="list-reset crop-chips">
                    {parts.map((t) => (
                        <li key={t} className="crop-chip">
                            {t}
                        </li>
                    ))}
                </ul>
            ) : (
                <span className="muted">No diet or allergies recorded.</span>
            )}
            {p.healthVisible && health.length > 0 && (
                <span className="muted diet-person__health">
                    Health: {health.join(', ')}
                    {p.isSelf ? (p.healthShared ? ' (shared with the household)' : ' (private: only you see this)') : p.healthShared ? '' : ' (you manage this person)'}
                </span>
            )}
        </div>
    );
}

function ProfileDialog({ profile }: { profile: MemberProfile }) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" variant="secondary">
                    Edit
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{profile.isSelf ? 'Your diet and health' : `${profile.name}'s diet and health`}</Dialog.Title>
                    <Dialog.Description className="dialog__description">Tick what applies. Leave anything blank you'd rather not say.</Dialog.Description>
                    {open && <ProfileForm profile={profile} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/** Checkboxes in groups ("Faith and culture", "Digestion"...), each with its short explanation. */
function Checks({ legend, options, value, onChange }: { legend: string; options: readonly NeedOption[]; value: string[]; onChange: (next: string[]) => void }) {
    const groups = [...new Set(options.map((o) => o.group))];
    return (
        <fieldset className="diet-checks">
            <legend className="field__label">{legend}</legend>
            {groups.map((group) => (
                <div key={group} className="diet-checks__group" role="group" aria-label={`${legend}: ${group}`}>
                    <Caps className="diet-checks__heading">{group}</Caps>
                    <div className="diet-checks__grid">
                        {options
                            .filter((o) => o.group === group)
                            .map((o) => (
                                <label key={o.key} className="share-option">
                                    <input
                                        type="checkbox"
                                        checked={value.includes(o.key)}
                                        onChange={(e) => onChange(e.target.checked ? [...value, o.key] : value.filter((v) => v !== o.key))}
                                    />
                                    <span>
                                        {o.label}
                                        {o.hint && <span className="diet-checks__hint">{o.hint}</span>}
                                    </span>
                                </label>
                            ))}
                    </div>
                </div>
            ))}
        </fieldset>
    );
}

/** Diets, allergies, things to avoid and health conditions for one person; in a dialog, or inline on the profile page. */
export function ProfileForm({ profile, onDone, inline = false }: { profile: MemberProfile; onDone: () => void; inline?: boolean }) {
    const [diets, setDiets] = useState(profile.diets);
    const [allergies, setAllergies] = useState(profile.allergies);
    const [avoid, setAvoid] = useState(profile.avoid.join(', '));
    const [conditions, setConditions] = useState(profile.conditions);
    const [custom, setCustom] = useState<CustomCondition[]>(profile.custom ?? []);
    const [shared, setShared] = useState(profile.healthShared);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save() {
        setBusy(true);
        setError(null);
        try {
            await saveDiet(profile.personId, {
                diets,
                allergies,
                avoid: avoid
                    .split(',')
                    .map((a) => a.trim())
                    .filter(Boolean),
            });
            await saveHealth(profile.personId, { conditions, shared, custom });
            await refreshAllProfiles();
            setBusy(false);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Stack gap="md">
            <Checks legend="Diet" options={DIET_OPTIONS} value={diets} onChange={setDiets} />
            <Checks legend="Allergies" options={ALLERGY_OPTIONS} value={allergies} onChange={setAllergies} />
            <FormField label="Anything else to avoid" htmlFor={`dietAvoid-${profile.personId}`} hint="Separate with commas: cilantro, mushrooms, kiwi">
                <Input id={`dietAvoid-${profile.personId}`} value={avoid} onChange={(e) => setAvoid(e.target.value)} />
            </FormField>
            <Checks legend="Health conditions and medicines" options={CONDITION_OPTIONS} value={conditions} onChange={setConditions} />
            <ConditionSearch
                personId={profile.personId}
                custom={custom}
                onTick={(keys) => setConditions((now) => [...new Set([...now, ...keys])])}
                onCustom={setCustom}
            />
            <label className="share-option">
                <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
                <span>
                    Share health conditions with the household.{' '}
                    {profile.isSelf ? 'Otherwise only you see them; they still tailor what you see.' : 'Otherwise only people who manage members see them.'}
                </span>
            </label>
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
