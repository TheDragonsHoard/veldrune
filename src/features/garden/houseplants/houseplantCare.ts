/*
  The houseplant care guide (Dec 4, 2026): how to look after the common
  houseplant genera, matched to a plant by its genus, else its family. Care
  is general advice for indoors; the household adjusts each plant's routines.

  Pets: 'safe' and 'toxic' follow the ASPCA's toxic and non-toxic plant lists
  for cats and dogs; 'unknown' means not on the list, so check with a vet.
  Keys are saved on houseplants (care_key): never rename one.
*/

export type Light = 'low' | 'medium' | 'bright_indirect' | 'direct';
export type PetSafety = 'safe' | 'toxic' | 'unknown';
export type CareKind = 'water' | 'fertilize' | 'mist' | 'rotate' | 'repot' | 'prune' | 'clean' | 'pests' | 'other';

export interface CareGuide {
    key: string;
    name: string;
    group: string;
    /** Genera it covers (or families, for family-wide entries). */
    genera: string[];
    families?: string[];
    light: Light;
    /** Also manages in (lower) light, more slowly. */
    tolerates?: Light;
    water: string;
    /** Days between waterings in the growing season, for a typical pot indoors. */
    waterDays: number;
    humidity: 'low' | 'average' | 'high';
    /** Coldest it should get, °F. */
    minTemp: number;
    feeding: string;
    /** Days between feeds in spring and summer; 0 for none. */
    feedDays: number;
    soil: string;
    /** Years between repots. */
    repotYears: number;
    mist?: boolean;
    pests: string;
    tip: string;
    cats: PetSafety;
    dogs: PetSafety;
    petNote?: string;
}

export const LIGHT_LABELS: Record<Light, string> = {
    low: 'Low light',
    medium: 'Medium light',
    bright_indirect: 'Bright, indirect light',
    direct: 'Some direct sun',
};

export const GROUPS = ['Orchids', 'Aroids', 'Prayer plants', 'Ferns', 'Succulents and cacti', 'Palms', 'Bromeliads', 'Foliage', 'Trailing and climbing', 'Flowering', 'Carnivorous'] as const;

const OXALATES = 'Contains insoluble calcium oxalates: chewing causes mouth pain, drooling and vomiting.';
const ORCHID_PETS = "Not on the ASPCA's lists; orchids aren't generally known to harm pets, but check with your vet.";

export const CARE_GUIDES: CareGuide[] = [
    // ---------- Orchids ----------
    { key: 'phalaenopsis', name: 'Moth orchids', group: 'Orchids', genera: ['Phalaenopsis', 'Doritaenopsis'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the bark is nearly dry and the roots turn silvery, about once a week; soak, then drain fully. Never leave water in the crown.', waterDays: 7, humidity: 'high', minTemp: 60, feeding: 'Weak orchid fertilizer every other watering while it grows leaves or roots.', feedDays: 14, soil: 'Coarse orchid bark or sphagnum, in a pot with plenty of holes.', repotYears: 2, pests: 'Mealybugs and scale on leaves and roots.', tip: 'A drop of about 10°F at night for a few weeks in autumn sets the next flower spike.', cats: 'safe', dogs: 'safe' },
    { key: 'cattleya', name: 'Cattleyas', group: 'Orchids', genera: ['Cattleya', 'Laelia', 'Rhyncholaeliocattleya', 'Brassolaeliocattleya', 'Guarianthe', 'Sophronitis', 'Encyclia', 'Epidendrum'], light: 'bright_indirect', tolerates: 'direct', water: 'Let the bark dry out between waterings; the pseudobulbs store water. Water deeply about weekly in growth, less in winter rest.', waterDays: 7, humidity: 'high', minTemp: 55, feeding: 'Weak orchid fertilizer every other week in growth.', feedDays: 14, soil: 'Coarse bark that dries quickly; or mounted.', repotYears: 2, pests: 'Scale on pseudobulbs; mealybugs under sheaths.', tip: 'Repot just as new roots start from the newest growth. Bright light gives yellow-green leaves; dark green means too little light.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },
    { key: 'dendrobium', name: 'Dendrobiums', group: 'Orchids', genera: ['Dendrobium'], light: 'bright_indirect', tolerates: 'direct', water: 'Water when nearly dry in growth; many kinds want a cooler, drier rest in winter.', waterDays: 7, humidity: 'high', minTemp: 55, feeding: 'Weak orchid fertilizer every other week in growth, none in rest.', feedDays: 14, soil: 'Small pot of coarse bark; they like to be snug.', repotYears: 2, pests: 'Spider mites and scale.', tip: 'Don\'t cut the old canes; many flower again from them.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },
    { key: 'oncidium', name: 'Oncidiums (dancing ladies)', group: 'Orchids', genera: ['Oncidium', 'Miltonia', 'Brassia', 'Odontoglossum', 'Zygopetalum', 'Tolumnia'], light: 'bright_indirect', water: 'Keep lightly moist in growth; fine roots dislike drying out completely.', waterDays: 5, humidity: 'high', minTemp: 55, feeding: 'Weak orchid fertilizer every other week.', feedDays: 14, soil: 'Fine bark mix.', repotYears: 2, pests: 'Spider mites, mealybugs.', tip: 'Accordion-pleated new leaves mean it went too dry.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },
    { key: 'paphiopedilum', name: 'Slipper orchids', group: 'Orchids', genera: ['Paphiopedilum', 'Phragmipedium'], light: 'medium', tolerates: 'low', water: 'Keep evenly moist; they have no pseudobulbs to store water. Phragmipedium likes it wetter still.', waterDays: 5, humidity: 'high', minTemp: 58, feeding: 'Weak fertilizer every other week.', feedDays: 14, soil: 'Fine bark with perlite; repot yearly as it breaks down.', repotYears: 1, pests: 'Mealybugs; rot if water sits in the crown.', tip: 'Some of the easiest orchids on a windowsill out of direct sun.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },
    { key: 'vanda', name: 'Vandas', group: 'Orchids', genera: ['Vanda', 'Ascocentrum', 'Rhynchostylis'], light: 'direct', water: 'Soak the bare roots daily in warm weather until they turn green, then let them dry.', waterDays: 1, humidity: 'high', minTemp: 60, feeding: 'Weak fertilizer weekly.', feedDays: 7, soil: 'Grown bare-root in a basket or vase.', repotYears: 3, mist: true, pests: 'Scale, thrips.', tip: 'Needs more light than most windows give; a south window or a grow light.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },
    { key: 'cymbidium', name: 'Cymbidiums', group: 'Orchids', genera: ['Cymbidium'], light: 'direct', water: 'Keep moist in growth, a little drier in winter.', waterDays: 5, humidity: 'average', minTemp: 40, feeding: 'Fertilizer every two weeks in spring and summer.', feedDays: 14, soil: 'Chunky bark mix.', repotYears: 3, pests: 'Spider mites, scale.', tip: 'Needs cool autumn nights (around 50°F) to flower; summer outdoors helps.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },
    { key: 'jewel-orchid', name: 'Jewel orchids', group: 'Orchids', genera: ['Ludisia', 'Macodes', 'Goodyera'], light: 'medium', tolerates: 'low', water: 'Keep evenly moist, never soggy.', waterDays: 5, humidity: 'high', minTemp: 60, feeding: 'Weak fertilizer monthly.', feedDays: 30, soil: 'A light houseplant mix with bark.', repotYears: 2, pests: 'Mealybugs.', tip: 'Grown for its velvety leaves; does well in a terrarium.', cats: 'unknown', dogs: 'unknown', petNote: ORCHID_PETS },

    // ---------- Aroids ----------
    { key: 'monstera', name: 'Monsteras', group: 'Aroids', genera: ['Monstera', 'Rhaphidophora'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top 2 inches are dry.', waterDays: 9, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer monthly in spring and summer.', feedDays: 30, soil: 'Chunky aroid mix: potting soil, bark and perlite.', repotYears: 2, pests: 'Thrips, spider mites, scale.', tip: 'A moss pole gives bigger, more split leaves.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'philodendron', name: 'Philodendrons', group: 'Aroids', genera: ['Philodendron', 'Thaumatophyllum'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch or two is dry.', waterDays: 8, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer monthly in spring and summer.', feedDays: 30, soil: 'Chunky aroid mix.', repotYears: 2, pests: 'Mealybugs, thrips.', tip: 'Climbers want a pole; yellow lower leaves usually mean overwatering.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'pothos', name: 'Pothos', group: 'Aroids', genera: ['Epipremnum', 'Scindapsus'], light: 'medium', tolerates: 'low', water: 'Water when the top half of the soil is dry; it droops a little when thirsty.', waterDays: 9, humidity: 'average', minTemp: 55, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix with perlite.', repotYears: 2, pests: 'Mealybugs.', tip: 'Cuttings root in a glass of water within weeks.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'anthurium', name: 'Anthuriums', group: 'Aroids', genera: ['Anthurium'], light: 'bright_indirect', water: 'Water when the top inch is dry; drain well.', waterDays: 7, humidity: 'high', minTemp: 60, feeding: 'High-phosphorus fertilizer monthly for flowers.', feedDays: 30, soil: 'Very airy mix: bark, perlite, some peat.', repotYears: 2, pests: 'Thrips, mealybugs.', tip: 'Velvet-leaved kinds need high humidity, like a cabinet or terrarium.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'alocasia', name: 'Alocasias and colocasias', group: 'Aroids', genera: ['Alocasia', 'Colocasia', 'Xanthosoma', 'Caladium'], light: 'bright_indirect', water: 'Keep lightly moist; let the top inch dry. Many rest in winter and need less.', waterDays: 6, humidity: 'high', minTemp: 62, feeding: 'Balanced fertilizer every two weeks in growth.', feedDays: 14, soil: 'Airy aroid mix.', repotYears: 2, pests: 'Spider mites love them: check leaf undersides.', tip: 'Losing a leaf as a new one opens is normal. Caladiums die back to a tuber each autumn.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'aglaonema', name: 'Chinese evergreens', group: 'Aroids', genera: ['Aglaonema'], light: 'medium', tolerates: 'low', water: 'Water when the top half is dry.', waterDays: 10, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer every month or two in growth.', feedDays: 45, soil: 'Ordinary potting mix with perlite.', repotYears: 3, pests: 'Mealybugs.', tip: 'One of the best for dim rooms; keep away from cold drafts.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'zz-plant', name: 'ZZ plant', group: 'Aroids', genera: ['Zamioculcas'], light: 'medium', tolerates: 'low', water: 'Let it dry out completely; it stores water in its rhizomes. Every 2 to 3 weeks.', waterDays: 18, humidity: 'low', minTemp: 55, feeding: 'Fertilizer two or three times a summer.', feedDays: 60, soil: 'Fast-draining mix; cactus mix works.', repotYears: 3, pests: 'Rarely bothered.', tip: 'Overwatering is the only common way to kill one.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'peace-lily', name: 'Peace lilies', group: 'Aroids', genera: ['Spathiphyllum'], light: 'medium', tolerates: 'low', water: 'Keep evenly moist; it wilts dramatically when dry and recovers after a drink.', waterDays: 6, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer every 6 weeks in growth.', feedDays: 42, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Mealybugs, scale.', tip: 'Brown tips often come from tap-water minerals; try filtered or rain water.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'syngonium', name: 'Arrowhead vines', group: 'Aroids', genera: ['Syngonium'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch is dry.', waterDays: 7, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix with perlite.', repotYears: 2, pests: 'Spider mites, thrips.', tip: 'Pinch back to keep it bushy; it climbs if given support.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'dieffenbachia', name: 'Dumb canes', group: 'Aroids', genera: ['Dieffenbachia'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch is dry.', waterDays: 7, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Spider mites, mealybugs.', tip: 'Wear gloves when cutting: the sap irritates skin and mouths.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },

    // ---------- Prayer plants ----------
    { key: 'calathea', name: 'Calatheas', group: 'Prayer plants', genera: ['Calathea', 'Goeppertia', 'Ctenanthe', 'Stromanthe'], light: 'medium', water: 'Keep evenly moist with filtered or rain water; never let it dry out fully.', waterDays: 5, humidity: 'high', minTemp: 62, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Moisture-holding mix with peat or coir and perlite.', repotYears: 2, pests: 'Spider mites.', tip: 'Crispy edges mean dry air or hard water. The leaves fold up at night.', cats: 'safe', dogs: 'safe' },
    { key: 'maranta', name: 'Prayer plants', group: 'Prayer plants', genera: ['Maranta'], light: 'medium', water: 'Keep evenly moist.', waterDays: 5, humidity: 'high', minTemp: 60, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Moisture-holding mix.', repotYears: 2, pests: 'Spider mites.', tip: 'Fine as a hanging plant; trim leggy stems to keep it full.', cats: 'safe', dogs: 'safe' },

    // ---------- Ferns ----------
    { key: 'boston-fern', name: 'Boston and sword ferns', group: 'Ferns', genera: ['Nephrolepis'], light: 'bright_indirect', tolerates: 'medium', water: 'Keep evenly moist; check every few days.', waterDays: 3, humidity: 'high', minTemp: 55, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Peat- or coir-rich mix.', repotYears: 2, mist: true, pests: 'Scale, mealybugs.', tip: 'Shedding leaflets means dry air or soil.', cats: 'safe', dogs: 'safe' },
    { key: 'maidenhair', name: 'Maidenhair ferns', group: 'Ferns', genera: ['Adiantum'], light: 'medium', water: 'Never let it dry out, not even once.', waterDays: 3, humidity: 'high', minTemp: 60, feeding: 'Quarter-strength fertilizer monthly.', feedDays: 30, soil: 'Moisture-holding mix.', repotYears: 2, mist: true, pests: 'Scale.', tip: 'If it crisps, cut it to the soil and keep it moist; it often regrows.', cats: 'safe', dogs: 'safe' },
    { key: 'birds-nest-fern', name: "Bird's nest ferns", group: 'Ferns', genera: ['Asplenium'], light: 'medium', tolerates: 'low', water: 'Water around the edge of the pot, not into the center rosette, when the top inch is dry.', waterDays: 6, humidity: 'high', minTemp: 60, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Airy mix with bark.', repotYears: 3, pests: 'Scale.', tip: "Don't touch the new fronds as they unfurl; they bruise.", cats: 'safe', dogs: 'safe' },
    { key: 'staghorn', name: 'Staghorn ferns', group: 'Ferns', genera: ['Platycerium'], light: 'bright_indirect', water: 'Soak the mount for 10 minutes when it feels light, about weekly.', waterDays: 7, humidity: 'high', minTemp: 55, feeding: 'Weak fertilizer monthly in growth.', feedDays: 30, soil: 'Mounted on a board with sphagnum.', repotYears: 4, mist: true, pests: 'Scale.', tip: 'The brown shield fronds at the base are meant to be there.', cats: 'safe', dogs: 'safe' },

    // ---------- Succulents and cacti ----------
    { key: 'snake-plant', name: 'Snake plants', group: 'Succulents and cacti', genera: ['Sansevieria', 'Dracaena trifasciata'], light: 'bright_indirect', tolerates: 'low', water: 'Let the soil dry out completely; every 2 to 4 weeks, monthly in winter.', waterDays: 21, humidity: 'low', minTemp: 50, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Cactus mix.', repotYears: 3, pests: 'Rarely; rot from overwatering.', tip: 'Snake plants are now classed in Dracaena (D. trifasciata).', cats: 'toxic', dogs: 'toxic', petNote: 'Contains saponins: vomiting and diarrhea if eaten.' },
    { key: 'echeveria', name: 'Echeverias and rosette succulents', group: 'Succulents and cacti', genera: ['Echeveria', 'Graptopetalum', 'Pachyphytum', 'Sempervivum', 'Graptoveria'], light: 'direct', water: 'Soak, then let it dry out completely; about every 2 weeks, less in winter.', waterDays: 14, humidity: 'low', minTemp: 45, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Gritty cactus mix in a pot with a hole.', repotYears: 2, pests: 'Mealybugs in the rosette.', tip: 'Stretching toward the window means it needs more sun.', cats: 'safe', dogs: 'safe' },
    { key: 'haworthia', name: 'Haworthias and gasterias', group: 'Succulents and cacti', genera: ['Haworthia', 'Haworthiopsis', 'Gasteria', 'Tulista'], light: 'bright_indirect', tolerates: 'medium', water: 'Let it dry out between waterings; every 2 to 3 weeks.', waterDays: 18, humidity: 'low', minTemp: 45, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Gritty cactus mix.', repotYears: 3, pests: 'Mealybugs.', tip: 'Some of the few succulents happy without direct sun.', cats: 'safe', dogs: 'safe', petNote: 'Haworthia is on the ASPCA non-toxic list; Gasteria isn\'t listed.' },
    { key: 'aloe', name: 'Aloes', group: 'Succulents and cacti', genera: ['Aloe'], light: 'direct', water: 'Let it dry out completely; about every 2 to 3 weeks.', waterDays: 18, humidity: 'low', minTemp: 45, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Cactus mix.', repotYears: 3, pests: 'Mealybugs, scale.', tip: 'Brown, thin leaves mean too much sun suddenly or too little water.', cats: 'toxic', dogs: 'toxic', petNote: 'Contains saponins and anthraquinones: vomiting, lethargy, diarrhea.' },
    { key: 'jade', name: 'Jade plants and crassulas', group: 'Succulents and cacti', genera: ['Crassula'], light: 'direct', water: 'Let it dry out between waterings; about every 2 weeks.', waterDays: 14, humidity: 'low', minTemp: 45, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Cactus mix in a heavy pot.', repotYears: 3, pests: 'Mealybugs.', tip: 'Wrinkled leaves mean thirsty; soft yellow ones mean too wet.', cats: 'toxic', dogs: 'toxic', petNote: 'Vomiting, slow heart rate and wobbliness if eaten.' },
    { key: 'kalanchoe', name: 'Kalanchoes', group: 'Succulents and cacti', genera: ['Kalanchoe', 'Bryophyllum'], light: 'direct', water: 'Let it dry out between waterings.', waterDays: 12, humidity: 'low', minTemp: 50, feeding: 'Fertilizer monthly while it flowers.', feedDays: 30, soil: 'Cactus mix.', repotYears: 2, pests: 'Mealybugs, aphids.', tip: 'Long nights (14 hours of darkness for 6 weeks) bring it back into flower.', cats: 'toxic', dogs: 'toxic', petNote: 'Contains bufadienolides, which affect the heart.' },
    { key: 'burros-tail', name: "Sedums (burro's tail)", group: 'Succulents and cacti', genera: ['Sedum'], light: 'direct', water: 'Let it dry out between waterings.', waterDays: 14, humidity: 'low', minTemp: 45, feeding: 'Cactus fertilizer once a summer.', feedDays: 90, soil: 'Cactus mix.', repotYears: 3, pests: 'Mealybugs.', tip: 'The leaves drop at a touch; hang it where nobody brushes past.', cats: 'safe', dogs: 'safe' },
    { key: 'string-of-pearls', name: 'String of pearls and bananas', group: 'Succulents and cacti', genera: ['Curio', 'Senecio'], light: 'bright_indirect', tolerates: 'direct', water: 'Water when the pearls feel slightly soft, every 2 weeks or so.', waterDays: 14, humidity: 'low', minTemp: 50, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Cactus mix in a shallow pot.', repotYears: 2, pests: 'Mealybugs, aphids.', tip: 'Lay cut strands on soil and they root where they touch.', cats: 'toxic', dogs: 'toxic', petNote: 'Contains pyrrolizidine alkaloids: vomiting and diarrhea.' },
    { key: 'christmas-cactus', name: 'Holiday cacti', group: 'Succulents and cacti', genera: ['Schlumbergera', 'Hatiora', 'Rhipsalidopsis'], light: 'bright_indirect', water: 'Water when the top inch is dry; these are forest cacti and like more water than desert ones.', waterDays: 8, humidity: 'average', minTemp: 50, feeding: 'Half-strength fertilizer monthly spring to late summer.', feedDays: 30, soil: 'Airy mix with bark.', repotYears: 3, pests: 'Mealybugs.', tip: 'Cool nights and long darkness in autumn set buds; don\'t move it once they form.', cats: 'safe', dogs: 'safe' },
    { key: 'desert-cactus', name: 'Desert cacti', group: 'Succulents and cacti', genera: ['Mammillaria', 'Opuntia', 'Echinocactus', 'Gymnocalycium', 'Cereus', 'Echinopsis', 'Astrophytum', 'Ferocactus', 'Rebutia', 'Parodia', 'Cleistocactus', 'Espostoa'], families: ['Cactaceae'], light: 'direct', water: 'Soak and let dry completely; every 2 to 3 weeks in summer, almost none in winter.', waterDays: 18, humidity: 'low', minTemp: 40, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Gritty cactus mix.', repotYears: 3, pests: 'Mealybugs, scale.', tip: 'A cool, dry winter is what makes most desert cacti flower.', cats: 'unknown', dogs: 'unknown', petNote: 'Most cacti aren\'t listed by the ASPCA; the spines are the usual harm.' },
    { key: 'euphorbia', name: 'Euphorbias', group: 'Succulents and cacti', genera: ['Euphorbia'], light: 'direct', water: 'Let it dry out between waterings.', waterDays: 14, humidity: 'low', minTemp: 50, feeding: 'Cactus fertilizer once or twice a summer.', feedDays: 60, soil: 'Cactus mix.', repotYears: 3, pests: 'Mealybugs.', tip: 'The white sap burns skin and eyes; wear gloves.', cats: 'toxic', dogs: 'toxic', petNote: 'The milky sap irritates the mouth and stomach.' },

    // ---------- Palms ----------
    { key: 'parlor-palm', name: 'Parlor and bamboo palms', group: 'Palms', genera: ['Chamaedorea'], light: 'medium', tolerates: 'low', water: 'Water when the top inch is dry.', waterDays: 8, humidity: 'average', minTemp: 55, feeding: 'Palm fertilizer every 2 months in growth.', feedDays: 60, soil: 'Ordinary potting mix.', repotYears: 3, pests: 'Spider mites.', tip: 'Brown tips are usually dry air; trim them at an angle.', cats: 'safe', dogs: 'safe' },
    { key: 'areca', name: 'Areca, kentia and lady palms', group: 'Palms', genera: ['Dypsis', 'Howea', 'Rhapis', 'Ravenea'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch or two is dry.', waterDays: 9, humidity: 'average', minTemp: 55, feeding: 'Palm fertilizer every 2 months in growth.', feedDays: 60, soil: 'Ordinary potting mix with perlite.', repotYears: 3, pests: 'Spider mites, scale.', tip: 'Palms dislike repotting; move up only when roots fill the pot.', cats: 'safe', dogs: 'safe' },
    { key: 'ponytail', name: 'Ponytail palm', group: 'Palms', genera: ['Beaucarnea'], light: 'direct', water: 'Let it dry out; the swollen base stores water.', waterDays: 18, humidity: 'low', minTemp: 50, feeding: 'Fertilizer once or twice a summer.', feedDays: 60, soil: 'Cactus mix.', repotYears: 3, pests: 'Rarely.', tip: 'Not a true palm; it\'s related to agave.', cats: 'safe', dogs: 'safe' },

    // ---------- Bromeliads ----------
    { key: 'bromeliad', name: 'Bromeliads', group: 'Bromeliads', genera: ['Guzmania', 'Vriesea', 'Aechmea', 'Neoregelia', 'Billbergia', 'Cryptanthus'], families: ['Bromeliaceae'], light: 'bright_indirect', water: 'Keep a little water in the central cup, refreshed weekly; water the soil lightly when dry.', waterDays: 7, humidity: 'average', minTemp: 55, feeding: 'Quarter-strength fertilizer monthly, on the leaves or soil.', feedDays: 30, soil: 'Airy orchid-style mix.', repotYears: 3, pests: 'Scale.', tip: 'Each rosette flowers once, then makes pups; pot those up when a third its size.', cats: 'safe', dogs: 'safe' },
    { key: 'air-plant', name: 'Air plants', group: 'Bromeliads', genera: ['Tillandsia'], light: 'bright_indirect', water: 'Soak for 20 to 30 minutes weekly, shake out and dry upside down within 4 hours.', waterDays: 7, humidity: 'average', minTemp: 50, feeding: 'Bromeliad fertilizer in the soak water monthly.', feedDays: 30, soil: 'No soil.', repotYears: 0, mist: true, pests: 'Rarely.', tip: 'Water left in the base rots them; drying well matters more than soaking.', cats: 'safe', dogs: 'safe' },

    // ---------- Foliage ----------
    { key: 'ficus', name: 'Figs (fiddle-leaf, rubber plant, weeping fig)', group: 'Foliage', genera: ['Ficus'], light: 'bright_indirect', tolerates: 'direct', water: 'Water when the top 2 inches are dry.', waterDays: 8, humidity: 'average', minTemp: 60, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix with bark.', repotYears: 2, pests: 'Scale, mealybugs, spider mites.', tip: 'They drop leaves when moved; pick a spot and leave it there.', cats: 'toxic', dogs: 'toxic', petNote: 'The sap irritates the mouth, stomach and skin.' },
    { key: 'dracaena', name: 'Dracaenas', group: 'Foliage', genera: ['Dracaena', 'Cordyline'], light: 'medium', tolerates: 'low', water: 'Let the top half dry out between waterings.', waterDays: 10, humidity: 'average', minTemp: 55, feeding: 'Balanced fertilizer every 2 months in growth.', feedDays: 60, soil: 'Ordinary potting mix.', repotYears: 3, pests: 'Mealybugs, spider mites.', tip: 'Sensitive to fluoride in tap water; brown tips are the sign.', cats: 'toxic', dogs: 'toxic', petNote: 'Contains saponins: vomiting, drooling; cats may get dilated pupils.' },
    { key: 'pilea', name: 'Pileas', group: 'Foliage', genera: ['Pilea'], light: 'bright_indirect', water: 'Water when the top inch is dry.', waterDays: 7, humidity: 'average', minTemp: 55, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix with perlite.', repotYears: 1, pests: 'Rarely.', tip: 'Turn it a quarter turn weekly or it leans to the light.', cats: 'safe', dogs: 'safe' },
    { key: 'peperomia', name: 'Peperomias', group: 'Foliage', genera: ['Peperomia'], light: 'bright_indirect', tolerates: 'medium', water: 'Let the top half dry; the thick leaves store water.', waterDays: 10, humidity: 'average', minTemp: 55, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Airy mix with perlite.', repotYears: 2, pests: 'Mealybugs.', tip: 'Small pots suit them; they have small roots.', cats: 'safe', dogs: 'safe' },
    { key: 'begonia', name: 'Begonias', group: 'Foliage', genera: ['Begonia'], light: 'bright_indirect', water: 'Water when the top inch is dry; keep water off the leaves.', waterDays: 6, humidity: 'high', minTemp: 60, feeding: 'Half-strength fertilizer every 2 weeks in growth.', feedDays: 14, soil: 'Airy mix with perlite.', repotYears: 1, pests: 'Powdery mildew, mealybugs.', tip: 'A tray of wet pebbles helps humidity without misting (which spots the leaves).', cats: 'toxic', dogs: 'toxic', petNote: 'The tubers are most toxic: oxalates cause mouth pain and vomiting.' },
    { key: 'schefflera', name: 'Umbrella plants', group: 'Foliage', genera: ['Schefflera', 'Heptapleurum'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch or two is dry.', waterDays: 8, humidity: 'average', minTemp: 55, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Spider mites, scale.', tip: 'Prune in spring to keep it bushy.', cats: 'toxic', dogs: 'toxic', petNote: OXALATES },
    { key: 'croton', name: 'Crotons', group: 'Foliage', genera: ['Codiaeum'], light: 'direct', water: 'Keep evenly moist in growth.', waterDays: 6, humidity: 'high', minTemp: 60, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Spider mites.', tip: 'The brightest colors need some direct sun.', cats: 'toxic', dogs: 'toxic', petNote: 'The sap irritates the mouth and stomach.' },
    { key: 'fittonia', name: 'Nerve plants and polka dot plants', group: 'Foliage', genera: ['Fittonia', 'Hypoestes'], light: 'medium', water: 'Keep evenly moist; it faints when dry and revives within an hour of water.', waterDays: 4, humidity: 'high', minTemp: 60, feeding: 'Half-strength fertilizer monthly.', feedDays: 30, soil: 'Moisture-holding mix.', repotYears: 1, pests: 'Rarely.', tip: 'Perfect for terrariums; pinch the flower spikes.', cats: 'safe', dogs: 'safe' },
    { key: 'money-tree', name: 'Money tree', group: 'Foliage', genera: ['Pachira'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top 2 inches are dry.', waterDays: 9, humidity: 'average', minTemp: 55, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary mix with perlite.', repotYears: 2, pests: 'Spider mites, mealybugs.', tip: 'The braided trunks are separate plants; they can rot if kept wet.', cats: 'safe', dogs: 'safe' },
    { key: 'cast-iron', name: 'Cast iron plant', group: 'Foliage', genera: ['Aspidistra'], light: 'low', tolerates: 'medium', water: 'Let the top half dry out.', waterDays: 12, humidity: 'low', minTemp: 40, feeding: 'Fertilizer two or three times a summer.', feedDays: 60, soil: 'Ordinary potting mix.', repotYears: 4, pests: 'Rarely.', tip: 'Thrives on neglect in the darkest corners.', cats: 'safe', dogs: 'safe' },
    { key: 'spider-plant', name: 'Spider plants', group: 'Foliage', genera: ['Chlorophytum'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch is dry.', waterDays: 7, humidity: 'average', minTemp: 50, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Rarely.', tip: 'The babies root easily; cats love to chew the leaves (harmlessly).', cats: 'safe', dogs: 'safe' },
    { key: 'yucca', name: 'Yuccas', group: 'Foliage', genera: ['Yucca'], light: 'direct', water: 'Let it dry out between waterings.', waterDays: 14, humidity: 'low', minTemp: 45, feeding: 'Fertilizer two or three times a summer.', feedDays: 60, soil: 'Cactus mix.', repotYears: 3, pests: 'Scale, spider mites.', tip: 'Needs the sunniest window in the house.', cats: 'toxic', dogs: 'toxic', petNote: 'Contains saponins: vomiting and drooling.' },
    { key: 'bird-of-paradise', name: 'Birds of paradise', group: 'Foliage', genera: ['Strelitzia'], light: 'direct', tolerates: 'bright_indirect', water: 'Water when the top 2 inches are dry.', waterDays: 8, humidity: 'average', minTemp: 55, feeding: 'Balanced fertilizer every 2 weeks in growth.', feedDays: 14, soil: 'Ordinary mix with bark.', repotYears: 2, pests: 'Scale, mealybugs.', tip: 'Split leaves are natural; it\'s how they survive wind.', cats: 'toxic', dogs: 'toxic', petNote: 'Mild stomach upset and drowsiness, mostly from the seeds and fruit.' },

    // ---------- Trailing and climbing ----------
    { key: 'hoya', name: 'Hoyas (wax plants)', group: 'Trailing and climbing', genera: ['Hoya', 'Dischidia'], light: 'bright_indirect', tolerates: 'direct', water: 'Let it dry out between waterings; thick-leaved kinds can go two weeks.', waterDays: 12, humidity: 'average', minTemp: 55, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Very airy: bark, perlite and a little soil.', repotYears: 3, pests: 'Mealybugs.', tip: 'Never cut the old flower spurs; they bloom again from the same spot.', cats: 'safe', dogs: 'safe' },
    { key: 'string-of-hearts', name: 'String of hearts', group: 'Trailing and climbing', genera: ['Ceropegia'], light: 'bright_indirect', water: 'Let it dry out between waterings.', waterDays: 12, humidity: 'low', minTemp: 55, feeding: 'Half-strength fertilizer monthly in growth.', feedDays: 30, soil: 'Cactus mix.', repotYears: 2, pests: 'Mealybugs.', tip: 'Little tubers form along the vines; they root when laid on soil.', cats: 'safe', dogs: 'safe' },
    { key: 'tradescantia', name: 'Tradescantias (inch plants)', group: 'Trailing and climbing', genera: ['Tradescantia', 'Callisia'], light: 'bright_indirect', water: 'Water when the top inch is dry.', waterDays: 6, humidity: 'average', minTemp: 55, feeding: 'Half-strength fertilizer monthly.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 1, pests: 'Spider mites.', tip: 'Pinch tips weekly for a full pot; it gets straggly otherwise.', cats: 'toxic', dogs: 'toxic', petNote: 'The sap causes skin irritation (dermatitis).' },
    { key: 'ivy', name: 'Ivies', group: 'Trailing and climbing', genera: ['Hedera'], light: 'bright_indirect', tolerates: 'medium', water: 'Water when the top inch is dry.', waterDays: 7, humidity: 'average', minTemp: 45, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 2, mist: true, pests: 'Spider mites love dry, warm rooms.', tip: 'Likes it cooler than most houseplants.', cats: 'toxic', dogs: 'toxic', petNote: 'Contains saponins: vomiting, drooling, diarrhea.' },
    { key: 'grape-ivy', name: 'Grape ivies', group: 'Trailing and climbing', genera: ['Cissus'], light: 'medium', water: 'Water when the top inch is dry.', waterDays: 7, humidity: 'average', minTemp: 55, feeding: 'Balanced fertilizer monthly in growth.', feedDays: 30, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Spider mites, mildew.', tip: 'Give it something to climb; it holds on with tendrils.', cats: 'safe', dogs: 'safe' },

    // ---------- Flowering ----------
    { key: 'african-violet', name: 'African violets and Cape primroses', group: 'Flowering', genera: ['Saintpaulia', 'Streptocarpus'], light: 'bright_indirect', water: 'Water from below with room-temperature water when the top is dry; cold water spots the leaves.', waterDays: 6, humidity: 'average', minTemp: 60, feeding: 'African violet fertilizer at quarter strength with each watering.', feedDays: 14, soil: 'Light violet mix.', repotYears: 1, pests: 'Mealybugs, cyclamen mites.', tip: 'African violets are now classed in Streptocarpus. Remove spent flowers to keep them coming.', cats: 'safe', dogs: 'safe' },
    { key: 'gardenia', name: 'Gardenias', group: 'Flowering', genera: ['Gardenia'], light: 'direct', tolerates: 'bright_indirect', water: 'Keep evenly moist with rain or filtered water.', waterDays: 5, humidity: 'high', minTemp: 60, feeding: 'Acid fertilizer every 2 weeks in growth.', feedDays: 14, soil: 'Acidic, peat-rich mix.', repotYears: 2, pests: 'Spider mites, whitefly.', tip: 'Drops buds when moved or chilled; steady conditions are everything.', cats: 'toxic', dogs: 'toxic', petNote: 'Mild vomiting and diarrhea.' },
    { key: 'cyclamen', name: 'Cyclamen', group: 'Flowering', genera: ['Cyclamen'], light: 'bright_indirect', water: 'Water from below when the top is dry; keep water off the tuber.', waterDays: 6, humidity: 'average', minTemp: 45, feeding: 'Half-strength fertilizer every 2 weeks while flowering.', feedDays: 14, soil: 'Ordinary potting mix.', repotYears: 1, pests: 'Cyclamen mites.', tip: 'Wants a cool room (50s to low 60s °F); goes dormant in summer.', cats: 'toxic', dogs: 'toxic', petNote: 'The tuber is the most toxic part: vomiting, and heart rhythm problems in large amounts.' },
    { key: 'jasmine', name: 'Jasmines', group: 'Flowering', genera: ['Jasminum'], light: 'direct', water: 'Keep lightly moist.', waterDays: 5, humidity: 'average', minTemp: 45, feeding: 'Balanced fertilizer every 2 weeks in growth.', feedDays: 14, soil: 'Ordinary potting mix.', repotYears: 2, pests: 'Spider mites, mealybugs.', tip: 'Winter jasmine (J. polyanthum) needs cool nights in autumn to bloom.', cats: 'safe', dogs: 'safe', petNote: 'True jasmine (Jasminum) is non-toxic; "star jasmine" and "Carolina jasmine" are other plants and Carolina jasmine is poisonous.' },

    // ---------- Carnivorous ----------
    { key: 'pitcher-plant', name: 'Tropical pitcher plants', group: 'Carnivorous', genera: ['Nepenthes'], light: 'bright_indirect', water: 'Keep moist with rain, distilled or reverse-osmosis water only.', waterDays: 4, humidity: 'high', minTemp: 60, feeding: 'None; a bug or two a month in the pitchers if no insects indoors.', feedDays: 0, soil: 'Sphagnum, perlite and bark; no fertilizer or potting soil.', repotYears: 2, pests: 'Rarely.', tip: 'Tap-water minerals slowly kill carnivorous plants.', cats: 'safe', dogs: 'safe' },
    { key: 'venus-flytrap', name: 'Venus flytraps and sundews', group: 'Carnivorous', genera: ['Dionaea', 'Drosera', 'Sarracenia', 'Pinguicula'], light: 'direct', water: 'Stand the pot in a tray of rain or distilled water in growth.', waterDays: 3, humidity: 'average', minTemp: 35, feeding: 'None; never fertilize.', feedDays: 0, soil: 'Peat and perlite or sand, no nutrients.', repotYears: 2, pests: 'Aphids.', tip: 'Flytraps and pitchers (Sarracenia) need a cold winter rest of 3 to 4 months; sundews and butterworts vary.', cats: 'safe', dogs: 'safe', petNote: 'Venus flytraps are on the ASPCA non-toxic list; others aren\'t listed.' },
];

const BY_KEY = new Map(CARE_GUIDES.map((g) => [g.key, g]));

export function careGuide(key: string | null | undefined): CareGuide | null {
    return key ? BY_KEY.get(key) ?? null : null;
}

/**
 * The care guide for a plant from its classification: the binomial first
 * ("Dracaena trifasciata" is a snake plant), then its genus, then its family.
 */
export function guideFor(classification: { rank: string; name: string }[]): CareGuide | null {
    const name = (rank: string) => classification.find((c) => c.rank === rank)?.name;
    const species = name('species');
    const genus = name('genus') ?? species?.split(' ')[0];
    const family = name('family');
    if (species) {
        const exact = CARE_GUIDES.find((g) => g.genera.includes(species));
        if (exact) return exact;
    }
    if (genus) {
        const byGenus = CARE_GUIDES.find((g) => g.genera.includes(genus));
        if (byGenus) return byGenus;
    }
    if (family) {
        const byFamily = CARE_GUIDES.find((g) => g.families?.includes(family));
        if (byFamily) return byFamily;
    }
    return null;
}

export interface RoutineDraft {
    kind: CareKind;
    everyDays: number;
    winterSlower: boolean;
}

/** Starting routines for a plant from its guide (or sensible defaults with none). */
export function startingRoutines(guide: CareGuide | null): RoutineDraft[] {
    if (!guide) {
        return [
            { kind: 'water', everyDays: 7, winterSlower: true },
            { kind: 'fertilize', everyDays: 30, winterSlower: false },
            { kind: 'rotate', everyDays: 14, winterSlower: false },
        ];
    }
    const out: RoutineDraft[] = [{ kind: 'water', everyDays: guide.waterDays, winterSlower: true }];
    if (guide.feedDays > 0) out.push({ kind: 'fertilize', everyDays: guide.feedDays, winterSlower: true });
    if (guide.mist) out.push({ kind: 'mist', everyDays: 2, winterSlower: false });
    if (guide.light !== 'low') out.push({ kind: 'rotate', everyDays: 14, winterSlower: false });
    out.push({ kind: 'pests', everyDays: 30, winterSlower: false });
    if (guide.repotYears > 0) out.push({ kind: 'repot', everyDays: Math.round(guide.repotYears * 365), winterSlower: false });
    return out;
}
