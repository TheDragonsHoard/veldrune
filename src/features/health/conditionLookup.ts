import type { ConditionKey } from './rules';

/*
  Looking up any health condition (Dec 4, 2026), from the National Library of
  Medicine's free services, asked from the browser with no key:
    - Clinical Tables' conditions list (clinicaltables.nlm.nih.gov): names in
      plain words, synonyms and ICD-10-CM codes, as you type.
    - MedlinePlus Connect (connect.medlineplus.gov): the plain-language health
      topic for an ICD-10 code, with a summary and a link.
  Only what's typed, or the code chosen, is sent. A code that falls under one of
  Veldrune's built-in conditions ticks that condition (its food rules apply);
  anything else is kept by name, and the person chooses the foods.
  No database import, so tests load it.
*/

export interface FoundCondition {
    /** The plain name ("Diabetes - type 2 (adult, non-insulin-independent)"). */
    name: string;
    /** The medical name, when different. */
    medicalName: string | null;
    /** ICD-10-CM codes; the first is used. */
    codes: string[];
    synonyms: string[];
    /** MedlinePlus pages about it. */
    links: { url: string; title: string }[];
}

/** ICD-10-CM code beginnings that Veldrune's built-in conditions cover. */
const CODE_MAP: [string[], ConditionKey][] = [
    [['E08', 'E09', 'E10', 'E11', 'E13', 'R73.0', 'R73.03', 'O24'], 'diabetes'],
    [['I10', 'I11', 'I12', 'I13', 'I15', 'I16'], 'high_blood_pressure'],
    [['E78'], 'high_cholesterol'],
    [['I20', 'I21', 'I22', 'I24', 'I25'], 'heart_disease'],
    [['I50'], 'heart_failure'],
    [['D50'], 'anemia'],
    [['E28.2'], 'pcos'],
    [['E03', 'E89.0'], 'hypothyroidism'],
    [['M10', 'M1A'], 'gout'],
    [['E70.0', 'E70.1'], 'pku'],
    [['M80', 'M81'], 'osteoporosis'],
    [['K90.0'], 'celiac'],
    [['E73'], 'lactose_intolerance'],
    [['E74.1'], 'fructose_intolerance'],
    [['K21'], 'reflux'],
    [['K58'], 'ibs'],
    [['K50', 'K51'], 'ibd'],
    [['N18', 'N19'], 'kidney_disease'],
    [['N20', 'N21', 'N22', 'N23'], 'kidney_stones'],
    [['K76.0', 'K75.81'], 'fatty_liver'],
    [['K70', 'K71', 'K72', 'K73', 'K74', 'B18', 'B19'], 'liver_disease'],
    [['G43'], 'migraine'],
    [['D80', 'D81', 'D82', 'D83', 'D84', 'B20', 'Z94', 'Z92.21'], 'weakened_immunity'],
    [['Z79.01'], 'blood_thinners'],
    [['Z33', 'Z34', 'Z3A'], 'pregnancy'],
    [['Z39.1'], 'breastfeeding'],
];

/** Built-in conditions a code falls under (gestational diabetes is both diabetes and pregnancy). */
export function builtInFor(code: string | null | undefined): ConditionKey[] {
    if (!code) return [];
    const c = code.trim().toUpperCase();
    const keys = new Set<ConditionKey>();
    for (const [prefixes, key] of CODE_MAP) if (prefixes.some((p) => c.startsWith(p))) keys.add(key);
    if (c.startsWith('O24')) keys.add('pregnancy');
    // Fatty liver isn't also "liver disease"
    if (keys.has('fatty_liver')) keys.delete('liver_disease');
    return [...keys];
}

type ClinicalTablesAnswer = [
    number,
    string[],
    { icd10cm_codes?: string[]; synonyms?: string[][]; info_link_data?: [string, string][][] } | null,
    [string, string][],
];

/** Reads Clinical Tables' conditions answer (df=consumer_name,primary_name; ef=icd10cm_codes,synonyms,info_link_data). */
export function readConditions(answer: unknown): FoundCondition[] {
    if (!Array.isArray(answer) || answer.length < 4) return [];
    const [, ids, extra, display] = answer as ClinicalTablesAnswer;
    return (ids ?? []).map((_, i) => {
        const [consumer, primary] = display?.[i] ?? ['', ''];
        const codes = (extra?.icd10cm_codes?.[i] ?? '')
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean);
        const links = (extra?.info_link_data?.[i] ?? []).map(([url, title]) => ({ url: url.replace(/^http:/, 'https:'), title }));
        return {
            name: consumer || primary,
            medicalName: primary && primary !== consumer ? primary : null,
            codes,
            synonyms: extra?.synonyms?.[i] ?? [],
            links,
        };
    }).filter((c) => c.name);
}

export interface HealthTopic {
    title: string;
    url: string;
    /** Plain text, from MedlinePlus's HTML summary. */
    summary: string;
}

/** The text of an HTML summary, without tags or entities. */
export function plainText(html: string): string {
    return html
        .replace(/<\/(p|li|h\d)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/[ \t]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
}

/** Reads MedlinePlus Connect's JSON answer: its health topics. */
export function readTopics(answer: unknown): HealthTopic[] {
    const entries = (answer as { feed?: { entry?: unknown[] } })?.feed?.entry ?? [];
    return entries
        .map((e) => {
            const entry = e as { title?: { _value?: string }; link?: { href?: string }[]; summary?: { _value?: string } };
            return {
                title: entry.title?._value ?? '',
                url: (entry.link?.[0]?.href ?? '').split('?')[0],
                summary: plainText(entry.summary?._value ?? ''),
            };
        })
        .filter((t) => t.title && t.url.startsWith('https://'));
}
