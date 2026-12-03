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

export type CropGroup = 'vegetable' | 'fruit' | 'herb';

export const GROUP_LABELS: Record<CropGroup, string> = {
    vegetable: 'Vegetables',
    fruit: 'Fruit',
    herb: 'Herbs',
};

export interface Crop {
    /** Stored on plantings and in garden_crops: never change one. */
    key: string;
    name: string;
    group: CropGroup;
    /** Start seeds indoors, weeks from the last spring frost. */
    indoor?: Weeks;
    /** Set transplants out, weeks from the last spring frost. */
    transplant?: Weeks;
    /** Sow straight into the ground, weeks from the last spring frost. */
    sow?: Weeks;
    /** Plant trees, bushes, crowns and perennial herbs, weeks from the last spring frost. */
    plant?: Weeks;
    /** Sow or plant for a fall crop, weeks from the first fall frost. */
    fall?: Weeks;
    /** Days from sowing in the ground or setting out transplants to first harvest (annuals). */
    days?: [number, number];
    /** Perennials: the picking season each year, weeks from the last spring frost. */
    season?: Weeks;
    /** Perennials: years after planting before the first real harvest. */
    firstHarvestYears?: number;
    /** USDA zones it lives through the winter in (perennials), coldest to warmest. */
    zones?: [number, number];
    /** Killed by frost: keep it covered or wait. */
    tender?: boolean;
    tip: string;
}

export const CROPS: Crop[] = [
    // ----- Vegetables -----
    { key: 'tomato', name: 'Tomatoes', group: 'vegetable', indoor: [-8, -6], transplant: [1, 3], days: [60, 85], tender: true, tip: 'Plant deep; stake or cage at planting.' },
    { key: 'tomatillo', name: 'Tomatillos', group: 'vegetable', indoor: [-8, -6], transplant: [1, 3], days: [70, 90], tender: true, tip: 'Grow two or more; they need a partner to set fruit.' },
    { key: 'pepper', name: 'Peppers', group: 'vegetable', indoor: [-10, -8], transplant: [2, 4], days: [60, 90], tender: true, tip: 'Wait for warm soil; they sulk in the cold.' },
    { key: 'hot-pepper', name: 'Hot peppers', group: 'vegetable', indoor: [-10, -8], transplant: [2, 4], days: [70, 100], tender: true, tip: 'Heat builds as the fruit ripens; wear gloves to pick the hottest.' },
    { key: 'eggplant', name: 'Eggplant', group: 'vegetable', indoor: [-10, -8], transplant: [2, 4], days: [65, 80], tender: true, tip: 'Likes heat; row cover keeps flea beetles off.' },
    { key: 'potato', name: 'Potatoes', group: 'vegetable', sow: [-4, -2], days: [70, 120], tip: 'Hill soil up around the stems as they grow.' },
    { key: 'sweet-potato', name: 'Sweet potatoes', group: 'vegetable', transplant: [2, 4], days: [90, 120], tender: true, tip: 'Plant slips in warm soil; dig before frost.' },
    { key: 'broccoli', name: 'Broccoli', group: 'vegetable', indoor: [-10, -7], transplant: [-4, -2], fall: [-14, -10], days: [55, 80], tip: 'Cut the main head; side shoots follow.' },
    { key: 'cabbage', name: 'Cabbage', group: 'vegetable', indoor: [-10, -8], transplant: [-4, -2], fall: [-13, -10], days: [60, 90], tip: 'Even watering stops heads splitting.' },
    { key: 'cauliflower', name: 'Cauliflower', group: 'vegetable', indoor: [-10, -8], transplant: [-3, -2], fall: [-13, -10], days: [55, 80], tip: 'Tie leaves over the head to keep it white.' },
    { key: 'brussels-sprouts', name: 'Brussels sprouts', group: 'vegetable', indoor: [-10, -8], fall: [-16, -12], days: [90, 110], tip: 'Best as a fall crop; frost makes them sweet.' },
    { key: 'kale', name: 'Kale', group: 'vegetable', indoor: [-8, -6], transplant: [-4, -2], sow: [-4, -2], fall: [-10, -6], days: [50, 65], tip: 'Frost sweetens it; pick lower leaves first.' },
    { key: 'collards', name: 'Collards', group: 'vegetable', indoor: [-8, -6], transplant: [-4, -2], sow: [-4, -2], fall: [-12, -8], days: [60, 80], tip: 'Harvest outer leaves all season.' },
    { key: 'kohlrabi', name: 'Kohlrabi', group: 'vegetable', sow: [-4, -1], fall: [-10, -8], days: [45, 60], tip: 'Pick at tennis-ball size, before it turns woody.' },
    { key: 'bok-choy', name: 'Bok choy', group: 'vegetable', sow: [-4, -1], fall: [-8, -6], days: [40, 50], tip: 'Bolts in heat and long days; grow it in spring and fall.' },
    { key: 'mustard-greens', name: 'Mustard greens', group: 'vegetable', sow: [-4, 0], fall: [-8, -6], days: [35, 45], tip: 'Pick young for salads, older for cooking.' },
    { key: 'arugula', name: 'Arugula', group: 'vegetable', sow: [-4, 2], fall: [-8, -4], days: [30, 40], tip: 'Sow every two weeks; hot weather makes it peppery and bitter.' },
    { key: 'lettuce', name: 'Lettuce', group: 'vegetable', indoor: [-8, -6], transplant: [-3, 0], sow: [-4, 2], fall: [-8, -4], days: [45, 60], tip: 'Sow a little every two weeks; bolts in heat.' },
    { key: 'spinach', name: 'Spinach', group: 'vegetable', sow: [-6, -3], fall: [-8, -4], days: [40, 50], tip: "A cool-weather crop; done once it's hot." },
    { key: 'chard', name: 'Swiss chard', group: 'vegetable', sow: [-2, 2], fall: [-10, -8], days: [50, 60], tip: 'Cut-and-come-again all summer.' },
    { key: 'celery', name: 'Celery', group: 'vegetable', indoor: [-12, -10], transplant: [1, 3], days: [100, 130], tip: 'Thirsty and slow; never let it dry out.' },
    { key: 'carrot', name: 'Carrots', group: 'vegetable', sow: [-3, 2], fall: [-12, -10], days: [60, 80], tip: 'Keep the seedbed moist until they sprout.' },
    { key: 'beet', name: 'Beets', group: 'vegetable', sow: [-3, 2], fall: [-10, -8], days: [50, 60], tip: 'Thin to 3 inches; eat the thinnings.' },
    { key: 'radish', name: 'Radishes', group: 'vegetable', sow: [-5, 1], fall: [-6, -4], days: [25, 30], tip: 'Ready in weeks; pull before they go woody.' },
    { key: 'turnip', name: 'Turnips', group: 'vegetable', sow: [-4, -1], fall: [-10, -8], days: [40, 55], tip: 'Greens and roots are both good.' },
    { key: 'rutabaga', name: 'Rutabagas', group: 'vegetable', sow: [-4, -2], fall: [-14, -12], days: [90, 100], tip: 'A fall crop at heart; sweeter after frost.' },
    { key: 'parsnip', name: 'Parsnips', group: 'vegetable', sow: [-3, 1], days: [100, 130], tip: 'Use fresh seed every year; leave them in until after frost.' },
    { key: 'onion', name: 'Onions', group: 'vegetable', indoor: [-12, -10], transplant: [-4, -2], days: [90, 120], tip: 'Sets or transplants; stop watering when tops fall.' },
    { key: 'garlic', name: 'Garlic', group: 'vegetable', fall: [-1, 3], days: [240, 270], tip: 'Plant cloves in fall, harvest next summer when half the leaves brown.' },
    { key: 'leek', name: 'Leeks', group: 'vegetable', indoor: [-12, -10], transplant: [-2, 2], days: [100, 120], tip: 'Plant deep or hill them up for long white stems.' },
    { key: 'shallot', name: 'Shallots', group: 'vegetable', sow: [-4, -2], fall: [-2, 2], days: [90, 110], tip: 'Each bulb you plant splits into a cluster.' },
    { key: 'asparagus', name: 'Asparagus', group: 'vegetable', plant: [-4, 0], season: [-2, 6], firstHarvestYears: 2, zones: [3, 8], tip: 'Plant crowns once; a bed can crop for 20 years.' },
    { key: 'rhubarb', name: 'Rhubarb', group: 'vegetable', plant: [-4, -1], season: [-2, 6], firstHarvestYears: 2, zones: [3, 8], tip: 'Pull stalks, never cut; the leaves are poisonous.' },
    { key: 'artichoke', name: 'Artichokes', group: 'vegetable', indoor: [-10, -8], transplant: [0, 2], days: [85, 100], zones: [7, 11], tip: 'A few weeks of cold after sprouting helps them bud the first year.' },
    { key: 'horseradish', name: 'Horseradish', group: 'vegetable', plant: [-4, 0], season: [26, 34], firstHarvestYears: 1, zones: [3, 9], tip: 'Spreads hard; give it a corner or a big pot.' },
    { key: 'peas', name: 'Peas', group: 'vegetable', sow: [-8, -4], fall: [-12, -10], days: [55, 70], tip: 'Give them something to climb.' },
    { key: 'green-beans', name: 'Green beans', group: 'vegetable', sow: [1, 8], fall: [-12, -10], days: [50, 60], tender: true, tip: 'Sow every 2–3 weeks for a steady supply.' },
    { key: 'lima-beans', name: 'Lima beans', group: 'vegetable', sow: [2, 4], days: [65, 90], tender: true, tip: 'Need warmer soil than snap beans.' },
    { key: 'edamame', name: 'Edamame', group: 'vegetable', sow: [1, 4], days: [75, 90], tender: true, tip: 'Pick when pods are plump and still green.' },
    { key: 'southern-peas', name: 'Southern peas (cowpeas)', group: 'vegetable', sow: [3, 8], days: [60, 90], tender: true, tip: 'Black-eyed, crowder and purple hull; they love heat and poor soil.' },
    { key: 'cucumber', name: 'Cucumbers', group: 'vegetable', indoor: [-4, -3], transplant: [2, 3], sow: [1, 3], days: [50, 70], tender: true, tip: 'Pick often or the plant slows down.' },
    { key: 'summer-squash', name: 'Summer squash & zucchini', group: 'vegetable', sow: [1, 3], days: [45, 60], tender: true, tip: 'Pick small; check daily in summer.' },
    { key: 'winter-squash', name: 'Winter squash', group: 'vegetable', sow: [1, 3], days: [80, 110], tender: true, tip: 'Cure in the sun for a week after picking.' },
    { key: 'pumpkin', name: 'Pumpkins', group: 'vegetable', sow: [2, 4], days: [90, 120], tender: true, tip: 'Needs room; count back from when you want them.' },
    { key: 'corn', name: 'Sweet corn', group: 'vegetable', sow: [1, 4], days: [60, 100], tender: true, tip: 'Plant in blocks, not one long row, so it pollinates.' },
    { key: 'okra', name: 'Okra', group: 'vegetable', sow: [3, 6], days: [50, 65], tender: true, tip: 'Loves heat; pick pods at 3 inches.' },

    // ----- Fruit -----
    { key: 'watermelon', name: 'Watermelon', group: 'fruit', indoor: [-4, -2], transplant: [2, 4], sow: [2, 4], days: [70, 90], tender: true, tip: 'Ripe when the ground spot turns creamy yellow.' },
    { key: 'cantaloupe', name: 'Cantaloupe', group: 'fruit', indoor: [-4, -2], transplant: [2, 4], sow: [2, 4], days: [70, 90], tender: true, tip: 'Ripe when it slips off the vine with a nudge.' },
    { key: 'strawberry', name: 'Strawberries', group: 'fruit', plant: [-4, 0], season: [3, 8], firstHarvestYears: 1, zones: [4, 9], tip: 'Pinch first-year flowers on June-bearers for bigger crops later.' },
    { key: 'blueberry', name: 'Blueberries', group: 'fruit', plant: [-4, 0], season: [8, 14], firstHarvestYears: 2, zones: [3, 9], tip: 'Needs acid soil (pH 4.5–5.5) and two varieties for best crops.' },
    { key: 'raspberry', name: 'Raspberries', group: 'fruit', plant: [-4, 0], season: [10, 16], firstHarvestYears: 1, zones: [4, 8], tip: 'Cut out canes that have fruited; new ones bear next year.' },
    { key: 'blackberry', name: 'Blackberries', group: 'fruit', plant: [-4, 0], season: [10, 15], firstHarvestYears: 2, zones: [5, 9], tip: 'Thornless types are easier; trellis the canes.' },
    { key: 'grape', name: 'Grapes', group: 'fruit', plant: [-4, 0], season: [18, 24], firstHarvestYears: 3, zones: [4, 9], tip: 'Prune hard every winter; fruit grows on this year\'s shoots.' },
    { key: 'muscadine', name: 'Muscadines', group: 'fruit', plant: [-2, 2], season: [20, 26], firstHarvestYears: 3, zones: [7, 10], tip: 'The Southern grape: tough, disease-resistant, and big on flavor.' },
    { key: 'apple', name: 'Apples', group: 'fruit', plant: [-6, -2], season: [16, 28], firstHarvestYears: 3, zones: [3, 8], tip: 'Most need a second variety nearby to pollinate.' },
    { key: 'pear', name: 'Pears', group: 'fruit', plant: [-6, -2], season: [16, 24], firstHarvestYears: 4, zones: [4, 9], tip: 'Pick firm and ripen indoors; tree-ripened pears go gritty.' },
    { key: 'peach', name: 'Peaches', group: 'fruit', plant: [-6, -2], season: [10, 18], firstHarvestYears: 3, zones: [5, 9], tip: 'Thin fruit to a hand-width apart for full-size peaches.' },
    { key: 'plum', name: 'Plums', group: 'fruit', plant: [-6, -2], season: [12, 18], firstHarvestYears: 3, zones: [4, 9], tip: 'Japanese and European types need partners of their own kind.' },
    { key: 'cherry', name: 'Cherries', group: 'fruit', plant: [-6, -2], season: [6, 10], firstHarvestYears: 4, zones: [4, 8], tip: 'Tart cherries are self-fertile and easier; net them from birds.' },
    { key: 'fig', name: 'Figs', group: 'fruit', plant: [-2, 2], season: [14, 24], firstHarvestYears: 2, zones: [7, 11], tip: 'Ripe when the neck softens and the fruit droops.' },
    { key: 'persimmon', name: 'Persimmons', group: 'fruit', plant: [-4, 0], season: [26, 32], firstHarvestYears: 4, zones: [5, 9], tip: 'Astringent kinds must be soft as jelly before eating.' },
    { key: 'pawpaw', name: 'Pawpaws', group: 'fruit', plant: [-2, 2], season: [20, 26], firstHarvestYears: 5, zones: [5, 8], tip: "North America's largest native fruit; shade young trees and plant two." },
    { key: 'elderberry', name: 'Elderberries', group: 'fruit', plant: [-4, 0], season: [14, 20], firstHarvestYears: 2, zones: [3, 9], tip: 'Cook the berries; raw berries, leaves and stems are toxic.' },
    { key: 'meyer-lemon', name: 'Meyer lemons', group: 'fruit', plant: [2, 6], season: [30, 40], firstHarvestYears: 2, zones: [9, 11], tender: true, tip: 'Grow in a pot and bring it in before frost outside zones 9–11.' },

    // ----- Herbs -----
    { key: 'basil', name: 'Basil', group: 'herb', indoor: [-6, -4], transplant: [1, 3], days: [50, 75], tender: true, tip: 'Pinch the flowers to keep leaves coming.' },
    { key: 'cilantro', name: 'Cilantro', group: 'herb', sow: [-2, 2], fall: [-8, -6], days: [40, 55], tip: 'Bolts in heat; sow again in fall.' },
    { key: 'parsley', name: 'Parsley', group: 'herb', indoor: [-10, -8], transplant: [-2, 2], days: [70, 90], tip: 'Slow to sprout; soak seed overnight.' },
    { key: 'dill', name: 'Dill', group: 'herb', sow: [0, 4], days: [40, 60], tip: "Sow where it will grow; it doesn't like moving." },
    { key: 'fennel', name: 'Fennel', group: 'herb', sow: [0, 4], fall: [-10, -8], days: [60, 90], tip: 'Keep it away from dill and most vegetables; it stunts them.' },
    { key: 'chives', name: 'Chives', group: 'herb', plant: [-4, 0], season: [0, 26], firstHarvestYears: 1, zones: [3, 9], tip: 'Cut to 2 inches and it regrows all season.' },
    { key: 'mint', name: 'Mint', group: 'herb', plant: [0, 4], season: [4, 26], firstHarvestYears: 1, zones: [3, 8], tip: 'Grow it in a pot; in the ground it takes over.' },
    { key: 'oregano', name: 'Oregano', group: 'herb', indoor: [-8, -6], plant: [0, 2], season: [6, 26], firstHarvestYears: 1, zones: [4, 9], tip: 'Flavor is strongest just before it flowers.' },
    { key: 'thyme', name: 'Thyme', group: 'herb', indoor: [-10, -8], plant: [0, 2], season: [6, 28], firstHarvestYears: 1, zones: [5, 9], tip: 'Lean, well-drained soil; wet winters kill it, not cold.' },
    { key: 'rosemary', name: 'Rosemary', group: 'herb', plant: [1, 3], season: [4, 30], firstHarvestYears: 1, zones: [7, 10], tip: 'Hardy types like Arp survive zone 6–7 winters; others come indoors.' },
    { key: 'sage', name: 'Sage', group: 'herb', plant: [0, 2], season: [6, 26], firstHarvestYears: 1, zones: [4, 8], tip: 'Replace woody plants every 3–4 years.' },
    { key: 'lavender', name: 'Lavender', group: 'herb', plant: [1, 3], season: [8, 12], firstHarvestYears: 1, zones: [5, 9], tip: 'Full sun and sharp drainage; cut stems as the first buds open.' },
    { key: 'lemon-balm', name: 'Lemon balm', group: 'herb', plant: [0, 2], season: [4, 24], firstHarvestYears: 1, zones: [4, 9], tip: 'A mint cousin that self-seeds; cut before it flowers.' },
    { key: 'chamomile', name: 'Chamomile', group: 'herb', sow: [-2, 2], days: [60, 70], tip: 'Pick flowers when the petals bend back.' },
    { key: 'tarragon', name: 'French tarragon', group: 'herb', plant: [0, 2], season: [6, 20], firstHarvestYears: 1, zones: [4, 8], tip: 'Buy plants; true French tarragon rarely sets seed.' },
    { key: 'marjoram', name: 'Marjoram', group: 'herb', indoor: [-8, -6], transplant: [1, 3], days: [70, 90], tender: true, tip: "Oregano's sweeter cousin; grown as an annual in cold zones." },
    { key: 'lemongrass', name: 'Lemongrass', group: 'herb', transplant: [2, 4], days: [100, 120], tender: true, zones: [9, 11], tip: 'Root a stalk from the grocery store in water to start.' },
    { key: 'bay', name: 'Bay laurel', group: 'herb', plant: [2, 4], season: [4, 30], firstHarvestYears: 2, zones: [8, 11], tip: 'A slow tree; grow it in a pot and bring it in for winter.' },
    { key: 'catnip', name: 'Catnip', group: 'herb', sow: [-2, 2], season: [8, 20], firstHarvestYears: 1, zones: [3, 9], tip: 'Cats may flatten it; protect young plants.' },
    { key: 'stevia', name: 'Stevia', group: 'herb', transplant: [2, 4], days: [90, 110], tender: true, tip: 'Leaves are sweetest just before flowering.' },
    { key: 'echinacea', name: 'Echinacea', group: 'herb', plant: [-4, 0], season: [12, 20], firstHarvestYears: 2, zones: [3, 9], tip: 'A native coneflower loved by pollinators; seeds need a cold spell to sprout.' },
    { key: 'calendula', name: 'Calendula', group: 'herb', sow: [-2, 2], fall: [-8, -6], days: [45, 60], tip: 'Keep picking the flowers and it keeps blooming.' },
    { key: 'nasturtium', name: 'Nasturtiums', group: 'herb', sow: [1, 3], days: [50, 60], tender: true, tip: 'Poor soil makes more flowers; leaves and flowers are peppery.' },
    { key: 'borage', name: 'Borage', group: 'herb', sow: [-2, 2], days: [50, 60], tip: 'Bees love it; it self-seeds freely.' },
    { key: 'comfrey', name: 'Comfrey', group: 'herb', plant: [-4, 0], season: [6, 24], firstHarvestYears: 1, zones: [4, 9], tip: 'A compost and mulch plant; almost impossible to remove once planted.' },
    { key: 'ginger', name: 'Ginger', group: 'herb', indoor: [-8, -6], transplant: [2, 4], days: [240, 300], tender: true, tip: 'Sprout grocery-store rhizomes; grow in a pot for easy digging.' },
    { key: 'turmeric', name: 'Turmeric', group: 'herb', indoor: [-8, -6], transplant: [2, 4], days: [240, 300], tender: true, tip: 'Needs a long warm season; dig when the leaves yellow.' },
    { key: 'yarrow', name: 'Yarrow', group: 'herb', sow: [-2, 2], season: [8, 16], firstHarvestYears: 1, zones: [3, 9], tip: 'Drought-tough and pollinator-friendly; spreads by roots.' },
];

export function cropByKey(key: string): Crop | undefined {
    return CROPS.find((c) => c.key === key);
}

/** Can this perennial live through winters in a zone like "7a"? Annuals always can. */
export function survivesZone(crop: Crop, zone: string | null): boolean | null {
    if (!crop.zones || !zone) return null;
    const n = Number(/^(\d{1,2})/.exec(zone)?.[1]);
    if (!Number.isFinite(n)) return null;
    return n >= crop.zones[0] && n <= crop.zones[1];
}

// ---------- Jobs ----------

export type TaskKind = 'indoor' | 'transplant' | 'sow' | 'plant' | 'fall' | 'pick';

export const TASK_LABELS: Record<TaskKind, string> = {
    indoor: 'Start seeds indoors',
    transplant: 'Plant out transplants',
    sow: 'Sow outdoors',
    plant: 'Plant perennials, bushes and trees',
    fall: 'Plant for fall',
    pick: 'Harvest season',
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
    add('plant', crop.plant, last);
    add('fall', crop.fall, first);
    add('pick', crop.season, last);
    return tasks;
}

const TASK_ORDER: Record<TaskKind, number> = { indoor: 0, transplant: 1, sow: 2, plant: 3, fall: 4, pick: 5 };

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

/**
 * First and last likely harvest day for a planting. Seeds started indoors add
 * their weeks before setting out. Perennials give their picking season in the
 * year they start bearing, which needs the frost dates.
 */
export function expectedHarvest(
    crop: Crop,
    method: PlantingMethod,
    plantedOn: string,
    frost?: FrostDates | null,
): { from: string; to: string } | null {
    if (crop.season) {
        if (!frost) return null;
        const year = Number(plantedOn.slice(0, 4)) + (crop.firstHarvestYears ?? 1);
        const last = frostIn(year, frost.lastSpring);
        return { from: addDays(last, crop.season[0] * 7), to: addDays(last, crop.season[1] * 7) };
    }
    if (!crop.days) return null;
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
