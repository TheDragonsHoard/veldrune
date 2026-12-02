import { queryClient } from '../../../lib/queryClient';
import { sqlNull } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import type { PantryLocation } from '../kitchenApi';
import { fromOpenFoodFacts, type OpenFoodFactsProduct, type PackageSize } from './productInfo';

/**
 * Looking up a scanned barcode, and adding it to the pantry
 * (pantry_barcodes_phase30.sql). The household's own memory of a barcode comes
 * first; Open Food Facts, a free and open product database, is asked when the
 * household hasn't seen it. Only the barcode number goes to Open Food Facts.
 */

export interface ScannedProduct {
    barcode: string;
    name: string;
    brand: string | null;
    size: PackageSize | null;
    imageUrl: string | null;
    location: PantryLocation | null;
    storeId: string | null;
    /** Where the details came from. 'none': nobody knew it, so the person types them. */
    source: 'household' | 'openfoodfacts' | 'none';
}

const OFF_TIMEOUT_MS = 6000;

async function fromHousehold(householdId: string, barcode: string): Promise<ScannedProduct | null> {
    const { data, error } = await supabase
        .from('pantry_barcodes')
        .select('name, brand, quantity, unit, location, store_id, image_url')
        .eq('household_id', householdId)
        .eq('barcode', barcode)
        .maybeSingle();
    if (error || !data) return null;
    return {
        barcode,
        name: data.name,
        brand: data.brand,
        size: data.quantity && data.unit ? { amount: Number(data.quantity), unit: data.unit } : null,
        imageUrl: data.image_url,
        location: (data.location as PantryLocation | null) ?? null,
        storeId: data.store_id,
        source: 'household',
    };
}

async function fromOpenFoodFactsApi(barcode: string): Promise<ScannedProduct | null> {
    if (!navigator.onLine) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);
    try {
        const fields = 'product_name,product_name_en,brands,quantity,image_front_small_url';
        const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${fields}`, {
            signal: controller.signal,
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { status?: number; product?: OpenFoodFactsProduct };
        if (body.status !== 1 || !body.product) return null;
        const details = fromOpenFoodFacts(body.product);
        return details ? { barcode, ...details, location: null, storeId: null, source: 'openfoodfacts' } : null;
    } catch {
        // Slow, offline or unreachable: the person can type the details
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/** What a barcode is: the household's memory first, then Open Food Facts. */
export async function lookUpBarcode(householdId: string, barcode: string): Promise<ScannedProduct> {
    return (
        (await fromHousehold(householdId, barcode)) ??
        (await fromOpenFoodFactsApi(barcode)) ?? {
            barcode,
            name: '',
            brand: null,
            size: null,
            imageUrl: null,
            location: null,
            storeId: null,
            source: 'none',
        }
    );
}

export interface StockInput {
    barcode: string | null;
    name: string;
    brand: string | null;
    amount: number;
    unit: string;
    location: PantryLocation;
    storeId: string | null;
    expiresOn: string | null;
    imageUrl: string | null;
    /** Add to this pantry item; otherwise one with the same barcode, or a new one. */
    pantryItemId: string | null;
}

/** Adds what was scanned. Returns whether it topped up an existing item. */
export async function stockFromScan(householdId: string, input: StockInput): Promise<{ addedToExisting: boolean }> {
    const { data, error } = await supabase.rpc('stock_pantry_from_scan', {
        hid: householdId,
        barcode_input: sqlNull(input.barcode),
        name_input: input.name,
        brand_input: sqlNull(input.brand),
        amount_input: input.amount,
        unit_input: input.unit,
        location_input: input.location,
        store_input: sqlNull(input.storeId),
        expires_input: sqlNull(input.expiresOn),
        image_input: sqlNull(input.imageUrl),
        pantry_item_input: sqlNull(input.pantryItemId),
    });
    if (error) throw error;
    // The pantry, recipe stock tags and the Kitchen tile all read ['pantry', id]
    await queryClient.invalidateQueries({ queryKey: ['pantry', householdId] });
    const row = (data as { added_to_existing: boolean }[] | null)?.[0];
    return { addedToExisting: Boolean(row?.added_to_existing) };
}
