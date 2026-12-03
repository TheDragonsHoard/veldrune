/**
 * The garden library: what each crop page teaches (owner, Dec 3, 2026: highly
 * educational and useful). Keyed by the crop keys in gardenGuide.ts. Loaded
 * only when a crop page or the library opens (library/index.ts), so it never
 * slows the rest of the app.
 *
 * The health section is general education, not medical advice. Evidence
 * levels are deliberately plain:
 *   good        several good human trials agree
 *   some        some human trials, mixed or small
 *   little      mostly lab or animal studies, or tiny trials
 *   traditional used for this traditionally; not studied in a way that shows it works
 * Animal safety follows the ASPCA's toxic and non-toxic plant lists and common
 * veterinary guidance, for the plant in the garden (leaves, stems, fruit, seeds).
 */

export type Evidence = 'good' | 'some' | 'little' | 'traditional';

export type AnimalSafety = 'safe' | 'caution' | 'toxic';

export interface CropInfo {
    botanical: string;
    family: string;
    /** Where it comes from and what it is, two or three sentences. */
    about: string;
    grow: {
        sun: string;
        spacing: string;
        water: string;
        soil: string;
        /** Soil pH it likes. */
        ph: [number, number];
        feed: string;
        support?: string;
    };
    companions: { good: string[]; avoid: string[] };
    /** "Pest: what to do", organic first. */
    pests: string[];
    diseases: string[];
    harvest: string;
    storage: string;
    preserve: string;
    seed: string;
    flavor: string;
    pairs: string[];
    cooking: string;
    /** Words to find recipes in the household's book that use it. */
    recipeWords: string[];
    nutrition: string;
    traditional: { use: string; evidence: Evidence; note?: string }[];
    /** Safety for people: toxic parts, pregnancy, medicines, allergies. */
    cautions: string[];
    animals: { dogs: AnimalSafety; cats: AnimalSafety; horses: AnimalSafety; birds?: AnimalSafety; note: string };
}

export type Library = Record<string, CropInfo>;

/**
 * A named variety in the curated variety library (stage 2). Days count from
 * setting out transplants (or sowing, for crops sown in place), like seed
 * catalogs do; for potatoes, from planting.
 */
export interface Variety {
    name: string;
    /** Heirloom: an old variety passed down; open-pollinated: newer but saves true from seed; hybrid: F1, buy fresh seed; modern: a named clone (potatoes, fruit). */
    kind: 'heirloom' | 'open-pollinated' | 'hybrid' | 'modern';
    /** Its class within the crop: beefsteak, paste, cherry; bell, frying; fingerling... */
    type: string;
    days?: number;
    color?: string;
    /** For hot peppers: Scoville heat units. */
    heat?: string;
    flavor: string;
    use: string;
    /** Disease resistance codes from seed catalogs (see RESISTANCE_CODES). */
    resistance?: string;
    note?: string;
}

export type VarietyBook = Record<string, Variety[]>;
