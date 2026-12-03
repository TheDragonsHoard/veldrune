import { useSearchParams } from 'react-router-dom';
import type { MemberProfile } from './healthApi';

/** The people named by an ?eating= value; null (no param) means everyone. */
export function eatingFrom(profiles: MemberProfile[], raw: string | null): MemberProfile[] {
    if (raw === null) return profiles;
    const ids = raw.split(',').filter(Boolean);
    return profiles.filter((p) => ids.includes(p.personId));
}

/**
 * Who's eating, kept in ?eating= (person ids, comma separated) so a refresh or
 * a shared link keeps the choice. No param means everyone in the household.
 * The recipe book and recipe pages share it, so the choice carries between them.
 */
export function useEating(profiles: MemberProfile[]) {
    const [params, setParams] = useSearchParams();
    const raw = params.get('eating');
    const eating = eatingFrom(profiles, raw);

    function setIds(next: string[] | null) {
        setParams(
            (prev) => {
                const out = new URLSearchParams(prev);
                if (next === null || (next.length === profiles.length && profiles.every((p) => next.includes(p.personId)))) out.delete('eating');
                else out.set('eating', next.join(','));
                return out;
            },
            { replace: true },
        );
    }

    /** From everyone, picking a person cooks for just them; after that it adds or removes. */
    function toggle(personId: string) {
        if (raw === null) return setIds([personId]);
        const current = eating.map((p) => p.personId);
        setIds(current.includes(personId) ? current.filter((id) => id !== personId) : [...current, personId]);
    }

    return {
        eating,
        raw,
        everyone: raw === null || eating.length === profiles.length,
        toggle,
        setIds,
        setEveryone: () => setIds(null),
    };
}
