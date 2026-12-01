import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
    throw new Error(
        'Missing Supabase config. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local, then restart npm run dev.',
    );
}

/**
 * Typed by database.types.ts, generated from the live schema with
 * npx supabase gen types typescript --remote --schema public > src/lib/database.types.ts
 * Regenerate it after every migration.
 */
export const supabase = createClient<Database>(url, anonKey, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
    },
});
