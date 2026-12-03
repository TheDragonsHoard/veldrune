import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { nutritionFlags } from '../nutrition/nutritionFlags';
import type { Nutrition } from '../nutrition/nutritionMath';
import type { MemberProfile } from './healthApi';
import { fitFor, flagsFor, type Flag } from './rules';
import { FIT_LABELS } from './tailor';

interface Props {
    profiles: MemberProfile[];
    eating: MemberProfile[];
    everyone: boolean;
    onToggle: (personId: string) => void;
    onEveryone: () => void;
    /** The ingredients as they stand, swaps included. */
    ingredients: { name: string }[];
    /** Nutrition per serving, for flags from the numbers (too much sodium and the like). */
    perServing?: Nutrition | null;
    /** Shown under the results: how to fix what's flagged. */
    hint?: string;
}

/**
 * Who's eating, and how the recipe sits with each of them: flags from their
 * diets, allergies and the health conditions the viewer may see (rules.ts).
 */
export function TailorPanel({ profiles, eating, everyone, onToggle, onEveryone, ingredients, perServing, hint }: Props) {
    const results = eating.map((p) => ({ person: p, flags: [...flagsFor(p, ingredients), ...nutritionFlags(p, perServing)] }));
    const flagged = results.filter((r) => r.flags.length > 0);

    return (
        <section className="tailor" aria-label="Who's eating">
            <div className="tailor__head">
                <h3 className="section-title">Who's eating</h3>
                <span className="muted">{summaryOf(results.map((r) => r.flags), eating.length)}</span>
            </div>
            <div className="tailor__people" role="group" aria-label="Choose who's eating">
                <Button size="sm" variant={everyone ? 'primary' : 'ghost'} aria-pressed={everyone} onClick={onEveryone}>
                    Everyone
                </Button>
                {profiles.map((p) => (
                    <Button
                        key={p.personId}
                        size="sm"
                        variant={!everyone && eating.some((e) => e.personId === p.personId) ? 'primary' : 'ghost'}
                        aria-pressed={!everyone && eating.some((e) => e.personId === p.personId)}
                        onClick={() => onToggle(p.personId)}
                    >
                        {p.isSelf ? 'You' : p.name}
                    </Button>
                ))}
            </div>
            {flagged.length > 0 && (
                <ul className="list-reset tailor__results">
                    {flagged.map(({ person, flags }) => {
                        const fit = fitFor(flags);
                        return (
                            <li key={person.personId}>
                                <span className={cn('fit-badge', `fit-badge--${fit}`)}>
                                    {person.isSelf ? 'You' : person.name}: {FIT_LABELS[fit]}
                                </span>
                                <span className="tailor__reasons">{reasonsOf(flags)}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
            {flagged.length > 0 && hint && <p className="muted tailor__hint">{hint}</p>}
        </section>
    );
}

function summaryOf(all: Flag[][], count: number): string {
    if (count === 0) return 'Pick who you are cooking for.';
    const conflicts = all.filter((f) => fitFor(f) === 'conflict').length;
    const cautions = all.filter((f) => fitFor(f) === 'caution').length;
    if (!conflicts && !cautions) return count === 1 ? 'Suits them.' : `Suits all ${count}.`;
    const parts = [];
    if (conflicts) parts.push(`${conflicts} need${conflicts === 1 ? 's' : ''} a swap`);
    if (cautions) parts.push(`${cautions} should go easy`);
    return parts.join(', ');
}

/** "Butter (allergy: dairy); Dry red wine (no alcohol: contains alcohol)" */
function reasonsOf(flags: Flag[]): string {
    // Lowercase the first letter, but not of an acronym (IBS)
    const lower = (why: string) => (/^[A-Z][A-Z]/.test(why) ? why : why.charAt(0).toLowerCase() + why.slice(1));
    return flags.map((f) => `${f.ingredient} (${lower(f.why)})`).join('; ');
}

