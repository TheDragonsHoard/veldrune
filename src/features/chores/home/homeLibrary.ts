import type { RepeatFrom } from './homeMath';

/**
 * Suggested home maintenance jobs, offered on the Home tab. Each opens the
 * job form filled in, so the household sets its own date and person. The key
 * is saved as home_tasks.library_key so a job isn't offered twice: never
 * rename one. month is the usual month (1-12) for jobs kept on a calendar.
 */
export interface HomeSuggestion {
    key: string;
    title: string;
    category: string;
    every: number;
    repeat: RepeatFrom;
    month?: number;
    minutes?: number;
    notes: string;
}

export const HOME_SUGGESTIONS: HomeSuggestion[] = [
    // Heating and cooling
    { key: 'hvac-filter', title: 'Replace the furnace or AC filter', category: 'Heating and cooling', every: 3, repeat: 'done', minutes: 10, notes: 'Thin filters every 1 to 3 months, thick ones every 6 to 12. Monthly with pets or allergies. Write the size here.' },
    { key: 'furnace-service', title: 'Furnace tune-up', category: 'Heating and cooling', every: 12, repeat: 'schedule', month: 9, minutes: 60, notes: 'Before the first cold night. A technician checks the burners, the heat exchanger and carbon monoxide.' },
    { key: 'ac-service', title: 'AC tune-up', category: 'Heating and cooling', every: 12, repeat: 'schedule', month: 4, minutes: 60, notes: 'Before the first hot week, while technicians aren\'t booked up.' },
    { key: 'condenser-clear', title: 'Clear around the outdoor AC unit', category: 'Heating and cooling', every: 12, repeat: 'schedule', month: 5, minutes: 20, notes: 'Leaves and plants back two feet; rinse the fins gently with a hose, power off first.' },
    { key: 'vents', title: 'Vacuum the vents and return grilles', category: 'Heating and cooling', every: 6, repeat: 'done', minutes: 30, notes: 'Keep furniture and rugs off them too.' },

    // Safety
    { key: 'alarm-test', title: 'Test the smoke and carbon monoxide alarms', category: 'Safety', every: 1, repeat: 'done', minutes: 10, notes: 'Press and hold each test button until it sounds.' },
    { key: 'alarm-batteries', title: 'Change the alarm batteries', category: 'Safety', every: 12, repeat: 'schedule', month: 11, minutes: 20, notes: 'When the clocks go back is easy to remember. Replace any alarm over 10 years old (the date is on the back).' },
    { key: 'extinguisher', title: 'Check the fire extinguishers', category: 'Safety', every: 12, repeat: 'done', minutes: 5, notes: 'The gauge needle in the green, the pin and seal in place, no dents or rust.' },
    { key: 'dryer-vent', title: 'Clean the dryer vent duct', category: 'Safety', every: 12, repeat: 'done', minutes: 45, notes: 'Lint in the duct is a common cause of house fires. Check the outside flap opens freely.' },
    { key: 'first-aid', title: 'Restock the first aid kit', category: 'Safety', every: 12, repeat: 'done', minutes: 15, notes: 'Toss anything expired.' },
    { key: 'escape-plan', title: 'Go over the fire escape plan', category: 'Safety', every: 12, repeat: 'schedule', month: 10, minutes: 15, notes: 'Two ways out of every room and one place to meet outside.' },

    // Plumbing
    { key: 'water-heater', title: 'Flush the water heater', category: 'Plumbing', every: 12, repeat: 'done', minutes: 60, notes: 'Drains the sediment that shortens its life. Test the pressure relief valve at the same time.' },
    { key: 'fridge-water-filter', title: 'Change the fridge water filter', category: 'Plumbing', every: 6, repeat: 'done', minutes: 10, notes: 'Write the filter model here.' },
    { key: 'leaks', title: 'Look for leaks under sinks and around toilets', category: 'Plumbing', every: 6, repeat: 'done', minutes: 15, notes: 'Soft spots, stains and drips. A drop of food colouring in the toilet tank shows a leaking flapper.' },
    { key: 'disposal', title: 'Clean the garbage disposal', category: 'Plumbing', every: 1, repeat: 'done', minutes: 5, notes: 'Ice and coarse salt, then a lemon peel.' },
    { key: 'sump-pump', title: 'Test the sump pump', category: 'Plumbing', every: 6, repeat: 'schedule', month: 3, minutes: 10, notes: 'Pour a bucket of water into the pit; it should start and empty it.' },
    { key: 'outdoor-taps', title: 'Disconnect hoses and cover the outdoor taps', category: 'Plumbing', every: 12, repeat: 'schedule', month: 11, minutes: 15, notes: 'Before the first hard freeze.' },
    { key: 'shutoff', title: 'Find and test the water shut-off valves', category: 'Plumbing', every: 12, repeat: 'done', minutes: 15, notes: 'Everyone should know where the main one is.' },

    // Kitchen and appliances
    { key: 'fridge-coils', title: 'Vacuum the fridge coils', category: 'Kitchen and appliances', every: 12, repeat: 'done', minutes: 20, notes: 'Behind or under the fridge. Clean coils use less power.' },
    { key: 'hood-filter', title: 'Clean the range hood filter', category: 'Kitchen and appliances', every: 3, repeat: 'done', minutes: 15, notes: 'Soak in hot water with dish soap and baking soda.' },
    { key: 'dishwasher-filter', title: 'Clean the dishwasher filter', category: 'Kitchen and appliances', every: 1, repeat: 'done', minutes: 10 , notes: 'It twists out of the bottom of the tub.' },
    { key: 'washer-clean', title: 'Clean the washing machine', category: 'Kitchen and appliances', every: 1, repeat: 'done', minutes: 10, notes: 'Run the clean cycle; wipe the door seal and the detergent drawer.' },

    // Inside
    { key: 'fans', title: 'Switch the ceiling fans\' direction', category: 'Inside', every: 6, repeat: 'schedule', month: 4, minutes: 10, notes: 'Counterclockwise in summer for a breeze, clockwise on low in winter.' },
    { key: 'mattress', title: 'Rotate the mattresses', category: 'Inside', every: 6, repeat: 'done', minutes: 10, notes: 'Head to foot.' },
    { key: 'grout', title: 'Reseal the tile grout', category: 'Inside', every: 12, repeat: 'done', minutes: 60, notes: 'Water should bead on sealed grout.' },
    { key: 'caulk', title: 'Check caulk and weatherstripping', category: 'Inside', every: 12, repeat: 'schedule', month: 10, minutes: 30, notes: 'Around tubs, sinks, windows and doors, before the heating season.' },

    // Outside
    { key: 'gutters', title: 'Clean the gutters', category: 'Outside', every: 6, repeat: 'schedule', month: 5, minutes: 90, notes: 'Late spring and after the leaves drop. Check the downspouts run away from the house.' },
    { key: 'roof', title: 'Look over the roof and flashing', category: 'Outside', every: 12, repeat: 'schedule', month: 4, minutes: 30, notes: 'From the ground with binoculars is fine: missing shingles, lifted flashing, moss.' },
    { key: 'mower', title: 'Service the lawn mower', category: 'Outside', every: 12, repeat: 'schedule', month: 3, minutes: 45, notes: 'Oil, air filter, spark plug, and a sharp blade.' },
    { key: 'sprinklers', title: 'Winterize the sprinklers', category: 'Outside', every: 12, repeat: 'schedule', month: 10, minutes: 45, notes: 'Shut off and drain the lines before the first freeze.' },
    { key: 'deck', title: 'Clean and reseal the deck', category: 'Outside', every: 24, repeat: 'done', minutes: 240, notes: 'When water stops beading on it.' },

    // Car
    { key: 'oil-change', title: 'Change the car\'s oil', category: 'Car', every: 6, repeat: 'done', minutes: 45, notes: 'Or by the miles in the owner\'s manual, whichever comes first.' },
    { key: 'tire-rotation', title: 'Rotate the tires', category: 'Car', every: 6, repeat: 'done', minutes: 45, notes: 'Often done with the oil change.' },
    { key: 'tire-pressure', title: 'Check the tire pressure', category: 'Car', every: 1, repeat: 'done', minutes: 10, notes: 'The right pressure is on the sticker inside the driver\'s door, not on the tire.' },
    { key: 'wipers', title: 'Replace the wiper blades', category: 'Car', every: 12, repeat: 'schedule', month: 10, minutes: 10, notes: 'Before the wet season.' },
];
