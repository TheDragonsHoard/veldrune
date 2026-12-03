/*
  Veldrune's garden almanac (owner, Dec 3, 2026): the crop guide, frost dates
  estimated from the hardiness zone, the jobs each crop needs and when, and the
  moon and sun. Pure TypeScript with no imports, so both the app (the Garden
  tab) and the garden-check Edge Function (frost warnings and reminders) read
  this one copy, and Vitest tests it (gardenGuide.test.ts).

  Timings are general home-garden guidance, counted in weeks from the average
  last spring frost or first fall frost. They're a starting point; local
  conditions and seed packets win.
*/

// ---------- Dates (yyyy-mm-dd, no time zones) ----------

function parse(iso: string): Date {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
}

export function toIso(date: Date): string {
    return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
    const d = parse(iso);
    d.setUTCDate(d.getUTCDate() + days);
    return toIso(d);
}

export function daysBetween(from: string, to: string): number {
    return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);
}

// ---------- Frost dates from the zone ----------

/** Average last spring and first fall frost (MM-DD) for whole zones; a/b shift them a few days. */
const ZONE_FROST: Record<number, { last: string; first: string } | null> = {
    3: { last: '05-20', first: '09-15' },
    4: { last: '05-10', first: '09-25' },
    5: { last: '04-30', first: '10-10' },
    6: { last: '04-20', first: '10-20' },
    7: { last: '04-08', first: '10-30' },
    8: { last: '03-25', first: '11-10' },
    9: { last: '02-25', first: '12-05' },
    10: { last: '01-30', first: '12-20' },
    // Zone 11 and up rarely frost at all
    11: null,
    12: null,
    13: null,
};

export interface FrostDates {
    /** MM-DD */
    lastSpring: string;
    /** MM-DD */
    firstFall: string;
}

function shiftMonthDay(md: string, days: number): string {
    return addDays(`2001-${md}`, days).slice(5);
}

/**
 * Typical frost dates for a USDA zone like "7a". "a" is the colder half, so its
 * spring frost is later and its fall frost earlier. Null for frost-free zones
 * or a zone that can't be read.
 */
export function estimateFrostDates(zone: string): FrostDates | null {
    const m = /^(\d{1,2})([ab])?$/i.exec(zone.trim());
    if (!m) return null;
    const base = ZONE_FROST[Number(m[1])];
    if (!base) return null;
    const half = m[2]?.toLowerCase();
    const shift = half === 'a' ? 5 : half === 'b' ? -5 : 0;
    return { lastSpring: shiftMonthDay(base.last, shift), firstFall: shiftMonthDay(base.first, -shift) };
}

/** A frost date in a given year. */
export function frostIn(year: number, md: string): string {
    return `${year}-${md}`;
}

// ---------- The crop guide ----------

/** Weeks from a frost date: negative is before it. */
type Weeks = [number, number];

export interface Crop {
    key: string;
    name: string;
    /** Start seeds indoors, weeks from the last spring frost. */
    indoor?: Weeks;
    /** Set transplants out, weeks from the last spring frost. */
    transplant?: Weeks;
    /** Sow straight into the ground, weeks from the last spring frost. */
    sow?: Weeks;
    /** Sow or plant for a fall crop, weeks from the first fall frost. */
    fall?: Weeks;
    /** Days from sowing in the ground or setting out transplants to first harvest. */
    days: [number, number];
    /** Killed by frost: keep it covered or wait. */
    tender?: boolean;
    tip: string;
}

export const CROPS: Crop[] = [
    { key: 'tomato', name: 'Tomatoes', indoor: [-8, -6], transplant: [1, 3], days: [60, 85], tender: true, tip: 'Plant deep; stake or cage at planting.' },
    { key: 'pepper', name: 'Peppers', indoor: [-10, -8], transplant: [2, 4], days: [60, 90], tender: true, tip: 'Wait for warm soil; they sulk in the cold.' },
    { key: 'eggplant', name: 'Eggplant', indoor: [-10, -8], transplant: [2, 4], days: [65, 80], tender: true, tip: 'Likes heat; row cover keeps flea beetles off.' },
    { key: 'broccoli', name: 'Broccoli', indoor: [-10, -7], transplant: [-4, -2], fall: [-14, -10], days: [55, 80], tip: 'Cut the main head; side shoots follow.' },
    { key: 'cabbage', name: 'Cabbage', indoor: [-10, -8], transplant: [-4, -2], fall: [-13, -10], days: [60, 90], tip: 'Even watering stops heads splitting.' },
    { key: 'cauliflower', name: 'Cauliflower', indoor: [-10, -8], transplant: [-3, -2], fall: [-13, -10], days: [55, 80], tip: 'Tie leaves over the head to keep it white.' },
    { key: 'kale', name: 'Kale', indoor: [-8, -6], transplant: [-4, -2], sow: [-4, -2], fall: [-10, -6], days: [50, 65], tip: 'Frost sweetens it; pick lower leaves first.' },
    { key: 'collards', name: 'Collards', indoor: [-8, -6], transplant: [-4, -2], sow: [-4, -2], fall: [-12, -8], days: [60, 80], tip: 'Harvest outer leaves all season.' },
    { key: 'lettuce', name: 'Lettuce', indoor: [-8, -6], transplant: [-3, 0], sow: [-4, 2], fall: [-8, -4], days: [45, 60], tip: 'Sow a little every two weeks; bolts in heat.' },
    { key: 'spinach', name: 'Spinach', sow: [-6, -3], fall: [-8, -4], days: [40, 50], tip: 'A cool-weather crop; done once it\'s hot.' },
    { key: 'chard', name: 'Swiss chard', sow: [-2, 2], fall: [-10, -8], days: [50, 60], tip: 'Cut-and-come-again all summer.' },
    { key: 'carrot', name: 'Carrots', sow: [-3, 2], fall: [-12, -10], days: [60, 80], tip: 'Keep the seedbed moist until they sprout.' },
    { key: 'beet', name: 'Beets', sow: [-3, 2], fall: [-10, -8], days: [50, 60], tip: 'Thin to 3 inches; eat the thinnings.' },
    { key: 'radish', name: 'Radishes', sow: [-5, 1], fall: [-6, -4], days: [25, 30], tip: 'Ready in weeks; pull before they go woody.' },
    { key: 'turnip', name: 'Turnips', sow: [-4, -1], fall: [-10, -8], days: [40, 55], tip: 'Greens and roots are both good.' },
    { key: 'onion', name: 'Onions', indoor: [-12, -10], transplant: [-4, -2], days: [90, 120], tip: 'Sets or transplants; stop watering when tops fall.' },
    { key: 'garlic', name: 'Garlic', fall: [-1, 3], days: [240, 270], tip: 'Plant cloves in fall, harvest next summer when half the leaves brown.' },
    { key: 'potato', name: 'Potatoes', sow: [-4, -2], days: [70, 120], tip: 'Hill soil up around the stems as they grow.' },
    { key: 'sweet-potato', name: 'Sweet potatoes', transplant: [2, 4], days: [90, 120], tender: true, tip: 'Plant slips in warm soil; dig before frost.' },
    { key: 'peas', name: 'Peas', sow: [-8, -4], fall: [-12, -10], days: [55, 70], tip: 'Give them something to climb.' },
    { key: 'green-beans', name: 'Green beans', sow: [1, 8], fall: [-12, -10], days: [50, 60], tender: true, tip: 'Sow every 2–3 weeks for a steady supply.' },
    { key: 'lima-beans', name: 'Lima beans', sow: [2, 4], days: [65, 90], tender: true, tip: 'Need warmer soil than snap beans.' },
    { key: 'cucumber', name: 'Cucumbers', indoor: [-4, -3], transplant: [2, 3], sow: [1, 3], days: [50, 70], tender: true, tip: 'Pick often or the plant slows down.' },
    { key: 'summer-squash', name: 'Summer squash & zucchini', sow: [1, 3], days: [45, 60], tender: true, tip: 'Pick small; check daily in summer.' },
    { key: 'winter-squash', name: 'Winter squash', sow: [1, 3], days: [80, 110], tender: true, tip: 'Cure in the sun for a week after picking.' },
    { key: 'pumpkin', name: 'Pumpkins', sow: [2, 4], days: [90, 120], tender: true, tip: 'Needs room; count back from when you want them.' },
    { key: 'watermelon', name: 'Watermelon', indoor: [-4, -2], transplant: [2, 4], sow: [2, 4], days: [70, 90], tender: true, tip: 'Ripe when the ground spot turns creamy yellow.' },
    { key: 'cantaloupe', name: 'Cantaloupe', indoor: [-4, -2], transplant: [2, 4], sow: [2, 4], days: [70, 90], tender: true, tip: 'Ripe when it slips off the vine with a nudge.' },
    { key: 'corn', name: 'Sweet corn', sow: [1, 4], days: [60, 100], tender: true, tip: 'Plant in blocks, not one long row, so it pollinates.' },
    { key: 'okra', name: 'Okra', sow: [3, 6], days: [50, 65], tender: true, tip: 'Loves heat; pick pods at 3 inches.' },
    { key: 'basil', name: 'Basil', indoor: [-6, -4], transplant: [1, 3], days: [50, 75], tender: true, tip: 'Pinch the flowers to keep leaves coming.' },
    { key: 'cilantro', name: 'Cilantro', sow: [-2, 2], fall: [-8, -6], days: [40, 55], tip: 'Bolts in heat; sow again in fall.' },
    { key: 'parsley', name: 'Parsley', indoor: [-10, -8], transplant: [-2, 2], days: [70, 90], tip: 'Slow to sprout; soak seed overnight.' },
    { key: 'dill', name: 'Dill', sow: [0, 4], days: [40, 60], tip: 'Sow where it will grow; it doesn\'t like moving.' },
];

export function cropByKey(key: string): Crop | undefined {
    return CROPS.find((c) => c.key === key);
}

// ---------- Jobs ----------

export type TaskKind = 'indoor' | 'transplant' | 'sow' | 'fall';

export const TASK_LABELS: Record<TaskKind, string> = {
    indoor: 'Start seeds indoors',
    transplant: 'Plant out transplants',
    sow: 'Sow outdoors',
    fall: 'Plant for fall',
};

export interface GardenTask {
    cropKey: string;
    cropName: string;
    kind: TaskKind;
    /** First and last good day, inclusive. */
    from: string;
    to: string;
}

/** Each job's window in one year. */
export function cropTasks(crop: Crop, frost: FrostDates, year: number): GardenTask[] {
    const last = frostIn(year, frost.lastSpring);
    const first = frostIn(year, frost.firstFall);
    const tasks: GardenTask[] = [];
    const add = (kind: TaskKind, weeks: Weeks | undefined, from: string) => {
        if (weeks) tasks.push({ cropKey: crop.key, cropName: crop.name, kind, from: addDays(from, weeks[0] * 7), to: addDays(from, weeks[1] * 7) });
    };
    add('indoor', crop.indoor, last);
    add('transplant', crop.transplant, last);
    add('sow', crop.sow, last);
    add('fall', crop.fall, first);
    return tasks;
}

const TASK_ORDER: Record<TaskKind, number> = { indoor: 0, transplant: 1, sow: 2, fall: 3 };

/**
 * Jobs whose window overlaps from..to, for the given crops, soonest first.
 * Looks at the year before and after too, so a December window for next
 * spring's onions still shows.
 */
export function tasksBetween(crops: Crop[], frost: FrostDates, from: string, to: string): GardenTask[] {
    const years: number[] = [];
    for (let y = Number(from.slice(0, 4)) - 1; y <= Number(to.slice(0, 4)) + 1; y++) years.push(y);
    const seen = new Set<string>();
    const tasks: GardenTask[] = [];
    for (const crop of crops) {
        for (const year of years) {
            for (const task of cropTasks(crop, frost, year)) {
                const id = `${task.cropKey}:${task.kind}:${task.from}`;
                if (task.to >= from && task.from <= to && !seen.has(id)) {
                    seen.add(id);
                    tasks.push(task);
                }
            }
        }
    }
    return tasks.sort((a, b) => a.from.localeCompare(b.from) || TASK_ORDER[a.kind] - TASK_ORDER[b.kind] || a.cropName.localeCompare(b.cropName));
}

/** The jobs starting in from..to: for reminders, so each is announced once, as its window opens. */
export function tasksStartingBetween(crops: Crop[], frost: FrostDates, from: string, to: string): GardenTask[] {
    return tasksBetween(crops, frost, from, to).filter((t) => t.from >= from && t.from <= to);
}

export type PlantingMethod = 'seeded_indoors' | 'direct_sown' | 'transplanted';

/** First and last likely harvest day for a planting. Seeds started indoors add their weeks before setting out. */
export function expectedHarvest(crop: Crop, method: PlantingMethod, plantedOn: string): { from: string; to: string } {
    let lead = 0;
    if (method === 'seeded_indoors' && crop.indoor && crop.transplant) {
        const mid = (w: Weeks) => (w[0] + w[1]) / 2;
        lead = Math.round((mid(crop.transplant) - mid(crop.indoor)) * 7);
    }
    return { from: addDays(plantedOn, lead + crop.days[0]), to: addDays(plantedOn, lead + crop.days[1]) };
}

// ---------- Moon ----------

const SYNODIC = 29.530588853;
/** A new moon: Jan 6, 2000, 18:14 UTC. */
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);

export type MoonPhase = 'new' | 'first' | 'full' | 'last';

export const MOON_LABELS: Record<MoonPhase, string> = {
    new: 'New moon',
    first: 'First quarter',
    full: 'Full moon',
    last: 'Last quarter',
};

/**
 * The main moon phases between two days, by the average lunar month. Real
 * phases can be up to about 15 hours off this, so it gives the day, not the hour.
 */
export function moonPhasesBetween(from: string, to: string): { phase: MoonPhase; date: string }[] {
    const start = parse(from).getTime();
    const end = parse(to).getTime() + 86_400_000;
    const phases: MoonPhase[] = ['new', 'first', 'full', 'last'];
    const out: { phase: MoonPhase; date: string }[] = [];
    const k0 = Math.floor((start - NEW_MOON_MS) / (SYNODIC * 86_400_000)) - 1;
    for (let k = k0; k <= k0 + 3; k++) {
        phases.forEach((phase, q) => {
            const at = NEW_MOON_MS + (k + q / 4) * SYNODIC * 86_400_000;
            if (at >= start && at < end) out.push({ phase, date: toIso(new Date(at)) });
        });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Sun ----------

const RAD = Math.PI / 180;

/**
 * Sunrise and sunset on a day at a place (the standard sunrise equation, good
 * to a minute or two). Null on days the sun doesn't rise or set (far north).
 */
export function sunTimes(day: string, lat: number, lon: number): { sunrise: Date; sunset: Date } | null {
    const noonJd = parse(day).getTime() / 86_400_000 + 2440587.5 + 0.5;
    const n = Math.round(noonJd - 2451545.0 + 0.0008);
    const meanNoon = n - lon / 360;
    const M = (357.5291 + 0.98560028 * meanNoon) % 360;
    const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
    const lambda = (M + C + 180 + 102.9372) % 360;
    const transit = 2451545.0 + meanNoon + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
    const decl = Math.asin(Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD));
    const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
    if (cosH < -1 || cosH > 1) return null;
    const h = Math.acos(cosH) / RAD;
    const toDate = (jd: number) => new Date((jd - 2440587.5) * 86_400_000);
    return { sunrise: toDate(transit - h / 360), sunset: toDate(transit + h / 360) };
}

// ---------- Frost in the forecast ----------

/** At or below this overnight low (°F), frost is likely on tender plants. */
export const FROST_F = 34;

export interface ForecastPeriod {
    name: string;
    startTime: string;
    isDaytime: boolean;
    temperature: number;
    temperatureUnit: string;
    shortForecast?: string;
}

/** Nights in the National Weather Service forecast cold enough for frost. */
export function frostNights(periods: ForecastPeriod[]): { name: string; date: string; low: number }[] {
    return periods
        .filter((p) => !p.isDaytime)
        .map((p) => ({ p, low: p.temperatureUnit === 'C' ? Math.round((p.temperature * 9) / 5 + 32) : p.temperature }))
        .filter(({ p, low }) => low <= FROST_F || /frost|freeze/i.test(p.shortForecast ?? ''))
        .map(({ p, low }) => ({ name: p.name, date: p.startTime.slice(0, 10), low }));
}
