import { reportError } from './errorReport';

/*
  PostgREST answers at most `max_rows` (1,000, supabase/config.toml) rows per
  request and says nothing when it stops there. A list that keeps growing (every
  event, every week's chore assignments) would quietly lose rows past that. This
  reads it in pages until a short page comes back. The query must have a stable
  order (end with a unique column such as id), or rows can repeat or go missing
  between pages.
*/

export const PAGE_SIZE = 1000;
/** A runaway guard: 100 pages is 100,000 rows, far past any one household's list. */
const MAX_PAGES = 100;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

export async function fetchAllRows<T>(page: (from: number, to: number) => PageResult<T>, pageSize = PAGE_SIZE): Promise<T[]> {
    const rows: T[] = [];
    for (let index = 0; index < MAX_PAGES; index += 1) {
        const from = index * pageSize;
        const { data, error } = await page(from, from + pageSize - 1);
        if (error) throw error;
        const batch = data ?? [];
        rows.push(...batch);
        if (batch.length < pageSize) return rows;
    }
    reportError('error', new Error(`fetchAllRows stopped at ${MAX_PAGES} pages`));
    return rows;
}
