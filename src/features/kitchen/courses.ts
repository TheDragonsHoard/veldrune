/**
 * Recipe courses, in the order their groups appear on the Recipes tab.
 * The same list is enforced in the database (recipes_course_check and save_recipe).
 * If you change it here, change it in the migration too.
 */
export const COURSES = [
    'main_course',
    'side_dish',
    'appetizer',
    'soup_salad',
    'bread',
    'breakfast',
    'dessert',
    'snack',
    'beverage',
    'sauce',
] as const;

export type Course = (typeof COURSES)[number];

export const COURSE_LABELS: Record<Course, string> = {
    main_course: 'Main course',
    side_dish: 'Side dish',
    appetizer: 'Appetizer',
    soup_salad: 'Soup & salad',
    bread: 'Bread',
    breakfast: 'Breakfast',
    dessert: 'Dessert',
    snack: 'Snack',
    beverage: 'Beverage',
    sauce: 'Sauce & condiment',
};

export const UNSORTED_LABEL = 'Not sorted';

/** Display order for recipe groups. Recipes without a course go last. */
export const GROUP_ORDER: (Course | 'unsorted')[] = [...COURSES, 'unsorted'];

export function groupLabel(key: Course | 'unsorted'): string {
    return key === 'unsorted' ? UNSORTED_LABEL : COURSE_LABELS[key];
}
