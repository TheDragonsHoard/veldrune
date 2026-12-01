/**
 * Recipe categories beyond course. The same lists are enforced in the database
 * (recipes_cuisine_check, recipes_diets_check and check_recipe_details in
 * recipes_book_phase19.sql). If you change them here, change them there too.
 */

export const CUISINES = [
    'american',
    'southern',
    'cajun_creole',
    'tex_mex',
    'mexican',
    'latin_american',
    'italian',
    'french',
    'spanish',
    'greek',
    'mediterranean',
    'middle_eastern',
    'indian',
    'chinese',
    'japanese',
    'korean',
    'thai',
    'vietnamese',
    'british_irish',
    'german',
    'other',
] as const;

export type Cuisine = (typeof CUISINES)[number];

export const CUISINE_LABELS: Record<Cuisine, string> = {
    american: 'American',
    southern: 'Southern',
    cajun_creole: 'Cajun & Creole',
    tex_mex: 'Tex-Mex',
    mexican: 'Mexican',
    latin_american: 'Latin American',
    italian: 'Italian',
    french: 'French',
    spanish: 'Spanish',
    greek: 'Greek',
    mediterranean: 'Mediterranean',
    middle_eastern: 'Middle Eastern',
    indian: 'Indian',
    chinese: 'Chinese',
    japanese: 'Japanese',
    korean: 'Korean',
    thai: 'Thai',
    vietnamese: 'Vietnamese',
    british_irish: 'British & Irish',
    german: 'German',
    other: 'Other',
};

export const DIETS = ['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'nut_free', 'low_carb'] as const;

export type Diet = (typeof DIETS)[number];

export const DIET_LABELS: Record<Diet, string> = {
    vegetarian: 'Vegetarian',
    vegan: 'Vegan',
    gluten_free: 'Gluten-free',
    dairy_free: 'Dairy-free',
    nut_free: 'Nut-free',
    low_carb: 'Low-carb',
};

/** Time filters on the book page, by total minutes (prep plus cook). */
export const TIME_FILTERS = [
    { key: '30', label: '30 min or less', max: 30 },
    { key: '60', label: 'An hour or less', max: 60 },
    { key: '120', label: 'Two hours or less', max: 120 },
] as const;

export type TimeFilterKey = (typeof TIME_FILTERS)[number]['key'];

export function isCuisine(value: string | null): value is Cuisine {
    return value !== null && (CUISINES as readonly string[]).includes(value);
}

export function isDiet(value: string): value is Diet {
    return (DIETS as readonly string[]).includes(value);
}

/** "1 hr 15 min", "45 min", or null when there's nothing to show. */
export function formatMinutes(minutes: number | null): string | null {
    if (minutes === null || minutes <= 0) return null;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `${rest} min`;
    return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}
