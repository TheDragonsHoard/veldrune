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
