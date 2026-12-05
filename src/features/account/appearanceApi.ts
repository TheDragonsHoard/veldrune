import { supabase } from '../../lib/supabase';
import { normalizeChoice, type ThemeChoice } from '../../lib/theme';

/**
 * The signed-in person's appearance, from their account, or null when they're
 * signed out or never chose one. Only their own row is readable (row-level
 * security), so the app never needs to name anyone.
 */
export async function loadMyAppearance(): Promise<ThemeChoice | null> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) return null;
    const { data, error } = await supabase
        .from('person_appearance')
        .select('palette, mode, contrast')
        .eq('user_id', userData.user.id)
        .maybeSingle();
    if (error) throw error;
    return data ? normalizeChoice(data) : null;
}

/** Saves the choice to the account, so it follows the person to another device. */
export async function saveMyAppearance(choice: ThemeChoice): Promise<void> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) return;
    const { error } = await supabase.from('person_appearance').upsert({
        user_id: userData.user.id,
        palette: choice.palette,
        mode: choice.mode,
        contrast: choice.contrast,
        updated_at: new Date().toISOString(),
    });
    if (error) throw error;
}
