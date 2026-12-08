/** One chip in the store filter above the sale lists. */
export interface AdPlace {
    id: string;
    label: string;
    count: number;
}

/**
 * The store chips for a view: only the stores with sales here, each with how
 * many rows, in name order.
 *
 * A store with nothing left after the search is dropped so the row stays short,
 * but the store already chosen is kept even at zero: otherwise the chip that
 * would switch the filter off would be the one that disappeared.
 */
export function placesWithSales(stores: AdPlace[], selected: string | null): AdPlace[] {
    return stores
        .filter((store) => store.count > 0 || store.id === selected)
        .sort((a, b) => a.label.localeCompare(b.label));
}
