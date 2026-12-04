import type { ShoppingAddResult } from './kitchenApi';

/** What "Add missing items" did, in a sentence (the recipe page and What can I make?). */
export function summarizeShopping(title: string, result: ShoppingAddResult): string {
    const total = result.added + result.inPantry + result.alreadyListed;
    if (total === 0) return `${title} has no ingredients to add.`;
    if (result.added === 0) return `You have everything for ${title}.`;

    const parts: string[] = [`${result.added} added to the shopping list`];
    if (result.partlyStocked) {
        parts.push(
            result.partlyStocked === 1
                ? '1 of them only for what the pantry is short'
                : `${result.partlyStocked} of them only for what the pantry is short`,
        );
    }
    if (result.inPantry) parts.push(`${result.inPantry} already in the pantry`);
    if (result.alreadyListed) parts.push(`${result.alreadyListed} already on the list`);
    return `${title}: ${parts.join(', ')}.`;
}
