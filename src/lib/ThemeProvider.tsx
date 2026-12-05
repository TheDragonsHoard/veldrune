import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    STORAGE_KEY,
    applyTheme,
    prefersDark,
    resolveMode,
    saveChoice,
    savedChoice,
    themeTokens,
    type ThemeChoice,
} from './theme';
import { ThemeContext, type ThemeContextValue } from './themeContext';
import { supabase } from './supabase';
import { loadMyAppearance, saveMyAppearance } from '../features/account/appearanceApi';

/**
 * Applies the theme and keeps it in step with this device's light/dark pref, with
 * other tabs, and with the person's account. The saved theme is applied once in
 * main.tsx before React renders, so the first paint is already the right one; the
 * account's choice then arrives over it, so it follows the person to any device.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
    const [choice, setChoice] = useState<ThemeChoice>(savedChoice);
    const [systemDark, setSystemDark] = useState(prefersDark);
    // What the last run applied, so only a real change is saved to the account
    // (StrictMode runs the mount effect twice, and neither may overwrite it)
    const last = useRef<ThemeChoice | null>(null);

    useEffect(() => {
        const query = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => setSystemDark(query.matches);
        query.addEventListener('change', onChange);
        return () => query.removeEventListener('change', onChange);
    }, []);

    useEffect(() => {
        applyTheme(choice);
        saveChoice(choice);
        const previous = last.current;
        last.current = choice;
        if (!previous) return;
        if (previous.palette === choice.palette && previous.mode === choice.mode && previous.contrast === choice.contrast) {
            return;
        }
        // Saved to the account too, so the same choice is there on another device
        void saveMyAppearance(choice).catch(() => undefined);
    }, [choice, systemDark]);

    // Signing in brings the account's choice with it; a shared computer can still look different
    useEffect(() => {
        let alive = true;
        const load = () => {
            void loadMyAppearance()
                .then((remote) => {
                    if (alive && remote) setChoice(remote);
                })
                .catch(() => undefined);
        };
        load();
        const { data: listener } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') load();
        });
        return () => {
            alive = false;
            listener.subscription.unsubscribe();
        };
    }, []);

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key === STORAGE_KEY) setChoice(savedChoice());
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    const mode = resolveMode(choice.mode);
    const tokens = useMemo(
        () => themeTokens(choice.palette, mode, choice.contrast),
        [choice.palette, choice.contrast, mode],
    );

    const value: ThemeContextValue = {
        choice,
        mode,
        tokens,
        choose: (patch) => setChoice((current) => ({ ...current, ...patch })),
    };

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
