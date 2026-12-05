import { useEffect, useMemo, useState, type ReactNode } from 'react';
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

/**
 * Applies the theme and keeps it in step with this device's light/dark pref and
 * with other tabs. The saved theme is applied once in main.tsx before React
 * renders, so the first paint is already the right one.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
    const [choice, setChoice] = useState<ThemeChoice>(savedChoice);
    const [systemDark, setSystemDark] = useState(prefersDark);

    useEffect(() => {
        const query = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => setSystemDark(query.matches);
        query.addEventListener('change', onChange);
        return () => query.removeEventListener('change', onChange);
    }, []);

    useEffect(() => {
        applyTheme(choice);
        saveChoice(choice);
    }, [choice, systemDark]);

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
