import type { Flag, Profile, Severity } from '../health/rules';
import { formatAmount, percentDV, type Nutrient, type Nutrition } from './nutritionMath';

/**
 * Flags from the numbers: a serving with more sodium, carbohydrate, saturated
 * fat or potassium than someone's diet or condition calls for. They add to the
 * ingredient flags in rules.ts (which can't see amounts) and only ever say
 * "go easy", never "not a fit". Limits are per serving, as a share of a meal:
 *   - sodium over 600 mg: the FDA's "healthy" limit for a main dish
 *   - net carbs over 20 g for low-carb (about a day's allowance on strict plans)
 *   - carbs over 60 g for diabetes (many plans aim for 45 to 60 g a meal)
 *   - saturated fat over 6 g (about a third of the day's 20 g)
 *   - potassium over 700 mg for kidney disease (renal diets often allow 2,000 to 3,000 mg a day)
 * No medical advice: the household's own dietitian's numbers come first.
 */
interface Limit {
    nutrient: Nutrient;
    over: number;
    severity: Severity;
    who: string;
    /** Net carbohydrate (minus fiber) instead of total. */
    net?: boolean;
}

const DIET_LIMITS: Record<string, Limit[]> = {
    low_sodium: [{ nutrient: 'sodium', over: 600, severity: 'limit', who: 'Low-sodium' }],
    low_carb: [{ nutrient: 'carbs', over: 20, severity: 'limit', who: 'Low-carb', net: true }],
    keto: [{ nutrient: 'carbs', over: 10, severity: 'limit', who: 'Keto', net: true }],
    dash: [{ nutrient: 'sodium', over: 600, severity: 'limit', who: 'DASH' }],
    low_fat: [{ nutrient: 'satFat', over: 5, severity: 'limit', who: 'Low-fat' }],
};

const CONDITION_LIMITS: Record<string, Limit[]> = {
    high_blood_pressure: [{ nutrient: 'sodium', over: 600, severity: 'limit', who: 'High blood pressure' }],
    kidney_disease: [
        { nutrient: 'sodium', over: 600, severity: 'limit', who: 'Kidney disease' },
        { nutrient: 'potassium', over: 700, severity: 'limit', who: 'Kidney disease' },
    ],
    kidney_stones: [{ nutrient: 'sodium', over: 800, severity: 'watch', who: 'Kidney stones' }],
    diabetes: [{ nutrient: 'carbs', over: 60, severity: 'watch', who: 'Diabetes' }],
    high_cholesterol: [{ nutrient: 'satFat', over: 6, severity: 'limit', who: 'High cholesterol' }],
    heart_disease: [
        { nutrient: 'sodium', over: 600, severity: 'limit', who: 'Heart disease' },
        { nutrient: 'satFat', over: 6, severity: 'limit', who: 'Heart disease' },
    ],
    heart_failure: [{ nutrient: 'sodium', over: 600, severity: 'limit', who: 'Heart failure' }],
    liver_disease: [{ nutrient: 'sodium', over: 600, severity: 'limit', who: 'Liver disease' }],
    pcos: [{ nutrient: 'carbs', over: 60, severity: 'watch', who: 'PCOS' }],
};

const WORDS: Partial<Record<Nutrient, string>> = { sodium: 'sodium', carbs: 'carbohydrate', satFat: 'saturated fat', potassium: 'potassium' };

/** The serving's flags for one person; empty without a per-serving figure. */
export function nutritionFlags(profile: Profile, perServing: Nutrition | null | undefined): Flag[] {
    if (!perServing) return [];
    const limits = [...profile.diets.flatMap((d) => DIET_LIMITS[d] ?? []), ...profile.conditions.flatMap((c) => CONDITION_LIMITS[c] ?? [])];
    // One flag per nutrient, naming every reason
    const byNutrient = new Map<string, { limit: Limit; amount: number; who: string[]; severity: Severity }>();
    for (const limit of limits) {
        const amount = limit.net ? perServing.carbs - perServing.fiber : perServing[limit.nutrient];
        if (amount <= limit.over) continue;
        const key = `${limit.nutrient}${limit.net ? ':net' : ''}`;
        const seen = byNutrient.get(key);
        if (seen) {
            if (!seen.who.includes(limit.who)) seen.who.push(limit.who);
            if (limit.severity === 'limit') seen.severity = 'limit';
        } else {
            byNutrient.set(key, { limit, amount, who: [limit.who], severity: limit.severity });
        }
    }
    return [...byNutrient.values()].map(({ limit, amount, who, severity }) => {
        const dv = limit.net ? null : percentDV(limit.nutrient, amount);
        const what = `${formatAmount(limit.nutrient, amount)} ${limit.net ? 'net carbs' : WORDS[limit.nutrient]} a serving${dv !== null ? ` (${dv}% of a day)` : ''}`;
        const reasons = who.map((w, i) => (i === 0 ? w : w.charAt(0).toLowerCase() + w.slice(1))).join(', ');
        return { personId: profile.personId, name: profile.name, ingredient: 'Per serving', tag: null, severity, why: `${reasons}: ${what}` };
    });
}
